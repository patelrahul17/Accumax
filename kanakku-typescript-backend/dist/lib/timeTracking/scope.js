"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ForbiddenError = void 0;
exports.assertActorCanManageEmployee = assertActorCanManageEmployee;
class ForbiddenError extends Error {
    status = 403;
    constructor(message = 'Forbidden') {
        super(message);
        this.name = 'ForbiddenError';
    }
}
exports.ForbiddenError = ForbiddenError;
async function assertActorCanManageEmployee(prisma, actor, employeeUserId, projectIds = []) {
    if (actor.isOwner)
        return;
    const ids = Array.from(new Set(projectIds));
    if (ids.length === 0) {
        throw new ForbiddenError('Not allowed to manage this employee');
    }
    const managed = await prisma.projectMember.findMany({
        where: {
            projectId: { in: ids },
            employeeUserId: actor.userId,
            role: 'MANAGER',
            isActive: true,
        },
        select: { projectId: true },
    });
    const managedSet = new Set(managed.map((m) => m.projectId));
    for (const id of ids) {
        if (!managedSet.has(id)) {
            throw new ForbiddenError('Not allowed to manage this employee on this project');
        }
    }
    const employeeMemberships = await prisma.projectMember.findMany({
        where: {
            projectId: { in: ids },
            employeeUserId,
            isActive: true,
        },
        select: { projectId: true },
    });
    const employeeSet = new Set(employeeMemberships.map((m) => m.projectId));
    for (const id of ids) {
        if (!employeeSet.has(id)) {
            throw new ForbiddenError('Employee is not a member of this project');
        }
    }
}
//# sourceMappingURL=scope.js.map