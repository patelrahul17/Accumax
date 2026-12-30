"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getOrCreateWeek = getOrCreateWeek;
exports.replaceEntries = replaceEntries;
exports.submitTimesheet = submitTimesheet;
exports.approveTimesheet = approveTimesheet;
exports.rejectTimesheet = rejectTimesheet;
exports.listTimesheets = listTimesheets;
exports.listAvailableProjects = listAvailableProjects;
exports.joinProject = joinProject;
exports.leaveProject = leaveProject;
const client_1 = require("@prisma/client");
const prisma_1 = require("../../lib/prisma");
const tenantScope_1 = require("../../lib/tenantScope");
const scope_1 = require("../../lib/timeTracking/scope");
const scopePrisma = prisma_1.prisma;
function handleError(res, err, fallback) {
    if (err instanceof tenantScope_1.UnauthorizedError) {
        res.status(err.status).json({ success: false, message: err.message });
        return;
    }
    if (err instanceof scope_1.ForbiddenError) {
        res.status(err.status).json({ success: false, message: err.message });
        return;
    }
    console.error(`${fallback}:`, err);
    res.status(500).json({ success: false, message: fallback });
}
function isAdminOrOwner(actor) {
    return actor.isOwner || actor.roleName === 'Admin';
}
function hasOthers(req, action) {
    const p = req.actor?.perms.get('time-tracking-others');
    return !!(p && (p.allowAll || p[action]));
}
function resolveActor(req) {
    const actor = req.actor;
    if (!actor)
        throw new tenantScope_1.UnauthorizedError();
    return {
        userId: actor.userId,
        tenantId: actor.tenantId,
        isOwner: actor.isOwner,
        roleName: actor.roleName,
    };
}
function normalizeWeekStartMonday(value) {
    if (value === undefined || value === null || value === '')
        return undefined;
    const d = new Date(String(value));
    if (Number.isNaN(d.getTime()))
        return undefined;
    const dow = d.getUTCDay();
    const diff = (dow + 6) % 7;
    const monday = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - diff, 0, 0, 0, 0));
    return monday;
}
function normalizeDateOnly(value) {
    if (value === undefined || value === null || value === '')
        return undefined;
    const d = new Date(String(value));
    if (Number.isNaN(d.getTime()))
        return undefined;
    return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 0, 0, 0, 0));
}
function fmtDateUTC(d) {
    const y = d.getUTCFullYear();
    const mo = String(d.getUTCMonth() + 1).padStart(2, '0');
    const da = String(d.getUTCDate()).padStart(2, '0');
    return `${y}-${mo}-${da}`;
}
async function holidaysForWeek(tenantId, weekStart) {
    const weekDates = [];
    for (let i = 0; i < 7; i++) {
        weekDates.push(new Date(Date.UTC(weekStart.getUTCFullYear(), weekStart.getUTCMonth(), weekStart.getUTCDate() + i)));
    }
    const weekEnd = weekDates[6];
    const rows = await prisma_1.prisma.holiday.findMany({
        where: { userId: tenantId },
        select: { date: true, name: true, recurringYearly: true },
        orderBy: { date: 'asc' },
    });
    const exactByISO = new Map();
    const recurringByMonthDay = new Map();
    for (const d of weekDates) {
        exactByISO.set(fmtDateUTC(d), d);
        const md = `${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
        recurringByMonthDay.set(md, d);
    }
    const result = [];
    for (const h of rows) {
        if (h.recurringYearly) {
            const md = `${String(h.date.getUTCMonth() + 1).padStart(2, '0')}-${String(h.date.getUTCDate()).padStart(2, '0')}`;
            const hit = recurringByMonthDay.get(md);
            if (hit)
                result.push({ date: fmtDateUTC(hit), name: h.name });
        }
        else {
            const iso = fmtDateUTC(h.date);
            if (iso >= fmtDateUTC(weekStart) && iso <= fmtDateUTC(weekEnd)) {
                result.push({ date: iso, name: h.name });
            }
        }
    }
    result.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    return result;
}
async function leaveDaysForWeek(tenantId, employeeUserId, weekStart) {
    const weekEnd = new Date(Date.UTC(weekStart.getUTCFullYear(), weekStart.getUTCMonth(), weekStart.getUTCDate() + 6));
    const rows = await prisma_1.prisma.leaveRequestDay.findMany({
        where: {
            date: { gte: weekStart, lte: weekEnd },
            leaveRequest: {
                userId: tenantId,
                employeeUserId,
                status: 'APPROVED',
            },
        },
        select: {
            date: true,
            portion: true,
            leaveRequest: { select: { leaveType: { select: { name: true } } } },
        },
        orderBy: { date: 'asc' },
    });
    return rows.map((r) => ({
        date: fmtDateUTC(r.date),
        portion: r.portion,
        leaveTypeName: r.leaveRequest?.leaveType?.name ?? '',
    }));
}
async function activeMemberProjects(tenantId, employeeUserId) {
    const members = await prisma_1.prisma.projectMember.findMany({
        where: { userId: tenantId, employeeUserId, isActive: true },
        include: { project: { select: { id: true, name: true, billingRate: true } } },
        orderBy: { createdAt: 'asc' },
    });
    return members
        .filter((m) => m.project)
        .map((m) => ({
        id: m.project.id,
        name: m.project.name,
        projectBillingRate: m.project.billingRate,
        memberBillingRate: m.billingRate,
        role: m.role,
    }));
}
function serializeEntry(e) {
    return {
        id: e.id,
        timesheetId: e.timesheetId,
        projectId: e.projectId,
        date: e.date,
        hours: e.hours,
        billable: e.billable,
        note: e.note,
    };
}
function serializeTimesheet(t) {
    return {
        id: t.id,
        employeeUserId: t.employeeUserId,
        weekStartDate: t.weekStartDate,
        status: t.status,
        submittedAt: t.submittedAt,
        approvedById: t.approvedById,
        approvedAt: t.approvedAt,
        rejectionNote: t.rejectionNote,
    };
}
async function findTenantTimesheet(tenantId, id) {
    return prisma_1.prisma.timesheet.findFirst({
        where: { id, userId: tenantId },
        include: { entries: true },
    });
}
async function authorizeForEmployee(req, actor, employeeUserId, othersAction, projectIds) {
    if (employeeUserId === actor.userId)
        return;
    if (!hasOthers(req, othersAction)) {
        throw new scope_1.ForbiddenError('Not allowed to manage this employee');
    }
    if (isAdminOrOwner(actor))
        return;
    await (0, scope_1.assertActorCanManageEmployee)(scopePrisma, actor, employeeUserId, projectIds);
}
async function getOrCreateWeek(req, res) {
    try {
        const tenantId = (0, tenantScope_1.requireUserId)(req);
        const actor = resolveActor(req);
        const employeeUserId = String(req.query.employeeUserId ?? actor.userId) || actor.userId;
        const weekStart = normalizeWeekStartMonday(req.query.weekStart);
        if (!weekStart) {
            res.status(400).json({ success: false, message: 'weekStart is required and must be a valid date' });
            return;
        }
        if (employeeUserId !== actor.userId) {
            if (!hasOthers(req, 'view')) {
                res.status(403).json({ success: false, message: 'Not allowed to view this employee' });
                return;
            }
            if (!isAdminOrOwner(actor)) {
                const empProjects = await activeMemberProjects(tenantId, employeeUserId);
                await (0, scope_1.assertActorCanManageEmployee)(scopePrisma, actor, employeeUserId, empProjects.map((p) => p.id));
            }
        }
        const staff = await prisma_1.prisma.user.findFirst({
            where: { id: employeeUserId, NOT: { user_type: 999 }, OR: [{ id: tenantId }, { ownerId: tenantId }] },
            select: { id: true },
        });
        if (!staff) {
            res.status(400).json({ success: false, message: 'employeeUserId is not a staff user of this tenant' });
            return;
        }
        let timesheet = await prisma_1.prisma.timesheet.findUnique({
            where: { employeeUserId_weekStartDate: { employeeUserId, weekStartDate: weekStart } },
            include: { entries: true },
        });
        if (!timesheet) {
            try {
                timesheet = await prisma_1.prisma.timesheet.create({
                    data: { userId: tenantId, employeeUserId, weekStartDate: weekStart, status: client_1.TimesheetStatus.DRAFT },
                    include: { entries: true },
                });
            }
            catch (e) {
                if (e instanceof client_1.Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
                    timesheet = await prisma_1.prisma.timesheet.findUnique({
                        where: { employeeUserId_weekStartDate: { employeeUserId, weekStartDate: weekStart } },
                        include: { entries: true },
                    });
                }
                else {
                    throw e;
                }
            }
        }
        if (!timesheet) {
            res.status(500).json({ success: false, message: 'Failed to get-or-create timesheet' });
            return;
        }
        const [projects, holidays, leaveDays] = await Promise.all([
            activeMemberProjects(tenantId, employeeUserId),
            holidaysForWeek(tenantId, weekStart),
            leaveDaysForWeek(tenantId, employeeUserId, weekStart),
        ]);
        res.json({
            success: true,
            data: {
                timesheet: serializeTimesheet(timesheet),
                entries: timesheet.entries.map(serializeEntry),
                projects,
                holidays,
                leaveDays,
            },
        });
    }
    catch (err) {
        handleError(res, err, 'Failed to get-or-create timesheet');
    }
}
async function replaceEntries(req, res) {
    try {
        const tenantId = (0, tenantScope_1.requireUserId)(req);
        const actor = resolveActor(req);
        const id = String(req.params.id);
        const timesheet = await findTenantTimesheet(tenantId, id);
        if (!timesheet) {
            res.status(404).json({ success: false, message: 'Timesheet not found' });
            return;
        }
        if (timesheet.status !== client_1.TimesheetStatus.DRAFT && timesheet.status !== client_1.TimesheetStatus.REJECTED) {
            res.status(409).json({
                success: false,
                message: `Timesheet is ${timesheet.status} and cannot be edited`,
            });
            return;
        }
        const entries = Array.isArray(req.body?.entries) ? req.body.entries : null;
        if (!entries) {
            res.status(400).json({ success: false, message: 'entries array is required' });
            return;
        }
        const normalized = [];
        for (const e of entries) {
            if (!e.projectId || typeof e.projectId !== 'string') {
                res.status(400).json({ success: false, message: 'Each entry requires a projectId' });
                return;
            }
            const date = normalizeDateOnly(e.date);
            if (!date) {
                res.status(400).json({ success: false, message: 'Each entry requires a valid date' });
                return;
            }
            if (e.hours === '' || e.hours === null || e.hours === undefined) {
                continue;
            }
            const hoursNum = Number(e.hours);
            if (!Number.isFinite(hoursNum) || hoursNum < 0 || hoursNum > 24) {
                res.status(400).json({ success: false, message: 'hours must be a number between 0 and 24' });
                return;
            }
            if (hoursNum === 0) {
                continue;
            }
            normalized.push({
                projectId: e.projectId,
                date,
                hours: new client_1.Prisma.Decimal(hoursNum),
                billable: e.billable === undefined ? true : !!e.billable,
                note: e.note == null || e.note === '' ? null : String(e.note),
            });
        }
        const existingProjectIds = timesheet.entries.map((x) => x.projectId);
        const allProjectIds = Array.from(new Set([...normalized.map((n) => n.projectId), ...existingProjectIds]));
        await authorizeForEmployee(req, actor, timesheet.employeeUserId, 'edit', allProjectIds);
        const memberProjects = await activeMemberProjects(tenantId, timesheet.employeeUserId);
        const memberProjectIds = new Set(memberProjects.map((p) => p.id));
        for (const n of normalized) {
            if (!memberProjectIds.has(n.projectId)) {
                res.status(400).json({
                    success: false,
                    message: 'Employee is not an active member of one or more of the given projects',
                });
                return;
            }
        }
        await prisma_1.prisma.$transaction([
            prisma_1.prisma.timeEntry.deleteMany({ where: { timesheetId: id } }),
            ...(normalized.length
                ? [
                    prisma_1.prisma.timeEntry.createMany({
                        data: normalized.map((n) => ({
                            timesheetId: id,
                            projectId: n.projectId,
                            date: n.date,
                            hours: n.hours,
                            billable: n.billable,
                            note: n.note,
                        })),
                    }),
                ]
                : []),
        ]);
        const fresh = await prisma_1.prisma.timeEntry.findMany({ where: { timesheetId: id }, orderBy: { date: 'asc' } });
        res.json({
            success: true,
            data: { timesheet: serializeTimesheet(timesheet), entries: fresh.map(serializeEntry) },
        });
    }
    catch (err) {
        handleError(res, err, 'Failed to save timesheet entries');
    }
}
async function submitTimesheet(req, res) {
    try {
        const tenantId = (0, tenantScope_1.requireUserId)(req);
        const actor = resolveActor(req);
        const id = String(req.params.id);
        const timesheet = await findTenantTimesheet(tenantId, id);
        if (!timesheet) {
            res.status(404).json({ success: false, message: 'Timesheet not found' });
            return;
        }
        if (timesheet.status !== client_1.TimesheetStatus.DRAFT && timesheet.status !== client_1.TimesheetStatus.REJECTED) {
            res.status(409).json({
                success: false,
                message: `Timesheet is ${timesheet.status} and cannot be submitted`,
            });
            return;
        }
        await authorizeForEmployee(req, actor, timesheet.employeeUserId, 'edit', timesheet.entries.map((e) => e.projectId));
        const updated = await prisma_1.prisma.timesheet.update({
            where: { id },
            data: {
                status: client_1.TimesheetStatus.SUBMITTED,
                submittedAt: new Date(),
                rejectionNote: null,
                approvedById: null,
                approvedAt: null,
            },
        });
        res.json({ success: true, data: { timesheet: serializeTimesheet(updated) } });
    }
    catch (err) {
        handleError(res, err, 'Failed to submit timesheet');
    }
}
async function approveTimesheet(req, res) {
    try {
        const tenantId = (0, tenantScope_1.requireUserId)(req);
        const actor = resolveActor(req);
        const id = String(req.params.id);
        const timesheet = await findTenantTimesheet(tenantId, id);
        if (!timesheet) {
            res.status(404).json({ success: false, message: 'Timesheet not found' });
            return;
        }
        if (timesheet.status !== client_1.TimesheetStatus.SUBMITTED) {
            res.status(409).json({
                success: false,
                message: `Only SUBMITTED timesheets can be approved (current: ${timesheet.status})`,
            });
            return;
        }
        if (timesheet.employeeUserId === actor.userId && !isAdminOrOwner(actor)) {
            res.status(403).json({ success: false, message: 'You cannot approve your own timesheet' });
            return;
        }
        if (!isAdminOrOwner(actor)) {
            if (!hasOthers(req, 'edit')) {
                res.status(403).json({ success: false, message: 'Not allowed to approve this timesheet' });
                return;
            }
            await (0, scope_1.assertActorCanManageEmployee)(scopePrisma, actor, timesheet.employeeUserId, timesheet.entries.map((e) => e.projectId));
        }
        const updated = await prisma_1.prisma.timesheet.update({
            where: { id },
            data: {
                status: client_1.TimesheetStatus.APPROVED,
                approvedById: actor.userId,
                approvedAt: new Date(),
                rejectionNote: null,
            },
        });
        res.json({ success: true, data: { timesheet: serializeTimesheet(updated) } });
    }
    catch (err) {
        handleError(res, err, 'Failed to approve timesheet');
    }
}
async function rejectTimesheet(req, res) {
    try {
        const tenantId = (0, tenantScope_1.requireUserId)(req);
        const actor = resolveActor(req);
        const id = String(req.params.id);
        const timesheet = await findTenantTimesheet(tenantId, id);
        if (!timesheet) {
            res.status(404).json({ success: false, message: 'Timesheet not found' });
            return;
        }
        if (timesheet.status !== client_1.TimesheetStatus.SUBMITTED) {
            res.status(409).json({
                success: false,
                message: `Only SUBMITTED timesheets can be rejected (current: ${timesheet.status})`,
            });
            return;
        }
        if (timesheet.employeeUserId === actor.userId && !isAdminOrOwner(actor)) {
            res.status(403).json({ success: false, message: 'You cannot reject your own timesheet' });
            return;
        }
        if (!isAdminOrOwner(actor)) {
            if (!hasOthers(req, 'edit')) {
                res.status(403).json({ success: false, message: 'Not allowed to reject this timesheet' });
                return;
            }
            await (0, scope_1.assertActorCanManageEmployee)(scopePrisma, actor, timesheet.employeeUserId, timesheet.entries.map((e) => e.projectId));
        }
        const rejectionNote = req.body?.rejectionNote == null || req.body.rejectionNote === ''
            ? null
            : String(req.body.rejectionNote);
        const updated = await prisma_1.prisma.timesheet.update({
            where: { id },
            data: {
                status: client_1.TimesheetStatus.REJECTED,
                rejectionNote,
                approvedById: null,
                approvedAt: null,
            },
        });
        res.json({ success: true, data: { timesheet: serializeTimesheet(updated) } });
    }
    catch (err) {
        handleError(res, err, 'Failed to reject timesheet');
    }
}
async function listTimesheets(req, res) {
    try {
        const tenantId = (0, tenantScope_1.requireUserId)(req);
        const actor = resolveActor(req);
        const actingUserId = (0, tenantScope_1.requireActingUserId)(req);
        const scope = String(req.query.scope ?? 'mine');
        const page = Math.max(1, Number(req.query.page ?? 1) || 1);
        const limit = Math.min(100, Math.max(1, Number(req.query.limit ?? 10) || 10));
        let where;
        if (scope === 'pending') {
            if (!hasOthers(req, 'view')) {
                res.status(403).json({ success: false, message: 'Not allowed to view pending timesheets' });
                return;
            }
            if (isAdminOrOwner(actor)) {
                where = { userId: tenantId, status: client_1.TimesheetStatus.SUBMITTED };
            }
            else {
                const managed = await prisma_1.prisma.projectMember.findMany({
                    where: { userId: tenantId, employeeUserId: actor.userId, role: 'MANAGER', isActive: true },
                    select: { projectId: true },
                });
                const managedIds = managed.map((m) => m.projectId);
                if (managedIds.length === 0) {
                    res.json({
                        success: true,
                        data: { timesheets: [], pagination: { total: 0, page, limit, totalPages: 0 } },
                    });
                    return;
                }
                where = {
                    userId: tenantId,
                    status: client_1.TimesheetStatus.SUBMITTED,
                    entries: { some: { projectId: { in: managedIds } } },
                };
            }
        }
        else {
            where = { userId: tenantId, employeeUserId: actingUserId };
        }
        const [total, rows] = await Promise.all([
            prisma_1.prisma.timesheet.count({ where }),
            prisma_1.prisma.timesheet.findMany({
                where,
                orderBy: { weekStartDate: 'desc' },
                skip: (page - 1) * limit,
                take: limit,
                include: { employee: { select: { firstName: true, lastName: true, email: true } } },
            }),
        ]);
        const timesheets = rows.map((t) => ({
            ...serializeTimesheet(t),
            employee: {
                name: t.employee
                    ? `${t.employee.firstName}${t.employee.lastName ? ` ${t.employee.lastName}` : ''}`.trim()
                    : '',
                email: t.employee?.email ?? '',
            },
        }));
        res.json({
            success: true,
            data: {
                timesheets,
                pagination: { total, page, limit, totalPages: Math.ceil(total / limit) },
            },
        });
    }
    catch (err) {
        handleError(res, err, 'Failed to list timesheets');
    }
}
async function listAvailableProjects(req, res) {
    try {
        const tenantId = (0, tenantScope_1.requireUserId)(req);
        const actingUserId = (0, tenantScope_1.requireActingUserId)(req);
        const memberships = await prisma_1.prisma.projectMember.findMany({
            where: { userId: tenantId, employeeUserId: actingUserId, isActive: true },
            select: { projectId: true },
        });
        const memberProjectIds = memberships.map((m) => m.projectId);
        const projects = await prisma_1.prisma.project.findMany({
            where: {
                userId: tenantId,
                status: 'active',
                ...(memberProjectIds.length ? { id: { notIn: memberProjectIds } } : {}),
            },
            select: { id: true, code: true, name: true },
            orderBy: [{ name: 'asc' }],
        });
        res.json({ success: true, data: { projects } });
    }
    catch (err) {
        handleError(res, err, 'Failed to list available projects');
    }
}
async function joinProject(req, res) {
    try {
        const tenantId = (0, tenantScope_1.requireUserId)(req);
        const actingUserId = (0, tenantScope_1.requireActingUserId)(req);
        const projectId = String(req.body?.projectId ?? '');
        if (!projectId) {
            res.status(400).json({ success: false, message: 'projectId is required' });
            return;
        }
        const project = await prisma_1.prisma.project.findFirst({
            where: { id: projectId, userId: tenantId },
            select: { id: true },
        });
        if (!project) {
            res.status(404).json({ success: false, message: 'Project not found' });
            return;
        }
        const member = await prisma_1.prisma.projectMember.upsert({
            where: { projectId_employeeUserId: { projectId, employeeUserId: actingUserId } },
            update: { isActive: true },
            create: {
                userId: tenantId,
                projectId,
                employeeUserId: actingUserId,
                role: 'MEMBER',
                billingRate: null,
                isActive: true,
            },
        });
        res.status(201).json({ success: true, data: { member } });
    }
    catch (err) {
        handleError(res, err, 'Failed to join project');
    }
}
async function leaveProject(req, res) {
    try {
        const tenantId = (0, tenantScope_1.requireUserId)(req);
        const actingUserId = (0, tenantScope_1.requireActingUserId)(req);
        const projectId = String(req.params.projectId ?? '');
        if (!projectId) {
            res.status(400).json({ success: false, message: 'projectId is required' });
            return;
        }
        const project = await prisma_1.prisma.project.findFirst({
            where: { id: projectId, userId: tenantId },
            select: { id: true },
        });
        if (!project) {
            res.status(404).json({ success: false, message: 'Project not found' });
            return;
        }
        const editableTimesheets = await prisma_1.prisma.timesheet.findMany({
            where: {
                userId: tenantId,
                employeeUserId: actingUserId,
                status: { in: [client_1.TimesheetStatus.DRAFT, client_1.TimesheetStatus.REJECTED] },
            },
            select: { id: true },
        });
        const editableTimesheetIds = editableTimesheets.map((t) => t.id);
        await prisma_1.prisma.$transaction([
            prisma_1.prisma.timeEntry.deleteMany({
                where: {
                    projectId,
                    timesheetId: { in: editableTimesheetIds },
                },
            }),
            prisma_1.prisma.projectMember.deleteMany({
                where: { userId: tenantId, projectId, employeeUserId: actingUserId },
            }),
        ]);
        res.json({ success: true, data: { ok: true } });
    }
    catch (err) {
        handleError(res, err, 'Failed to leave project');
    }
}
module.exports = {
    getOrCreateWeek,
    replaceEntries,
    submitTimesheet,
    approveTimesheet,
    rejectTimesheet,
    listTimesheets,
    listAvailableProjects,
    joinProject,
    leaveProject,
};
module.exports.getOrCreateWeek = getOrCreateWeek;
module.exports.replaceEntries = replaceEntries;
module.exports.submitTimesheet = submitTimesheet;
module.exports.approveTimesheet = approveTimesheet;
module.exports.rejectTimesheet = rejectTimesheet;
module.exports.listTimesheets = listTimesheets;
module.exports.listAvailableProjects = listAvailableProjects;
module.exports.joinProject = joinProject;
module.exports.leaveProject = leaveProject;
//# sourceMappingURL=timesheetController.js.map