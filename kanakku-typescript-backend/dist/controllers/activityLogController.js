"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.listActivityLogs = listActivityLogs;
const prisma_1 = require("../lib/prisma");
const tenantScope_1 = require("../lib/tenantScope");
const VALID_ACTIONS = new Set(['CREATE', 'UPDATE', 'DELETE']);
function toPositiveInt(value, fallback) {
    const n = Number(value);
    return Number.isFinite(n) && n >= 1 ? Math.floor(n) : fallback;
}
async function listActivityLogs(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const page = toPositiveInt(req.query.page, 1);
        const limit = toPositiveInt(req.query.limit, 10);
        const skip = (page - 1) * limit;
        const where = { userId };
        const { entityType, entityId, action, dateFrom, dateTo, search } = req.query;
        if (entityType)
            where.entityType = entityType;
        if (entityId)
            where.entityId = entityId;
        if (action) {
            if (!VALID_ACTIONS.has(action)) {
                res.status(400).json({ success: false, message: 'Invalid action value' });
                return;
            }
            where.action = action;
        }
        if (dateFrom || dateTo) {
            where.createdAt = {};
            if (dateFrom)
                where.createdAt.gte = new Date(dateFrom);
            if (dateTo)
                where.createdAt.lte = new Date(dateTo);
        }
        if (search) {
            where.OR = [
                { summary: { contains: search } },
                { entityLabel: { contains: search } },
            ];
        }
        const [total, items] = await Promise.all([
            prisma_1.prisma.auditLog.count({ where }),
            prisma_1.prisma.auditLog.findMany({ where, orderBy: { createdAt: 'desc' }, skip, take: limit }),
        ]);
        res.status(200).json({
            success: true,
            message: 'Activity logs fetched successfully',
            data: {
                items,
                pagination: { total, page, limit, totalPages: Math.ceil(total / limit) },
            },
        });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: 'Not authorized' });
            return;
        }
        console.error('Error fetching activity logs:', err);
        res.status(500).json({
            success: false,
            message: 'Server error while fetching activity logs',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
module.exports = { listActivityLogs };
module.exports.listActivityLogs = listActivityLogs;
//# sourceMappingURL=activityLogController.js.map