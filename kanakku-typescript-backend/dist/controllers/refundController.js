"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.list = list;
exports.getById = getById;
const prisma_1 = require("../lib/prisma");
const tenantScope_1 = require("../lib/tenantScope");
async function list(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const page = Math.max(1, parseInt(req.query.page ?? '1', 10));
        const limit = Math.min(100, Math.max(1, parseInt(req.query.limit ?? '10', 10)));
        const where = { userId };
        const [rows, total] = await Promise.all([
            prisma_1.prisma.refund.findMany({
                where,
                orderBy: { createdAt: 'desc' },
                skip: (page - 1) * limit,
                take: limit,
            }),
            prisma_1.prisma.refund.count({ where }),
        ]);
        res.json({
            success: true,
            data: {
                refunds: rows.map((r) => ({ ...r })),
                pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
            },
        });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('refund list error:', err);
        res.status(500).json({ success: false, message: 'Failed to list refunds' });
    }
}
async function getById(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const row = await prisma_1.prisma.refund.findFirst({ where: { id, userId } });
        if (!row) {
            res.status(404).json({ success: false, message: 'Refund not found' });
            return;
        }
        res.json({ success: true, data: { refund: { ...row } } });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('refund getById error:', err);
        res.status(500).json({ success: false, message: 'Failed to load refund' });
    }
}
const handlers = { list, getById };
module.exports = handlers;
module.exports.default = handlers;
//# sourceMappingURL=refundController.js.map