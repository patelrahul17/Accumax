"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createOrUpdatePermissions = createOrUpdatePermissions;
exports.getPermissionsByRole = getPermissionsByRole;
exports.getModuleHierarchy = getModuleHierarchy;
const prisma_1 = require("../lib/prisma");
async function createOrUpdatePermissions(req, res) {
    try {
        const { roleId, permissions } = req.body;
        if (!roleId) {
            res.status(404).json({
                success: false,
                message: 'Role not found',
            });
            return;
        }
        const role = await prisma_1.prisma.role.findUnique({ where: { id: roleId } });
        if (!role) {
            res.status(404).json({
                success: false,
                message: 'Role not found',
            });
            return;
        }
        if (!Array.isArray(permissions) || permissions.length === 0) {
            res.status(400).json({
                success: false,
                message: 'Permissions array is required',
            });
            return;
        }
        const updatedPermissions = await prisma_1.prisma.$transaction(async (tx) => {
            const results = [];
            for (const perm of permissions) {
                if (!perm.moduleId) {
                    throw new Error('__MISSING_MODULE_ID__');
                }
                const existingPermission = await tx.permission.findFirst({
                    where: {
                        roleId,
                        moduleId: perm.moduleId,
                        deletedAt: null,
                    },
                });
                if (existingPermission) {
                    const updated = await tx.permission.update({
                        where: { id: existingPermission.id },
                        data: {
                            create: perm.create || false,
                            edit: perm.edit || false,
                            delete: perm.delete || false,
                            view: perm.view || false,
                            allowAll: perm.allowAll || false,
                        },
                    });
                    results.push(updated);
                }
                else {
                    const created = await tx.permission.create({
                        data: {
                            roleId,
                            moduleId: perm.moduleId,
                            create: perm.create || false,
                            edit: perm.edit || false,
                            delete: perm.delete || false,
                            view: perm.view || false,
                            allowAll: perm.allowAll || false,
                        },
                    });
                    results.push(created);
                }
            }
            return results;
        });
        res.status(200).json({
            success: true,
            message: 'Permissions created or updated successfully',
            data: updatedPermissions,
        });
    }
    catch (err) {
        if (err instanceof Error && err.message === '__MISSING_MODULE_ID__') {
            res.status(400).json({
                success: false,
                message: 'Each permission must have a moduleId',
            });
            return;
        }
        console.error('Error in createOrUpdatePermissions:', err);
        res.status(500).json({
            success: false,
            message: 'Error creating/updating permissions',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function getPermissionsByRole(req, res) {
    try {
        const { roleId } = req.params;
        const role = await prisma_1.prisma.role.findFirst({
            where: { id: roleId, deletedAt: null },
        });
        if (!role) {
            res.status(404).json({
                success: false,
                message: 'Role not found or has been deleted',
            });
            return;
        }
        const permissions = await prisma_1.prisma.permission.findMany({
            where: { roleId, deletedAt: null },
            include: {
                module: {
                    select: {
                        id: true,
                        moduleName: true,
                        createdAt: true,
                        updatedAt: true,
                    },
                },
            },
        });
        res.status(200).json({
            success: true,
            message: 'Permissions fetched successfully',
            data: {
                roleId: role.id,
                roleName: role.roleName,
                permissions,
            },
        });
    }
    catch (err) {
        console.error('Error fetching permissions:', err);
        res.status(500).json({
            success: false,
            message: 'Error fetching permissions',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function getModuleHierarchy(_req, res) {
    try {
        const modules = await prisma_1.prisma.module.findMany({
            where: { deletedAt: null },
        });
        const moduleMap = {};
        modules.forEach((mod) => {
            moduleMap[mod.id] = { ...mod, children: [] };
        });
        const hierarchy = [];
        modules.forEach((mod) => {
            if (mod.parentId) {
                if (moduleMap[mod.parentId]) {
                    moduleMap[mod.parentId].children.push(moduleMap[mod.id]);
                }
            }
            else {
                hierarchy.push(moduleMap[mod.id]);
            }
        });
        res.status(200).json({
            success: true,
            message: 'Modules fetched successfully',
            data: hierarchy,
        });
    }
    catch (error) {
        console.error('Error fetching module hierarchy:', error);
        res.status(500).json({
            success: false,
            message: 'Server error while fetching modules',
            error: error instanceof Error ? error.message : String(error),
        });
    }
}
module.exports = {
    createOrUpdatePermissions,
    getModuleHierarchy,
    getPermissionsByRole,
};
module.exports.createOrUpdatePermissions = createOrUpdatePermissions;
module.exports.getModuleHierarchy = getModuleHierarchy;
module.exports.getPermissionsByRole = getPermissionsByRole;
//# sourceMappingURL=permissionController.js.map