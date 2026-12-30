"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.listLeaveTypes = listLeaveTypes;
exports.createLeaveType = createLeaveType;
exports.updateLeaveType = updateLeaveType;
exports.deleteLeaveType = deleteLeaveType;
exports.listLeaveAllocations = listLeaveAllocations;
exports.createLeaveAllocation = createLeaveAllocation;
exports.updateLeaveAllocation = updateLeaveAllocation;
const client_1 = require("@prisma/client");
const prisma_1 = require("../../lib/prisma");
const tenantScope_1 = require("../../lib/tenantScope");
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
function hasOthersView(req) {
    const p = req.actor?.perms.get('time-tracking-others');
    return !!(p && (p.allowAll || p.view));
}
async function isTenantStaff(tenantId, employeeUserId) {
    const user = await prisma_1.prisma.user.findFirst({
        where: {
            id: employeeUserId,
            NOT: { user_type: 999 },
            OR: [{ id: tenantId }, { ownerId: tenantId }],
        },
        select: { id: true },
    });
    return !!user;
}
async function listLeaveTypes(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const leaveTypes = await prisma_1.prisma.leaveType.findMany({
            where: { userId },
            orderBy: { name: 'asc' },
        });
        res.json({ success: true, data: { leaveTypes } });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('listLeaveTypes error:', err);
        res.status(500).json({ success: false, message: 'Failed to list leave types' });
    }
}
async function createLeaveType(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { name, paid, defaultAllocationDays, isActive } = req.body;
        if (!name) {
            res.status(400).json({ success: false, message: 'name is required' });
            return;
        }
        const leaveType = await prisma_1.prisma.leaveType.create({
            data: {
                userId,
                name,
                ...(paid !== undefined && { paid }),
                defaultAllocationDays: defaultAllocationDays === undefined || defaultAllocationDays === null
                    ? null
                    : new client_1.Prisma.Decimal(defaultAllocationDays),
                ...(isActive !== undefined && { isActive }),
            },
        });
        res.status(201).json({ success: true, data: { leaveType } });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        if (err instanceof client_1.Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
            res.status(409).json({ success: false, message: 'A leave type with this name already exists' });
            return;
        }
        console.error('createLeaveType error:', err);
        res.status(500).json({ success: false, message: 'Failed to create leave type' });
    }
}
async function updateLeaveType(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const id = String(req.params.id);
        const existing = await prisma_1.prisma.leaveType.findFirst({ where: { id, userId } });
        if (!existing) {
            res.status(404).json({ success: false, message: 'Leave type not found' });
            return;
        }
        const { name, paid, defaultAllocationDays, isActive } = req.body;
        if (name === undefined &&
            paid === undefined &&
            defaultAllocationDays === undefined &&
            isActive === undefined) {
            res.status(400).json({ success: false, message: 'At least one field required' });
            return;
        }
        const leaveType = await prisma_1.prisma.leaveType.update({
            where: { id },
            data: {
                ...(name !== undefined && { name }),
                ...(paid !== undefined && { paid }),
                ...(defaultAllocationDays !== undefined && {
                    defaultAllocationDays: defaultAllocationDays === null ? null : new client_1.Prisma.Decimal(defaultAllocationDays),
                }),
                ...(isActive !== undefined && { isActive }),
            },
        });
        res.json({ success: true, data: { leaveType } });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        if (err instanceof client_1.Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
            res.status(409).json({ success: false, message: 'A leave type with this name already exists' });
            return;
        }
        console.error('updateLeaveType error:', err);
        res.status(500).json({ success: false, message: 'Failed to update leave type' });
    }
}
async function deleteLeaveType(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const id = String(req.params.id);
        const existing = await prisma_1.prisma.leaveType.findFirst({ where: { id, userId } });
        if (!existing) {
            res.status(404).json({ success: false, message: 'Leave type not found' });
            return;
        }
        await prisma_1.prisma.leaveType.delete({ where: { id } });
        res.json({ success: true, message: 'Leave type removed' });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        if (err instanceof client_1.Prisma.PrismaClientKnownRequestError && err.code === 'P2003') {
            res.status(409).json({
                success: false,
                message: 'Cannot delete a leave type with existing allocations or requests',
            });
            return;
        }
        console.error('deleteLeaveType error:', err);
        res.status(500).json({ success: false, message: 'Failed to remove leave type' });
    }
}
async function listLeaveAllocations(req, res) {
    try {
        const tenantId = (0, tenantScope_1.requireUserId)(req);
        const actor = req.actor;
        if (!actor)
            throw new tenantScope_1.UnauthorizedError();
        const canSeeOthers = isAdminOrOwner(actor) || hasOthersView(req);
        let employeeUserIdFilter;
        if (req.query.employeeUserId && typeof req.query.employeeUserId === 'string') {
            employeeUserIdFilter = canSeeOthers ? req.query.employeeUserId : actor.userId;
        }
        else if (!canSeeOthers) {
            employeeUserIdFilter = actor.userId;
        }
        let yearFilter;
        if (req.query.year !== undefined && req.query.year !== '') {
            const y = Number(req.query.year);
            if (!Number.isInteger(y)) {
                res.status(400).json({ success: false, message: 'year must be an integer' });
                return;
            }
            yearFilter = y;
        }
        const allocations = await prisma_1.prisma.leaveAllocation.findMany({
            where: {
                userId: tenantId,
                ...(employeeUserIdFilter ? { employeeUserId: employeeUserIdFilter } : {}),
                ...(yearFilter !== undefined ? { year: yearFilter } : {}),
            },
            include: {
                leaveType: { select: { id: true, name: true, paid: true } },
                employee: { select: { firstName: true, lastName: true, email: true } },
            },
            orderBy: [{ year: 'desc' }, { createdAt: 'asc' }],
        });
        res.json({ success: true, data: { allocations } });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('listLeaveAllocations error:', err);
        res.status(500).json({ success: false, message: 'Failed to list leave allocations' });
    }
}
async function upsertAllocation(req, res) {
    try {
        const tenantId = (0, tenantScope_1.requireUserId)(req);
        const id = req.params.id ? String(req.params.id) : undefined;
        const { employeeUserId, leaveTypeId, year, allocatedDays, carriedOverDays } = req.body;
        if (!employeeUserId || !leaveTypeId || year === undefined || allocatedDays === undefined) {
            res.status(400).json({
                success: false,
                message: 'employeeUserId, leaveTypeId, year and allocatedDays are required',
            });
            return;
        }
        if (id) {
            const existing = await prisma_1.prisma.leaveAllocation.findFirst({ where: { id, userId: tenantId } });
            if (!existing) {
                res.status(404).json({ success: false, message: 'Leave allocation not found' });
                return;
            }
        }
        if (!(await isTenantStaff(tenantId, employeeUserId))) {
            res
                .status(400)
                .json({ success: false, message: 'employeeUserId is not a staff user of this tenant' });
            return;
        }
        const leaveType = await prisma_1.prisma.leaveType.findFirst({
            where: { id: leaveTypeId, userId: tenantId },
            select: { id: true },
        });
        if (!leaveType) {
            res.status(400).json({ success: false, message: 'leaveType not found for this tenant' });
            return;
        }
        const allocatedDec = new client_1.Prisma.Decimal(allocatedDays);
        const carriedDec = carriedOverDays === undefined ? undefined : new client_1.Prisma.Decimal(carriedOverDays);
        const allocation = await prisma_1.prisma.leaveAllocation.upsert({
            where: {
                employeeUserId_leaveTypeId_year: { employeeUserId, leaveTypeId, year },
            },
            create: {
                userId: tenantId,
                employeeUserId,
                leaveTypeId,
                year,
                allocatedDays: allocatedDec,
                ...(carriedDec !== undefined && { carriedOverDays: carriedDec }),
            },
            update: {
                allocatedDays: allocatedDec,
                ...(carriedDec !== undefined && { carriedOverDays: carriedDec }),
            },
            include: {
                leaveType: { select: { id: true, name: true, paid: true } },
                employee: { select: { firstName: true, lastName: true, email: true } },
            },
        });
        res.status(id ? 200 : 201).json({ success: true, data: { allocation } });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('upsertAllocation error:', err);
        res.status(500).json({ success: false, message: 'Failed to save leave allocation' });
    }
}
async function createLeaveAllocation(req, res) {
    await upsertAllocation(req, res);
}
async function updateLeaveAllocation(req, res) {
    await upsertAllocation(req, res);
}
module.exports = {
    listLeaveTypes,
    createLeaveType,
    updateLeaveType,
    deleteLeaveType,
    listLeaveAllocations,
    createLeaveAllocation,
    updateLeaveAllocation,
};
module.exports.listLeaveTypes = listLeaveTypes;
module.exports.createLeaveType = createLeaveType;
module.exports.updateLeaveType = updateLeaveType;
module.exports.deleteLeaveType = deleteLeaveType;
module.exports.listLeaveAllocations = listLeaveAllocations;
module.exports.createLeaveAllocation = createLeaveAllocation;
module.exports.updateLeaveAllocation = updateLeaveAllocation;
//# sourceMappingURL=leaveTypeController.js.map