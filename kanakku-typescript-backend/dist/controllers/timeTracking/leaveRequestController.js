"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createLeaveRequest = createLeaveRequest;
exports.listLeaveRequests = listLeaveRequests;
exports.getLeaveRequest = getLeaveRequest;
exports.approveLeaveRequest = approveLeaveRequest;
exports.rejectLeaveRequest = rejectLeaveRequest;
exports.cancelLeaveRequest = cancelLeaveRequest;
exports.getLeaveBalances = getLeaveBalances;
const client_1 = require("@prisma/client");
const prisma_1 = require("../../lib/prisma");
const tenantScope_1 = require("../../lib/tenantScope");
const leaveDays_1 = require("../../lib/timeTracking/leaveDays");
const balance_1 = require("../../lib/timeTracking/balance");
function handleUnauthorized(res, err) {
    if (err instanceof tenantScope_1.UnauthorizedError) {
        res.status(err.status).json({ success: false, message: err.message });
        return true;
    }
    return false;
}
function isAdminOrOwner(actor) {
    return actor.isOwner || actor.roleName === 'Admin';
}
function hasOthers(req, action) {
    const p = req.actor?.perms.get('time-tracking-others');
    return !!(p && (p.allowAll || p[action]));
}
function canManageOthers(req, actor, action) {
    return isAdminOrOwner(actor) || hasOthers(req, action);
}
function resolveActor(req) {
    const actor = req.actor;
    if (!actor)
        throw new tenantScope_1.UnauthorizedError();
    return { userId: actor.userId, isOwner: actor.isOwner, roleName: actor.roleName };
}
function dateKey(value) {
    if (value instanceof Date) {
        const y = value.getUTCFullYear();
        const m = String(value.getUTCMonth() + 1).padStart(2, '0');
        const d = String(value.getUTCDate()).padStart(2, '0');
        return `${y}-${m}-${d}`;
    }
    return String(value).slice(0, 10);
}
function parseUtcDate(value) {
    if (value === undefined || value === null || value === '')
        return undefined;
    const d = new Date(String(value));
    if (Number.isNaN(d.getTime()))
        return undefined;
    return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 0, 0, 0, 0));
}
function keyToUtcDate(key) {
    const [y, m, d] = key.split('-').map(Number);
    return new Date(Date.UTC(y, (m || 1) - 1, d || 1, 0, 0, 0, 0));
}
const PORTIONS = new Set(['FULL', 'AM', 'PM']);
function serializeRequest(r) {
    return {
        id: r.id,
        employeeUserId: r.employeeUserId,
        leaveTypeId: r.leaveTypeId,
        startDate: r.startDate,
        endDate: r.endDate,
        status: r.status,
        reason: r.reason,
        totalDays: Number(r.totalDays),
        approvedById: r.approvedById,
        approvedAt: r.approvedAt,
        rejectionNote: r.rejectionNote,
        ...(r.createdAt !== undefined ? { createdAt: r.createdAt } : {}),
    };
}
function employeeName(employee) {
    if (!employee)
        return { name: '', email: '' };
    return {
        name: `${employee.firstName}${employee.lastName ? ` ${employee.lastName}` : ''}`.trim(),
        email: employee.email ?? '',
    };
}
async function holidayKeysInRange(tenantId, start, end) {
    const holidays = await prisma_1.prisma.holiday.findMany({
        where: { userId: tenantId },
        select: { date: true, recurringYearly: true },
    });
    const startYear = start.getUTCFullYear();
    const endYear = end.getUTCFullYear();
    const startKey = dateKey(start);
    const endKey = dateKey(end);
    const keys = new Set();
    for (const h of holidays) {
        if (h.recurringYearly) {
            const mm = String(h.date.getUTCMonth() + 1).padStart(2, '0');
            const dd = String(h.date.getUTCDate()).padStart(2, '0');
            for (let y = startYear; y <= endYear; y++) {
                const key = `${y}-${mm}-${dd}`;
                if (key >= startKey && key <= endKey)
                    keys.add(key);
            }
        }
        else {
            const key = dateKey(h.date);
            if (key >= startKey && key <= endKey)
                keys.add(key);
        }
    }
    return keys;
}
async function createLeaveRequest(req, res) {
    try {
        const tenantId = (0, tenantScope_1.requireUserId)(req);
        const actor = resolveActor(req);
        const employeeUserId = actor.userId;
        const { leaveTypeId, startDate, endDate, perDay, defaultPortion, reason } = req.body;
        const start = parseUtcDate(startDate);
        const end = parseUtcDate(endDate);
        if (!leaveTypeId || !start || !end) {
            res
                .status(400)
                .json({ success: false, message: 'leaveTypeId, startDate and endDate are required' });
            return;
        }
        if (end < start) {
            res.status(400).json({ success: false, message: 'endDate must be on or after startDate' });
            return;
        }
        if (defaultPortion !== undefined && !PORTIONS.has(defaultPortion)) {
            res.status(400).json({ success: false, message: 'defaultPortion must be FULL, AM or PM' });
            return;
        }
        const leaveType = await prisma_1.prisma.leaveType.findFirst({
            where: { id: leaveTypeId, userId: tenantId },
            select: { id: true, isActive: true },
        });
        if (!leaveType) {
            res.status(400).json({ success: false, message: 'leaveType not found for this tenant' });
            return;
        }
        if (!leaveType.isActive) {
            res.status(400).json({ success: false, message: 'leaveType is not active' });
            return;
        }
        const holidays = await holidayKeysInRange(tenantId, start, end);
        const { days, totalDays } = (0, leaveDays_1.buildLeaveDays)(dateKey(start), dateKey(end), {
            holidays: Array.from(holidays),
            perDay: perDay,
            defaultPortion: defaultPortion,
        });
        if (totalDays === 0) {
            res.status(400).json({
                success: false,
                message: 'The selected range contains no working days (all weekends/holidays)',
            });
            return;
        }
        const dayDates = days.map((d) => keyToUtcDate(d.date));
        const overlap = await prisma_1.prisma.leaveRequest.findFirst({
            where: {
                userId: tenantId,
                employeeUserId,
                status: { not: client_1.LeaveStatus.CANCELLED },
                days: { some: { date: { in: dayDates } } },
            },
            select: { id: true },
        });
        if (overlap) {
            res.status(409).json({
                success: false,
                message: 'This request overlaps an existing leave request',
            });
            return;
        }
        const created = await prisma_1.prisma.$transaction(async (tx) => {
            const request = await tx.leaveRequest.create({
                data: {
                    userId: tenantId,
                    employeeUserId,
                    leaveTypeId,
                    startDate: start,
                    endDate: end,
                    status: client_1.LeaveStatus.PENDING,
                    reason: reason == null || reason === '' ? null : String(reason),
                    totalDays: new client_1.Prisma.Decimal(totalDays),
                },
            });
            await tx.leaveRequestDay.createMany({
                data: days.map((d) => ({
                    leaveRequestId: request.id,
                    date: keyToUtcDate(d.date),
                    portion: d.portion,
                    portionDays: new client_1.Prisma.Decimal(d.portionDays),
                })),
            });
            return request;
        });
        res.status(201).json({
            success: true,
            data: { leaveRequest: serializeRequest(created), days, totalDays },
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('createLeaveRequest error:', err);
        res.status(500).json({ success: false, message: 'Failed to create leave request' });
    }
}
async function listLeaveRequests(req, res) {
    try {
        const tenantId = (0, tenantScope_1.requireUserId)(req);
        const actor = resolveActor(req);
        const actingUserId = (0, tenantScope_1.requireActingUserId)(req);
        const scope = String(req.query.scope ?? 'mine');
        const page = Math.max(1, Number(req.query.page ?? 1) || 1);
        const limit = Math.min(100, Math.max(1, Number(req.query.limit ?? 10) || 10));
        let where;
        if (scope === 'pending') {
            if (!canManageOthers(req, actor, 'view')) {
                res
                    .status(403)
                    .json({ success: false, message: 'Not allowed to view pending leave requests' });
                return;
            }
            where = { userId: tenantId, status: client_1.LeaveStatus.PENDING };
        }
        else {
            where = { userId: tenantId, employeeUserId: actingUserId };
        }
        const [total, rows] = await Promise.all([
            prisma_1.prisma.leaveRequest.count({ where }),
            prisma_1.prisma.leaveRequest.findMany({
                where,
                orderBy: { createdAt: 'desc' },
                skip: (page - 1) * limit,
                take: limit,
                include: {
                    employee: { select: { firstName: true, lastName: true, email: true } },
                    leaveType: { select: { name: true, paid: true } },
                },
            }),
        ]);
        const leaveRequests = rows.map((r) => ({
            ...serializeRequest(r),
            employee: employeeName(r.employee),
            leaveType: { name: r.leaveType?.name ?? '', paid: r.leaveType?.paid ?? false },
        }));
        res.json({
            success: true,
            data: {
                leaveRequests,
                pagination: { total, page, limit, totalPages: Math.ceil(total / limit) },
            },
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('listLeaveRequests error:', err);
        res.status(500).json({ success: false, message: 'Failed to list leave requests' });
    }
}
async function getLeaveRequest(req, res) {
    try {
        const tenantId = (0, tenantScope_1.requireUserId)(req);
        const actor = resolveActor(req);
        const id = String(req.params.id);
        const request = await prisma_1.prisma.leaveRequest.findFirst({
            where: { id, userId: tenantId },
            include: {
                days: { orderBy: { date: 'asc' } },
                leaveType: { select: { id: true, name: true, paid: true } },
                employee: { select: { firstName: true, lastName: true, email: true } },
            },
        });
        if (!request) {
            res.status(404).json({ success: false, message: 'Leave request not found' });
            return;
        }
        const isOwn = request.employeeUserId === actor.userId;
        if (!isOwn && !canManageOthers(req, actor, 'view')) {
            res.status(403).json({ success: false, message: 'Not allowed to view this leave request' });
            return;
        }
        res.json({
            success: true,
            data: {
                leaveRequest: {
                    ...serializeRequest(request),
                    employee: employeeName(request.employee),
                    leaveType: request.leaveType,
                    days: request.days,
                },
            },
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('getLeaveRequest error:', err);
        res.status(500).json({ success: false, message: 'Failed to load leave request' });
    }
}
async function approveLeaveRequest(req, res) {
    try {
        const tenantId = (0, tenantScope_1.requireUserId)(req);
        const actor = resolveActor(req);
        const id = String(req.params.id);
        if (!canManageOthers(req, actor, 'edit')) {
            res.status(403).json({ success: false, message: 'Not allowed to approve leave requests' });
            return;
        }
        const request = await prisma_1.prisma.leaveRequest.findFirst({
            where: { id, userId: tenantId },
            include: { leaveType: { select: { id: true, paid: true } } },
        });
        if (!request) {
            res.status(404).json({ success: false, message: 'Leave request not found' });
            return;
        }
        if (request.status !== client_1.LeaveStatus.PENDING) {
            res.status(409).json({
                success: false,
                message: `Only PENDING leave requests can be approved (current: ${request.status})`,
            });
            return;
        }
        if (request.leaveType?.paid) {
            const year = request.startDate.getUTCFullYear();
            const allocations = await prisma_1.prisma.leaveAllocation.findMany({
                where: { userId: tenantId, employeeUserId: request.employeeUserId, leaveTypeId: request.leaveTypeId, year },
                select: { leaveTypeId: true, allocatedDays: true, carriedOverDays: true },
            });
            const approvedRequests = await prisma_1.prisma.leaveRequest.findMany({
                where: {
                    userId: tenantId,
                    employeeUserId: request.employeeUserId,
                    leaveTypeId: request.leaveTypeId,
                    status: client_1.LeaveStatus.APPROVED,
                },
                select: { leaveTypeId: true, days: { select: { date: true, portionDays: true } } },
            });
            const approvedDays = approvedRequests.flatMap((r) => r.days.map((d) => ({
                leaveTypeId: r.leaveTypeId,
                portionDays: Number(d.portionDays),
                year: d.date.getUTCFullYear(),
            })));
            const allocInput = allocations.map((a) => ({
                leaveTypeId: a.leaveTypeId,
                allocatedDays: Number(a.allocatedDays),
                carriedOverDays: Number(a.carriedOverDays),
            }));
            const balances = (0, balance_1.computeLeaveBalances)(allocInput, approvedDays, year);
            const balance = balances.find((b) => b.leaveTypeId === request.leaveTypeId);
            const remaining = balance ? balance.remaining : 0;
            if (remaining < Number(request.totalDays)) {
                res.status(409).json({ success: false, message: 'Insufficient leave balance' });
                return;
            }
        }
        const updated = await prisma_1.prisma.leaveRequest.update({
            where: { id },
            data: {
                status: client_1.LeaveStatus.APPROVED,
                approvedById: actor.userId,
                approvedAt: new Date(),
                rejectionNote: null,
            },
        });
        res.json({ success: true, data: { leaveRequest: serializeRequest(updated) } });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('approveLeaveRequest error:', err);
        res.status(500).json({ success: false, message: 'Failed to approve leave request' });
    }
}
async function rejectLeaveRequest(req, res) {
    try {
        const tenantId = (0, tenantScope_1.requireUserId)(req);
        const actor = resolveActor(req);
        const id = String(req.params.id);
        if (!canManageOthers(req, actor, 'edit')) {
            res.status(403).json({ success: false, message: 'Not allowed to reject leave requests' });
            return;
        }
        const request = await prisma_1.prisma.leaveRequest.findFirst({ where: { id, userId: tenantId } });
        if (!request) {
            res.status(404).json({ success: false, message: 'Leave request not found' });
            return;
        }
        if (request.status !== client_1.LeaveStatus.PENDING) {
            res.status(409).json({
                success: false,
                message: `Only PENDING leave requests can be rejected (current: ${request.status})`,
            });
            return;
        }
        const rejectionNote = req.body?.rejectionNote == null || req.body.rejectionNote === ''
            ? null
            : String(req.body.rejectionNote);
        const updated = await prisma_1.prisma.leaveRequest.update({
            where: { id },
            data: { status: client_1.LeaveStatus.REJECTED, rejectionNote, approvedById: null, approvedAt: null },
        });
        res.json({ success: true, data: { leaveRequest: serializeRequest(updated) } });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('rejectLeaveRequest error:', err);
        res.status(500).json({ success: false, message: 'Failed to reject leave request' });
    }
}
async function cancelLeaveRequest(req, res) {
    try {
        const tenantId = (0, tenantScope_1.requireUserId)(req);
        const actor = resolveActor(req);
        const id = String(req.params.id);
        const request = await prisma_1.prisma.leaveRequest.findFirst({ where: { id, userId: tenantId } });
        if (!request) {
            res.status(404).json({ success: false, message: 'Leave request not found' });
            return;
        }
        const isOwn = request.employeeUserId === actor.userId;
        if (!isOwn && !canManageOthers(req, actor, 'edit')) {
            res.status(403).json({ success: false, message: 'Not allowed to cancel this leave request' });
            return;
        }
        let cancellable = request.status === client_1.LeaveStatus.PENDING;
        if (request.status === client_1.LeaveStatus.APPROVED) {
            const todayKey = dateKey(new Date());
            const startKey = dateKey(request.startDate);
            cancellable = startKey > todayKey;
        }
        if (!cancellable) {
            res.status(409).json({
                success: false,
                message: `This leave request cannot be cancelled (current: ${request.status})`,
            });
            return;
        }
        const updated = await prisma_1.prisma.leaveRequest.update({
            where: { id },
            data: { status: client_1.LeaveStatus.CANCELLED },
        });
        res.json({ success: true, data: { leaveRequest: serializeRequest(updated) } });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('cancelLeaveRequest error:', err);
        res.status(500).json({ success: false, message: 'Failed to cancel leave request' });
    }
}
async function getLeaveBalances(req, res) {
    try {
        const tenantId = (0, tenantScope_1.requireUserId)(req);
        const actor = resolveActor(req);
        const canSeeOthers = canManageOthers(req, actor, 'view');
        let employeeUserId = actor.userId;
        if (req.query.employeeUserId && typeof req.query.employeeUserId === 'string') {
            employeeUserId = canSeeOthers ? req.query.employeeUserId : actor.userId;
        }
        const year = req.query.year !== undefined && req.query.year !== ''
            ? Number(req.query.year)
            : new Date().getUTCFullYear();
        if (!Number.isInteger(year)) {
            res.status(400).json({ success: false, message: 'year must be an integer' });
            return;
        }
        const allocations = await prisma_1.prisma.leaveAllocation.findMany({
            where: { userId: tenantId, employeeUserId, year },
            include: { leaveType: { select: { id: true, name: true, paid: true } } },
        });
        const approvedRequests = await prisma_1.prisma.leaveRequest.findMany({
            where: { userId: tenantId, employeeUserId, status: client_1.LeaveStatus.APPROVED },
            select: { leaveTypeId: true, days: { select: { date: true, portionDays: true } } },
        });
        const approvedDays = approvedRequests.flatMap((r) => r.days.map((d) => ({
            leaveTypeId: r.leaveTypeId,
            portionDays: Number(d.portionDays),
            year: d.date.getUTCFullYear(),
        })));
        const allocInput = allocations.map((a) => ({
            leaveTypeId: a.leaveTypeId,
            allocatedDays: Number(a.allocatedDays),
            carriedOverDays: Number(a.carriedOverDays),
        }));
        const computed = (0, balance_1.computeLeaveBalances)(allocInput, approvedDays, year);
        const byType = new Map(allocations.map((a) => [a.leaveTypeId, a.leaveType]));
        const balances = computed.map((b) => {
            const lt = byType.get(b.leaveTypeId);
            return {
                leaveTypeId: b.leaveTypeId,
                leaveTypeName: lt?.name ?? '',
                paid: lt?.paid ?? false,
                allocated: b.allocated,
                carriedOver: b.carriedOver,
                used: b.used,
                remaining: b.remaining,
            };
        });
        res.json({ success: true, data: { balances, employeeUserId, year } });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('getLeaveBalances error:', err);
        res.status(500).json({ success: false, message: 'Failed to compute leave balances' });
    }
}
module.exports = {
    createLeaveRequest,
    listLeaveRequests,
    getLeaveRequest,
    approveLeaveRequest,
    rejectLeaveRequest,
    cancelLeaveRequest,
    getLeaveBalances,
};
module.exports.createLeaveRequest = createLeaveRequest;
module.exports.listLeaveRequests = listLeaveRequests;
module.exports.getLeaveRequest = getLeaveRequest;
module.exports.approveLeaveRequest = approveLeaveRequest;
module.exports.rejectLeaveRequest = rejectLeaveRequest;
module.exports.cancelLeaveRequest = cancelLeaveRequest;
module.exports.getLeaveBalances = getLeaveBalances;
//# sourceMappingURL=leaveRequestController.js.map