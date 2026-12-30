"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.resetPassword = resetPassword;
exports.deleteAccount = deleteAccount;
exports.getLoginActivitiesByUser = getLoginActivitiesByUser;
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const prisma_1 = require("../lib/prisma");
const password_1 = require("../utils/password");
async function resetPassword(req, res) {
    try {
        const { userId } = req.params;
        const { oldPassword, newPassword } = req.body;
        const user = await prisma_1.prisma.user.findUnique({ where: { id: userId } });
        if (!user) {
            res.status(404).json({
                success: false,
                message: 'User not found',
            });
            return;
        }
        const isMatch = await (0, password_1.comparePassword)(oldPassword, user.password);
        if (!isMatch) {
            res.status(401).json({
                success: false,
                message: 'Old password is incorrect',
            });
            return;
        }
        const hashed = await (0, password_1.hashPassword)(newPassword);
        await prisma_1.prisma.user.update({
            where: { id: userId },
            data: { password: hashed },
        });
        res.status(200).json({
            success: true,
            message: 'Password updated successfully',
        });
    }
    catch (err) {
        console.error('Password reset error:', err);
        res.status(500).json({
            success: false,
            message: 'Error resetting password',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function deleteAccount(req, res) {
    try {
        const { userId } = req.params;
        const user = await prisma_1.prisma.user.findUnique({ where: { id: userId } });
        if (!user) {
            res.status(404).json({
                success: false,
                message: 'User not found',
            });
            return;
        }
        if (user.profileImage) {
            const profileImagePath = path_1.default.join(__dirname, '../public', user.profileImage);
            if (fs_1.default.existsSync(profileImagePath)) {
                try {
                    fs_1.default.unlinkSync(profileImagePath);
                }
                catch (fileErr) {
                    console.warn('Could not unlink profile image', profileImagePath, fileErr);
                }
            }
        }
        await prisma_1.prisma.user.delete({ where: { id: userId } });
        res.status(200).json({
            success: true,
            message: 'Account deleted successfully',
        });
    }
    catch (err) {
        console.error('Delete account error:', err);
        res.status(500).json({
            success: false,
            message: 'Error deleting account',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function getLoginActivitiesByUser(req, res) {
    try {
        const { userId } = req.params;
        const page = Number(req.query.page ?? 1);
        const limit = Number(req.query.limit ?? 10);
        const skip = (page - 1) * limit;
        const total = await prisma_1.prisma.loginActivity.count({ where: { userId } });
        const activities = await prisma_1.prisma.loginActivity.findMany({
            where: { userId },
            orderBy: { loginAt: 'desc' },
            skip,
            take: limit,
            include: {
                user: {
                    select: {
                        firstName: true,
                        lastName: true,
                        email: true,
                    },
                },
            },
        });
        if (!activities.length) {
            res.status(404).json({
                success: false,
                message: 'No login activities found for this user',
            });
            return;
        }
        res.status(200).json({
            success: true,
            message: 'Login activities fetched successfully',
            data: activities,
            pagination: {
                total,
                page,
                limit,
                totalPages: Math.ceil(total / limit),
            },
        });
    }
    catch (err) {
        console.error('Error fetching login activities:', err);
        res.status(500).json({
            success: false,
            message: 'Server error while fetching login activities',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
module.exports = {
    resetPassword,
    deleteAccount,
    getLoginActivitiesByUser,
};
module.exports.resetPassword = resetPassword;
module.exports.deleteAccount = deleteAccount;
module.exports.getLoginActivitiesByUser = getLoginActivitiesByUser;
//# sourceMappingURL=securityController.js.map