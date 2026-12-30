"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.protect = protect;
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const prisma_1 = require("../lib/prisma");
async function protect(req, res, next) {
    const auth = req.headers.authorization;
    if (!auth || !auth.startsWith('Bearer ')) {
        res.status(401).json({ message: 'Not authorized' });
        return;
    }
    const secret = process.env.JWT_SECRET;
    if (!secret) {
        res.status(500).json({ message: 'Server misconfigured: JWT_SECRET missing' });
        return;
    }
    let decoded;
    try {
        decoded = jsonwebtoken_1.default.verify(auth.split(' ')[1], secret);
    }
    catch {
        res.status(401).json({ message: 'Invalid token' });
        return;
    }
    let tenantId = decoded.tenantId;
    let userRoleId = null;
    try {
        const user = await prisma_1.prisma.user.findUnique({
            where: { id: decoded.id },
            select: { id: true, ownerId: true, roleId: true },
        });
        if (!user) {
            res.status(401).json({ message: 'Session expired. Please sign in again.' });
            return;
        }
        if (!tenantId) {
            tenantId = user.ownerId ?? user.id;
        }
        userRoleId = user.roleId ?? null;
    }
    catch (err) {
        console.error('protect: user existence check failed, allowing request:', err);
    }
    req.user = decoded.id;
    req.tenantId = tenantId ?? decoded.id;
    let roleId = null;
    let roleName = null;
    const perms = new Map();
    try {
        roleId = userRoleId;
        if (roleId) {
            const role = await prisma_1.prisma.role.findUnique({ where: { id: roleId }, select: { roleName: true } });
            roleName = role?.roleName ?? null;
            const rows = await prisma_1.prisma.permission.findMany({
                where: { roleId, deletedAt: null },
                include: { module: { select: { moduleSlug: true } } },
            });
            for (const p of rows) {
                const slug = p.module?.moduleSlug;
                if (!slug)
                    continue;
                perms.set(slug, {
                    view: !!p.view,
                    create: !!p.create,
                    edit: !!p.edit,
                    delete: !!p.delete,
                    allowAll: !!p.allowAll,
                });
            }
        }
    }
    catch (err) {
        console.error('protect: permission load failed, denying by default:', err);
        perms.clear();
    }
    req.actor = {
        userId: decoded.id,
        tenantId: req.tenantId,
        roleId,
        roleName,
        isOwner: roleName === 'Owner',
        perms,
    };
    next();
}
exports.default = protect;
module.exports = protect;
module.exports.protect = protect;
module.exports.default = protect;
//# sourceMappingURL=authMiddleware.js.map