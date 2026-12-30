"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.auditContextMiddleware = auditContextMiddleware;
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const prisma_1 = require("../lib/prisma");
const auditContext_1 = require("../lib/auditContext");
function userIdFromToken(req) {
    const auth = req.headers.authorization;
    if (!auth || !auth.startsWith('Bearer '))
        return null;
    const secret = process.env.JWT_SECRET;
    if (!secret)
        return null;
    try {
        const decoded = jsonwebtoken_1.default.verify(auth.split(' ')[1], secret);
        return typeof decoded.id === 'string' ? decoded.id : null;
    }
    catch {
        return null;
    }
}
async function auditContextMiddleware(req, res, next) {
    const userId = (typeof req.user === 'string' ? req.user : null) ?? userIdFromToken(req);
    const ipAddress = req.ip ?? null;
    const userAgent = req.headers['user-agent'] ?? null;
    let userName = 'system';
    if (userId) {
        try {
            const u = await prisma_1.prisma.user.findUnique({
                where: { id: userId },
                select: { firstName: true, lastName: true, email: true },
            });
            if (u) {
                const full = [u.firstName, u.lastName].filter(Boolean).join(' ').trim();
                userName = full || u.email || 'system';
            }
        }
        catch {
            userName = 'system';
        }
    }
    const ctx = { userId, userName, ipAddress, userAgent };
    (0, auditContext_1.runWithAuditContext)(ctx, () => next());
}
module.exports = { auditContextMiddleware };
module.exports.auditContextMiddleware = auditContextMiddleware;
//# sourceMappingURL=auditContext.js.map