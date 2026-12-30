"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getUsage = getUsage;
exports.getUsageSummary = getUsageSummary;
const prisma_1 = require("../lib/prisma");
const tenantScope_1 = require("../lib/tenantScope");
function startOfMonth(d) {
    return new Date(d.getFullYear(), d.getMonth(), 1, 0, 0, 0, 0);
}
function dayKey(d) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
}
function parseDate(value) {
    if (typeof value !== 'string' || !value.trim())
        return null;
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
}
async function getUsage(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const now = new Date();
        const to = parseDate(req.query.to) ?? now;
        const defaultFrom = new Date(to);
        defaultFrom.setDate(defaultFrom.getDate() - 29);
        defaultFrom.setHours(0, 0, 0, 0);
        const from = parseDate(req.query.from) ?? defaultFrom;
        const fromBound = new Date(from);
        fromBound.setHours(0, 0, 0, 0);
        const toBound = new Date(to);
        toBound.setHours(23, 59, 59, 999);
        const rows = await prisma_1.prisma.aiUsageLog.findMany({
            where: { userId, createdAt: { gte: fromBound, lte: toBound } },
            select: { feature: true, costUsd: true, createdAt: true },
            orderBy: { createdAt: 'asc' },
        });
        const buckets = new Map();
        const cursor = new Date(fromBound);
        while (cursor <= toBound) {
            const key = dayKey(cursor);
            buckets.set(key, { date: key, callsExtraction: 0, callsChat: 0, totalCostUsd: 0 });
            cursor.setDate(cursor.getDate() + 1);
        }
        for (const row of rows) {
            const key = dayKey(row.createdAt);
            const bucket = buckets.get(key);
            if (!bucket)
                continue;
            if (row.feature === 'extraction')
                bucket.callsExtraction += 1;
            else if (row.feature === 'chat')
                bucket.callsChat += 1;
            bucket.totalCostUsd += row.costUsd ? Number(row.costUsd) : 0;
        }
        const series = Array.from(buckets.values()).map((b) => ({
            ...b,
            totalCostUsd: Math.round((b.totalCostUsd + Number.EPSILON) * 1_000_000) / 1_000_000,
        }));
        res.json({
            success: true,
            data: {
                from: dayKey(fromBound),
                to: dayKey(toBound),
                usage: series,
            },
        });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('aiUsage.getUsage error:', err);
        res.status(500).json({ success: false, message: 'Failed to load AI usage' });
    }
}
async function getUsageSummary(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const now = new Date();
        const since24h = new Date(now.getTime() - 24 * 60 * 60 * 1000);
        const monthStart = startOfMonth(now);
        const [callsLast24h, callsThisMonth, monthAgg] = await Promise.all([
            prisma_1.prisma.aiUsageLog.count({
                where: { userId, createdAt: { gte: since24h } },
            }),
            prisma_1.prisma.aiUsageLog.count({
                where: { userId, createdAt: { gte: monthStart } },
            }),
            prisma_1.prisma.aiUsageLog.aggregate({
                where: { userId, createdAt: { gte: monthStart } },
                _sum: { costUsd: true },
            }),
        ]);
        const totalCostThisMonth = monthAgg._sum.costUsd
            ? Number(monthAgg._sum.costUsd)
            : 0;
        res.json({
            success: true,
            data: {
                summary: {
                    callsLast24h,
                    callsThisMonth,
                    totalCostThisMonth: Math.round((totalCostThisMonth + Number.EPSILON) * 1_000_000) / 1_000_000,
                },
            },
        });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('aiUsage.getUsageSummary error:', err);
        res.status(500).json({ success: false, message: 'Failed to load AI usage summary' });
    }
}
const handlers = { getUsage, getUsageSummary };
module.exports = handlers;
module.exports.default = handlers;
//# sourceMappingURL=aiUsageController.js.map