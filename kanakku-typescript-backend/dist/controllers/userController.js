"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.createStaffUser = createStaffUser;
exports.listStaffUsers = listStaffUsers;
exports.updateStaffUser = updateStaffUser;
exports.deleteStaffUser = deleteStaffUser;
const fs_1 = __importDefault(require("fs"));
const prisma_1 = require("../lib/prisma");
const password_1 = require("../utils/password");
const tenantScope_1 = require("../lib/tenantScope");
const defaultRoles_1 = require("../lib/defaultRoles");
async function isLastOwner(targetUserId, ownerRoleId) {
    let resolvedOwnerRoleId = ownerRoleId;
    if (!resolvedOwnerRoleId) {
        const ownerRole = await prisma_1.prisma.role.findFirst({
            where: { roleName: { equals: defaultRoles_1.OWNER_ROLE_NAME }, deletedAt: null },
            select: { id: true },
        });
        if (!ownerRole)
            return false;
        resolvedOwnerRoleId = ownerRole.id;
    }
    const target = await prisma_1.prisma.user.findUnique({ where: { id: targetUserId }, select: { roleId: true } });
    if (!target || target.roleId !== resolvedOwnerRoleId)
        return false;
    const ownerCount = await prisma_1.prisma.user.count({ where: { roleId: resolvedOwnerRoleId, isDeleted: false } });
    return ownerCount <= 1;
}
function tryUnlink(filePath) {
    if (!filePath)
        return;
    try {
        fs_1.default.unlinkSync(filePath);
    }
    catch (err) {
        console.warn('Could not unlink upload', filePath, err);
    }
}
async function createStaffUser(req, res) {
    try {
        const { firstName, lastName, email, phone, gender, dateOfBirth, password, address, country, state, city, postalCode, roleId, } = req.body;
        const existingUser = await prisma_1.prisma.user.findUnique({ where: { email } });
        if (existingUser) {
            tryUnlink(req.file?.path);
            res.status(400).json({
                success: false,
                message: 'Email is already registered',
            });
            return;
        }
        const role = await prisma_1.prisma.role.findUnique({ where: { id: roleId } });
        if (!role) {
            tryUnlink(req.file?.path);
            res.status(404).json({
                success: false,
                message: 'Role not found',
            });
            return;
        }
        const hashedPassword = await (0, password_1.hashPassword)(password);
        const ownerId = (0, tenantScope_1.requireUserId)(req);
        const newUser = await prisma_1.prisma.user.create({
            data: {
                firstName,
                lastName,
                email,
                phone,
                gender: gender,
                dateOfBirth: dateOfBirth ? new Date(dateOfBirth) : undefined,
                password: hashedPassword,
                address,
                countryId: country,
                stateId: state,
                cityId: city,
                postalCode,
                user_type: 3,
                roleId,
                ownerId,
                profileImage: req.file ? req.file.path : null,
            },
        });
        res.status(201).json({
            success: true,
            message: 'Staff user created successfully',
            data: {
                id: newUser.id,
                name: `${newUser.firstName} ${newUser.lastName ?? ''}`.trim(),
                email: newUser.email,
                role: role.roleName,
                profileImage: newUser.profileImage
                    ? `${req.protocol}://${req.get('host')}/${newUser.profileImage.replace(/\\/g, '/')}`
                    : null,
            },
        });
    }
    catch (err) {
        console.error('Staff creation error:', err);
        tryUnlink(req.file?.path);
        res.status(500).json({
            success: false,
            message: 'Error creating staff user',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
const USER_TYPE_LABEL = {
    1: 'Admin',
    2: 'Vendor',
    3: 'Staff',
    4: 'Maintainer',
    5: 'Supplier',
};
async function listStaffUsers(req, res) {
    try {
        const page = parseInt(String(req.query.page ?? 1), 10);
        const limit = parseInt(String(req.query.limit ?? 10), 10);
        const search = (req.query.search ?? '').trim();
        const userTypeParam = req.query.user_type;
        const userTypeParsed = userTypeParam !== undefined ? parseInt(userTypeParam, 10) : undefined;
        const userTypeFilter = userTypeParsed !== undefined && !isNaN(userTypeParsed) ? userTypeParsed : undefined;
        const tenantId = (0, tenantScope_1.requireUserId)(req);
        const where = {
            NOT: { user_type: 999 },
            AND: [{ OR: [{ id: tenantId }, { ownerId: tenantId }] }],
            ...(userTypeFilter !== undefined ? { user_type: userTypeFilter } : {}),
        };
        if (search) {
            where.OR = [
                { firstName: { contains: search } },
                { lastName: { contains: search } },
                { email: { contains: search } },
                { phone: { contains: search } },
            ];
        }
        const [total, users] = await Promise.all([
            prisma_1.prisma.user.count({ where }),
            prisma_1.prisma.user.findMany({
                where,
                orderBy: { firstName: 'asc' },
                skip: (page - 1) * limit,
                take: limit,
                include: {
                    role: { select: { id: true, roleName: true } },
                },
            }),
        ]);
        const formattedUsers = users.map((user) => ({
            id: user.id,
            firstName: user.firstName || '',
            lastName: user.lastName || '',
            email: user.email || '',
            phone: user.phone || '',
            gender: user.gender || '',
            dateOfBirth: user.dateOfBirth || null,
            address: user.address || '',
            user_type: user.user_type,
            userTypeLabel: USER_TYPE_LABEL[user.user_type] ?? `Type ${user.user_type}`,
            roleid: user.role ? user.role.id : '',
            roleName: user.role ? user.role.roleName : 'N/A',
            profileImage: user.profileImage
                ? `${req.protocol}://${req.get('host')}/${user.profileImage.replace(/\\/g, '/')}`
                : null,
            createdAt: user.createdAt,
        }));
        res.status(200).json({
            success: true,
            message: 'Users fetched successfully',
            data: {
                users: formattedUsers,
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
        console.error('Error fetching users:', err);
        res.status(500).json({
            success: false,
            message: 'Error fetching users',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function updateStaffUser(req, res) {
    try {
        const { id } = req.params;
        const { firstName, lastName, email, phone, gender, dateOfBirth, password, address, country, state, city, postalCode, roleId, } = req.body;
        const user = await prisma_1.prisma.user.findUnique({ where: { id } });
        if (!user) {
            res.status(404).json({
                success: false,
                message: 'Staff user not found',
            });
            return;
        }
        const ownerRole = await prisma_1.prisma.role.findFirst({
            where: { roleName: { equals: defaultRoles_1.OWNER_ROLE_NAME }, deletedAt: null },
            select: { id: true },
        });
        const removingOwnerRole = !!ownerRole && roleId !== undefined && roleId !== ownerRole.id;
        if (removingOwnerRole && (await isLastOwner(id, ownerRole.id))) {
            res.status(409).json({
                success: false,
                message: 'Cannot remove the Owner role from the last owner',
            });
            return;
        }
        if (email && email !== user.email) {
            const clash = await prisma_1.prisma.user.findUnique({ where: { email } });
            if (clash) {
                res.status(400).json({
                    success: false,
                    message: 'Email is already registered',
                });
                return;
            }
        }
        if (roleId) {
            const role = await prisma_1.prisma.role.findUnique({ where: { id: roleId } });
            if (!role) {
                res.status(404).json({
                    success: false,
                    message: 'Role not found',
                });
                return;
            }
        }
        const data = {
            firstName: firstName || user.firstName,
            lastName: lastName || user.lastName,
            email: email || user.email,
            phone: phone || user.phone,
            gender: gender || user.gender || undefined,
            dateOfBirth: dateOfBirth ? new Date(dateOfBirth) : user.dateOfBirth || undefined,
            address: address || user.address,
            postalCode: postalCode || user.postalCode,
        };
        if (country) {
            data.country = { connect: { id: country } };
        }
        if (state) {
            data.state = { connect: { id: state } };
        }
        if (city) {
            data.city = { connect: { id: city } };
        }
        if (roleId) {
            data.role = { connect: { id: roleId } };
        }
        if (password) {
            data.password = await (0, password_1.hashPassword)(password);
        }
        if (req.file) {
            if (user.profileImage && fs_1.default.existsSync(user.profileImage)) {
                fs_1.default.unlinkSync(user.profileImage);
            }
            data.profileImage = req.file.path;
        }
        const updated = await prisma_1.prisma.user.update({
            where: { id },
            data,
        });
        res.status(200).json({
            success: true,
            message: 'Staff user updated successfully',
            data: updated,
        });
    }
    catch (err) {
        console.error('Error updating staff user:', err);
        res.status(500).json({
            success: false,
            message: 'Error updating staff user',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function deleteStaffUser(req, res) {
    try {
        const { id } = req.params;
        const user = await prisma_1.prisma.user.findUnique({ where: { id } });
        if (!user) {
            res.status(404).json({
                success: false,
                message: 'User not found',
            });
            return;
        }
        if (await isLastOwner(id)) {
            res.status(409).json({
                success: false,
                message: 'Cannot delete the last owner',
            });
            return;
        }
        await prisma_1.prisma.user.delete({ where: { id } });
        res.status(200).json({
            success: true,
            message: 'Staff user permanently deleted successfully',
        });
    }
    catch (err) {
        console.error('Error deleting staff user:', err);
        res.status(500).json({
            success: false,
            message: 'Error deleting staff user',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
module.exports = {
    createStaffUser,
    listStaffUsers,
    updateStaffUser,
    deleteStaffUser,
};
module.exports.createStaffUser = createStaffUser;
module.exports.listStaffUsers = listStaffUsers;
module.exports.updateStaffUser = updateStaffUser;
module.exports.deleteStaffUser = deleteStaffUser;
//# sourceMappingURL=userController.js.map