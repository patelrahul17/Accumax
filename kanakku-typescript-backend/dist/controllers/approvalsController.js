"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.listPending = listPending;
const prisma_1 = require("../lib/prisma");
const tenantScope_1 = require("../lib/tenantScope");
function handleUnauthorized(res, err) {
    if (err instanceof tenantScope_1.UnauthorizedError) {
        res.status(err.status).json({ success: false, message: err.message });
        return true;
    }
    return false;
}
async function listPending(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const [invoices, expenses, purchases] = await Promise.all([
            prisma_1.prisma.invoice.findMany({
                where: { userId, approvalStatus: 'PENDING', isDeleted: false },
                select: {
                    id: true,
                    invoiceNumber: true,
                    TotalAmount: true,
                    invoiceDate: true,
                },
                orderBy: { createdAt: 'desc' },
            }),
            prisma_1.prisma.expense.findMany({
                where: { userId, approvalStatus: 'PENDING', isDeleted: false },
                select: {
                    id: true,
                    expenseId: true,
                    amount: true,
                    expenseDate: true,
                },
                orderBy: { createdAt: 'desc' },
            }),
            prisma_1.prisma.purchase.findMany({
                where: { userId, approvalStatus: 'PENDING', isDeleted: false },
                select: {
                    id: true,
                    purchaseId: true,
                    totalAmount: true,
                    purchaseDate: true,
                },
                orderBy: { createdAt: 'desc' },
            }),
        ]);
        res.status(200).json({
            success: true,
            message: 'Pending approvals retrieved',
            data: {
                invoices: invoices.map((i) => ({
                    id: i.id,
                    number: i.invoiceNumber,
                    amount: i.TotalAmount,
                    date: i.invoiceDate,
                })),
                expenses: expenses.map((e) => ({
                    id: e.id,
                    number: e.expenseId,
                    amount: e.amount,
                    date: e.expenseDate,
                })),
                purchases: purchases.map((p) => ({
                    id: p.id,
                    number: p.purchaseId,
                    amount: p.totalAmount,
                    date: p.purchaseDate,
                })),
            },
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('listPending approvals error:', err);
        res.status(500).json({
            success: false,
            message: 'Error fetching pending approvals',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
module.exports = { listPending };
module.exports.listPending = listPending;
//# sourceMappingURL=approvalsController.js.map