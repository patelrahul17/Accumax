"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.aiRateLimit = aiRateLimit;
const prisma_1 = require("../lib/prisma");
const tenantScope_1 = require("../lib/tenantScope");
const WINDOW_MS = 24 * 60 * 60 * 1000;
function maxCallsPerDay() {
    const raw = process.env.AI_MAX_CALLS_PER_DAY;
    const n = raw != null ? parseInt(raw, 10) : NaN;
    return Number.isFinite(n) && n > 0 ? n : 200;
}
async function aiRateLimit(req, res, next) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const limit = maxCallsPerDay();
        const windowStart = new Date(Date.now() - WINDOW_MS);
        const count = await prisma_1.prisma.aiUsageLog.count({
            where: { userId, createdAt: { gte: windowStart } },
        });
        if (count >= limit) {
            const oldest = await prisma_1.prisma.aiUsageLog.findFirst({
                where: { userId, createdAt: { gte: windowStart } },
                orderBy: { createdAt: 'asc' },
                select: { createdAt: true },
            });
            const retryAfter = oldest
                ? Math.max(1, Math.ceil((oldest.createdAt.getTime() + WINDOW_MS - Date.now()) / 1000))
                : Math.ceil(WINDOW_MS / 1000);
            res.setHeader('Retry-After', String(retryAfter));
            res.status(429).json({
                success: false,
                error: 'Daily AI quota exceeded',
                message: `You have reached the daily limit of ${limit} AI calls. Try again later.`,
                retryAfter,
            });
            return;
        }
        next();
    }
    catch (err) {
        console.error('aiRateLimit error (failing open):', err);
        next();
    }
}
module.exports = aiRateLimit;
module.exports.aiRateLimit = aiRateLimit;
module.exports.default = aiRateLimit;
//# sourceMappingURL=aiRateLimit.js.map