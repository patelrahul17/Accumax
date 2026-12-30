"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ensureRole = void 0;
exports.seedRoles = seedRoles;
const client_1 = require("@prisma/client");
const defaultRoles_1 = require("../lib/defaultRoles");
Object.defineProperty(exports, "ensureRole", { enumerable: true, get: function () { return defaultRoles_1.ensureRole; } });
const prisma = new client_1.PrismaClient();
async function seedRoles() {
    let created = 0;
    const roleIds = {};
    for (const [userTypeStr, roleName] of Object.entries(defaultRoles_1.DEFAULT_ROLE_BY_USER_TYPE)) {
        const userType = Number(userTypeStr);
        const before = await prisma.role.findFirst({
            where: { roleName: { equals: roleName }, deletedAt: null },
        });
        const id = await (0, defaultRoles_1.ensureRole)(roleName, prisma);
        roleIds[userType] = id;
        if (!before)
            created += 1;
    }
    let backfilled = 0;
    for (const [userTypeStr, roleId] of Object.entries(roleIds)) {
        const userType = Number(userTypeStr);
        const result = await prisma.user.updateMany({
            where: {
                user_type: userType,
                roleId: null,
            },
            data: { roleId },
        });
        backfilled += result.count;
    }
    let adminPermsGranted = 0;
    const adminRoleId = roleIds[1];
    if (adminRoleId) {
        const existingPerms = await prisma.permission.count({
            where: { roleId: adminRoleId, deletedAt: null },
        });
        if (existingPerms === 0) {
            const modules = await prisma.module.findMany({
                where: { deletedAt: null },
                select: { id: true },
            });
            if (modules.length > 0) {
                await prisma.permission.createMany({
                    data: modules.map((m) => ({
                        roleId: adminRoleId,
                        moduleId: m.id,
                        create: true,
                        edit: true,
                        delete: true,
                        view: true,
                        allowAll: true,
                    })),
                });
                adminPermsGranted = modules.length;
            }
        }
    }
    if (adminRoleId) {
        const adminPerms = await prisma.permission.findMany({
            where: { roleId: adminRoleId, deletedAt: null },
            select: { moduleId: true },
        });
        const adminHave = new Set(adminPerms.map((p) => p.moduleId));
        const allMods = await prisma.module.findMany({ where: { deletedAt: null }, select: { id: true } });
        const adminMissing = allMods.filter((m) => !adminHave.has(m.id));
        if (adminMissing.length > 0) {
            await prisma.permission.createMany({
                data: adminMissing.map((m) => ({
                    roleId: adminRoleId,
                    moduleId: m.id,
                    create: true,
                    edit: true,
                    delete: true,
                    view: true,
                    allowAll: true,
                })),
            });
            adminPermsGranted += adminMissing.length;
        }
    }
    const ownerRoleId = await (0, defaultRoles_1.ensureRole)(defaultRoles_1.OWNER_ROLE_NAME, prisma);
    const allModules = await prisma.module.findMany({ where: { deletedAt: null }, select: { id: true } });
    const existingOwnerPerms = await prisma.permission.findMany({
        where: { roleId: ownerRoleId, deletedAt: null },
        select: { moduleId: true },
    });
    const haveModuleIds = new Set(existingOwnerPerms
        .map((p) => p.moduleId)
        .filter((id) => id !== null));
    const missing = allModules.filter((m) => !haveModuleIds.has(m.id));
    if (missing.length > 0) {
        await prisma.permission.createMany({
            data: missing.map((m) => ({
                roleId: ownerRoleId,
                moduleId: m.id,
                create: true,
                edit: true,
                delete: true,
                view: true,
                allowAll: true,
            })),
        });
    }
    await prisma.permission.updateMany({
        where: { roleId: ownerRoleId, deletedAt: null },
        data: { create: true, edit: true, delete: true, view: true, allowAll: true },
    });
    const ownerAssign = await prisma.user.updateMany({
        where: { user_type: 1, NOT: { roleId: ownerRoleId } },
        data: { roleId: ownerRoleId },
    });
    const ownerAssigned = ownerAssign.count;
    return { created, backfilled, adminPermsGranted, ownerAssigned, roleIds };
}
if (require.main === module) {
    seedRoles()
        .then((r) => {
        console.log(`Roles seeded (created ${r.created} new, backfilled ${r.backfilled} users, granted Admin role ${r.adminPermsGranted} module permissions, assigned Owner to ${r.ownerAssigned} owner(s)).`);
        return prisma.$disconnect();
    })
        .then(() => process.exit(0))
        .catch(async (e) => {
        console.error('seedRoles error:', e);
        await prisma.$disconnect();
        process.exit(1);
    });
}
//# sourceMappingURL=seedRoles.js.map