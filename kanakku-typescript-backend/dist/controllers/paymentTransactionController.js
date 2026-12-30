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
        const statusFilter = req.query.status;
        if (statusFilter)
            where.status = statusFilter;
        const kindFilter = req.query.kind;
        if (kindFilter)
            where.kind = kindFilter;
        const invoiceIdFilter = req.query.invoiceId;
        if (invoiceIdFilter)
            where.invoiceId = invoiceIdFilter;
        const [rows, total] = await Promise.all([
            prisma_1.prisma.paymentTransaction.findMany({
                where,
                include: { invoice: { select: { id: true, invoiceNumber: true } } },
                orderBy: { createdAt: 'desc' },
                skip: (page - 1) * limit,
                take: limit,
            }),
            prisma_1.prisma.paymentTransaction.count({ where }),
        ]);
        res.json({
            success: true,
            data: {
                paymentTransactions: rows.map((r) => ({
                    id: r.id,
                    kind: r.kind,
                    status: r.status,
                    amount: r.amount,
                    currency: r.currency,
                    invoiceId: r.invoiceId,
                    invoice: r.invoice ? { id: r.invoice.id, invoiceNumber: r.invoice.invoiceNumber } : null,
                    gatewayOrderId: r.gatewayOrderId,
                    gatewayPaymentId: r.gatewayPaymentId,
                    createdAt: r.createdAt,
                })),
                pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
            },
        });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('paymentTransaction list error:', err);
        res.status(500).json({ success: false, message: 'Failed to list transactions' });
    }
}
async function getById(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const row = await prisma_1.prisma.paymentTransaction.findFirst({
            where: { id, userId },
            include: {
                invoice: { select: { id: true, invoiceNumber: true } },
                refunds: true,
            },
        });
        if (!row) {
            res.status(404).json({ success: false, message: 'Transaction not found' });
            return;
        }
        res.json({ success: true, data: { paymentTransaction: { ...row } } });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('paymentTransaction getById error:', err);
        res.status(500).json({ success: false, message: 'Failed to load transaction' });
    }
}
const handlers = { list, getById };
module.exports = handlers;
module.exports.default = handlers;
//# sourceMappingURL=paymentTransactionController.js.map