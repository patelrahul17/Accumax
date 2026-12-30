"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createRole = createRole;
exports.getRoles = getRoles;
exports.listUsersByRole = listUsersByRole;
exports.getAllRoles = getAllRoles;
exports.updateRole = updateRole;
exports.deleteRole = deleteRole;
const prisma_1 = require("../lib/prisma");
const tenantScope_1 = require("../lib/tenantScope");
function handleUnauthorized(res, err) {
    if (err instanceof tenantScope_1.UnauthorizedError) {
        res.status(err.status).json({ success: false, message: err.message });
        return true;
    }
    return false;
}
async function createRole(req, res) {
    try {
        const { roleName, status = true } = req.body;
        const userId = (0, tenantScope_1.requireUserId)(req);
        const errors = {};
        if (!roleName || !roleName.trim()) {
            errors.roleName = 'Role name is required';
        }
        const user = await prisma_1.prisma.user.findUnique({ where: { id: userId } });
        if (!user) {
            res.status(422).json({
                message: 'Validation failed',
                errors: { user: 'User not found' },
            });
            return;
        }
        if (!errors.roleName && roleName) {
            const existingRole = await prisma_1.prisma.role.findFirst({
                where: {
                    roleName: roleName.trim(),
                    deletedAt: null,
                },
            });
            if (existingRole) {
                errors.roleName = 'Role name already exists';
            }
        }
        if (Object.keys(errors).length > 0) {
            res.status(422).json({
                message: 'Validation failed',
                errors,
            });
            return;
        }
        const role = await prisma_1.prisma.role.create({
            data: {
                roleName: roleName.trim(),
                status: Boolean(status),
                createdBy: userId,
            },
        });
        res.status(201).json({
            success: true,
            message: 'Role created successfully',
            data: {
                id: role.id,
                roleName: role.roleName,
                status: role.status,
                createdBy: role.createdBy,
                createdAt: role.createdAt,
            },
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('Role creation error:', err);
        res.status(500).json({
            success: false,
            message: 'Error creating role',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function getRoles(req, res) {
    try {
        const page = Number(req.query.page ?? 1);
        const limit = Number(req.query.limit ?? 10);
        const search = (req.query.search ?? '').trim();
        const status = req.query.status;
        const where = { deletedAt: null };
        if (search) {
            where.roleName = { contains: search };
        }
        if (status !== undefined) {
            where.status = status === 'true';
        }
        const total = await prisma_1.prisma.role.count({ where });
        const roles = await prisma_1.prisma.role.findMany({
            where,
            orderBy: { roleName: 'asc' },
            skip: (page - 1) * limit,
            take: limit,
        });
        const formattedRoles = roles.map((role) => ({
            id: role.id,
            roleName: role.roleName,
            status: role.status,
            createdBy: role.createdBy || null,
            createdAt: role.createdAt,
            updatedAt: role.updatedAt,
        }));
        res.status(200).json({
            success: true,
            message: 'Roles fetched successfully',
            data: {
                roles: formattedRoles,
                pagination: {
                    total,
                    page,
                    limit,
                    totalPages: Math.ceil(total / limit),
                },
            },
        });
    }
    catch (err) {
        console.error('Error fetching roles:', err);
        res.status(500).json({
            success: false,
            message: 'Error fetching roles',
            error: process.env.NODE_ENV === 'development'
                ? err instanceof Error
                    ? err.message
                    : String(err)
                : 'Internal server error',
        });
    }
}
async function listUsersByRole(req, res) {
    try {
        const { roleId } = req.params;
        const search = (req.query.search ?? '').trim();
        const role = await prisma_1.prisma.role.findUnique({ where: { id: roleId } });
        if (!role) {
            res.status(404).json({
                success: false,
                message: 'Role not found',
            });
            return;
        }
        const where = { roleId };
        if (search !== '') {
            where.OR = [
                { firstName: { contains: search } },
                { lastName: { contains: search } },
                { email: { contains: search } },
                { phone: { contains: search } },
            ];
        }
        const users = await prisma_1.prisma.user.findMany({
            where,
            orderBy: { createdAt: 'desc' },
            take: search !== '' ? 10 : undefined,
            select: {
                id: true,
                firstName: true,
                lastName: true,
                email: true,
                phone: true,
                profileImage: true,
                balance: true,
                balance_type: true,
                createdAt: true,
                roleId: true,
                role: { select: { roleName: true } },
            },
        });
        res.status(200).json({
            success: true,
            count: users.length,
            role: {
                id: role.id,
                name: role.roleName,
            },
            data: users,
        });
    }
    catch (err) {
        console.error('Error listing users by role:', err);
        res.status(500).json({
            success: false,
            message: 'Error listing users by role',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function getAllRoles(req, res) {
    try {
        const search = (req.query.search ?? '').trim();
        const status = req.query.status;
        const where = { deletedAt: null };
        if (search) {
            where.roleName = { contains: search };
        }
        if (status !== undefined) {
            where.status = status === 'true';
        }
        const roles = await prisma_1.prisma.role.findMany({
            where,
            orderBy: { roleName: 'asc' },
        });
        const formattedRoles = roles.map((role) => ({
            id: role.id,
            roleName: role.roleName,
            status: role.status,
            createdBy: role.createdBy || null,
            createdAt: role.createdAt,
            updatedAt: role.updatedAt,
        }));
        res.status(200).json({
            success: true,
            message: 'All roles fetched successfully',
            data: formattedRoles,
        });
    }
    catch (err) {
        console.error('Error fetching roles:', err);
        res.status(500).json({
            success: false,
            message: 'Error fetching roles',
            error: process.env.NODE_ENV === 'development'
                ? err instanceof Error
                    ? err.message
                    : String(err)
                : 'Internal server error',
        });
    }
}
async function updateRole(req, res) {
    try {
        const { id } = req.params;
        const { roleName, status } = req.body;
        const role = await prisma_1.prisma.role.findUnique({ where: { id } });
        if (!role || role.deletedAt) {
            res.status(404).json({
                success: false,
                message: 'Role not found',
            });
            return;
        }
        const data = {};
        if (roleName !== undefined) {
            if (!roleName.trim()) {
                res.status(400).json({
                    success: false,
                    message: 'Role name is required',
                });
                return;
            }
            const existingRole = await prisma_1.prisma.role.findFirst({
                where: {
                    roleName: roleName.trim(),
                    deletedAt: null,
                    NOT: { id },
                },
            });
            if (existingRole) {
                res.status(400).json({
                    success: false,
                    message: 'Role name already exists',
                });
                return;
            }
            data.roleName = roleName.trim();
        }
        if (status !== undefined) {
            data.status = status;
        }
        const updated = await prisma_1.prisma.role.update({
            where: { id },
            data,
        });
        res.status(200).json({
            success: true,
            message: 'Role updated successfully',
            data: {
                id: updated.id,
                roleName: updated.roleName,
                status: updated.status,
                createdBy: updated.createdBy,
                createdAt: updated.createdAt,
                updatedAt: updated.updatedAt,
            },
        });
    }
    catch (err) {
        console.error('Error updating role:', err);
        res.status(500).json({
            success: false,
            message: 'Error updating role',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function deleteRole(req, res) {
    try {
        const { id } = req.params;
        const role = await prisma_1.prisma.role.findUnique({ where: { id } });
        if (!role || role.deletedAt) {
            res.status(404).json({
                success: false,
                message: 'Role not found',
            });
            return;
        }
        const userCount = await prisma_1.prisma.user.count({ where: { roleId: id, isDeleted: false } });
        if (userCount > 0) {
            res.status(409).json({
                success: false,
                message: `Cannot delete role "${role.roleName}" – it is assigned to ${userCount} user${userCount === 1 ? '' : 's'}. Re-assign those users first.`,
            });
            return;
        }
        await prisma_1.prisma.role.update({
            where: { id },
            data: { deletedAt: new Date() },
        });
        res.status(200).json({
            success: true,
            message: 'Role deleted successfully',
        });
    }
    catch (err) {
        console.error('Error deleting role:', err);
        res.status(500).json({
            success: false,
            message: 'Error deleting role',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
module.exports = {
    createRole,
    getRoles,
    getAllRoles,
    updateRole,
    deleteRole,
    listUsersByRole,
};
module.exports.createRole = createRole;
module.exports.getRoles = getRoles;
module.exports.getAllRoles = getAllRoles;
module.exports.updateRole = updateRole;
module.exports.deleteRole = deleteRole;
module.exports.listUsersByRole = listUsersByRole;
//# sourceMappingURL=roleController.js.map