"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.listProjectMembers = listProjectMembers;
exports.addProjectMember = addProjectMember;
exports.updateProjectMember = updateProjectMember;
exports.deleteProjectMember = deleteProjectMember;
exports.updateProjectSettings = updateProjectSettings;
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
function parseDate(value) {
    if (value === undefined || value === null || value === '')
        return undefined;
    const d = new Date(String(value));
    return Number.isNaN(d.getTime()) ? undefined : d;
}
async function findTenantProject(tenantId, projectId) {
    return prisma_1.prisma.project.findFirst({ where: { id: projectId, userId: tenantId } });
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
function serializeMember(m) {
    const name = m.employee
        ? `${m.employee.firstName}${m.employee.lastName ? ` ${m.employee.lastName}` : ''}`.trim()
        : '';
    return {
        id: m.id,
        employeeUserId: m.employeeUserId,
        employee: {
            name,
            email: m.employee?.email ?? '',
        },
        role: m.role,
        billingRate: m.billingRate,
        isActive: m.isActive,
    };
}
const MEMBER_INCLUDE = {
    employee: { select: { firstName: true, lastName: true, email: true } },
};
async function listProjectMembers(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const projectId = String(req.params.projectId);
        const project = await findTenantProject(userId, projectId);
        if (!project) {
            res.status(404).json({ success: false, message: 'Project not found' });
            return;
        }
        const members = await prisma_1.prisma.projectMember.findMany({
            where: { userId, projectId },
            orderBy: { createdAt: 'asc' },
            include: MEMBER_INCLUDE,
        });
        res.json({ success: true, data: { members: members.map(serializeMember) } });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('listProjectMembers error:', err);
        res.status(500).json({ success: false, message: 'Failed to list project members' });
    }
}
async function addProjectMember(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const projectId = String(req.params.projectId);
        const { employeeUserId, role, billingRate } = req.body;
        if (!employeeUserId) {
            res.status(400).json({ success: false, message: 'employeeUserId is required' });
            return;
        }
        const project = await findTenantProject(userId, projectId);
        if (!project) {
            res.status(404).json({ success: false, message: 'Project not found' });
            return;
        }
        if (!(await isTenantStaff(userId, employeeUserId))) {
            res.status(400).json({ success: false, message: 'employeeUserId is not a staff user of this tenant' });
            return;
        }
        const resolvedRole = role ?? client_1.ProjectMemberRole.MEMBER;
        const rate = billingRate === undefined ? undefined : billingRate === null ? null : new client_1.Prisma.Decimal(billingRate);
        const member = await prisma_1.prisma.projectMember.upsert({
            where: { projectId_employeeUserId: { projectId, employeeUserId } },
            create: {
                userId,
                projectId,
                employeeUserId,
                role: resolvedRole,
                ...(rate !== undefined && { billingRate: rate }),
                isActive: true,
            },
            update: {
                role: resolvedRole,
                ...(rate !== undefined && { billingRate: rate }),
                isActive: true,
            },
            include: MEMBER_INCLUDE,
        });
        res.status(201).json({ success: true, data: { member: serializeMember(member) } });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        if (err instanceof client_1.Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
            res.status(409).json({ success: false, message: 'This employee is already a member of the project' });
            return;
        }
        console.error('addProjectMember error:', err);
        res.status(500).json({ success: false, message: 'Failed to add project member' });
    }
}
async function updateProjectMember(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const projectId = String(req.params.projectId);
        const memberId = String(req.params.memberId);
        const existing = await prisma_1.prisma.projectMember.findFirst({
            where: { id: memberId, projectId, userId },
        });
        if (!existing) {
            res.status(404).json({ success: false, message: 'Project member not found' });
            return;
        }
        const { role, billingRate, isActive } = req.body;
        if (role == null && billingRate === undefined && isActive == null) {
            res.status(400).json({ success: false, message: 'At least one field required' });
            return;
        }
        const rate = billingRate === undefined ? undefined : billingRate === null ? null : new client_1.Prisma.Decimal(billingRate);
        const member = await prisma_1.prisma.projectMember.update({
            where: { id: memberId },
            data: {
                ...(role != null && { role }),
                ...(rate !== undefined && { billingRate: rate }),
                ...(isActive != null && { isActive }),
            },
            include: MEMBER_INCLUDE,
        });
        res.json({ success: true, data: { member: serializeMember(member) } });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('updateProjectMember error:', err);
        res.status(500).json({ success: false, message: 'Failed to update project member' });
    }
}
async function deleteProjectMember(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const projectId = String(req.params.projectId);
        const memberId = String(req.params.memberId);
        const existing = await prisma_1.prisma.projectMember.findFirst({
            where: { id: memberId, projectId, userId },
        });
        if (!existing) {
            res.status(404).json({ success: false, message: 'Project member not found' });
            return;
        }
        await prisma_1.prisma.projectMember.delete({ where: { id: memberId } });
        res.json({ success: true, message: 'Project member removed' });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('deleteProjectMember error:', err);
        res.status(500).json({ success: false, message: 'Failed to remove project member' });
    }
}
async function updateProjectSettings(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const projectId = String(req.params.projectId);
        const project = await findTenantProject(userId, projectId);
        if (!project) {
            res.status(404).json({ success: false, message: 'Project not found' });
            return;
        }
        const body = req.body;
        if (body.startDate && body.endDate) {
            const start = new Date(body.startDate);
            const end = new Date(body.endDate);
            if (start > end) {
                res.status(400).json({ success: false, message: 'Start date must be on or before end date' });
                return;
            }
        }
        if (body.contactId != null && body.contactId !== '') {
            const contact = await prisma_1.prisma.contact.findFirst({
                where: { id: body.contactId, userId, isDeleted: false },
                select: { id: true },
            });
            if (!contact) {
                res.status(400).json({ success: false, message: 'Contact not found' });
                return;
            }
        }
        const data = {};
        if ('billingRate' in body) {
            data.billingRate =
                body.billingRate === null || body.billingRate === undefined
                    ? null
                    : new client_1.Prisma.Decimal(body.billingRate);
        }
        if ('startDate' in body) {
            data.startDate = body.startDate ? parseDate(body.startDate) ?? null : null;
        }
        if ('endDate' in body) {
            data.endDate = body.endDate ? parseDate(body.endDate) ?? null : null;
        }
        if ('contactId' in body) {
            data.contactId = body.contactId ?? null;
        }
        const updated = await prisma_1.prisma.project.update({ where: { id: projectId }, data });
        res.json({ success: true, data: { project: updated } });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('updateProjectSettings error:', err);
        res.status(500).json({ success: false, message: 'Failed to update project settings' });
    }
}
//# sourceMappingURL=projectMemberController.js.map