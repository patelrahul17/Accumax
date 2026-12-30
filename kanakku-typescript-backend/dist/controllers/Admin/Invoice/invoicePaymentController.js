"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.listInvoicePayments = listInvoicePayments;
exports.invoiceActivity = invoiceActivity;
exports.voidInvoicePayment = voidInvoicePayment;
const prisma_1 = require("../../../lib/prisma");
const tenantScope_1 = require("../../../lib/tenantScope");
const prismaError_1 = require("../../../middleware/prismaError");
const voidPaymentEffects_1 = require("../../../lib/ledger/voidPaymentEffects");
const invoiceOutstanding_1 = require("../../../lib/invoiceOutstanding");
function handleUnauthorized(res, err) {
    if (err instanceof tenantScope_1.UnauthorizedError) {
        res.status(err.status).json({ success: false, message: err.message });
        return true;
    }
    return false;
}
function toPositiveInt(value, fallback) {
    const n = Number(value);
    return Number.isFinite(n) && n >= 1 ? Math.floor(n) : fallback;
}
async function listInvoicePayments(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const invoice = await prisma_1.prisma.invoice.findFirst({
            where: { id, userId, isDeleted: false },
            select: { id: true, TotalAmount: true, status: true },
        });
        if (!invoice) {
            res.status(404).json({ success: false, message: 'Invoice not found' });
            return;
        }
        const payments = await prisma_1.prisma.invoicePayment.findMany({
            where: { invoiceId: id },
            orderBy: { received_on: 'desc' },
            select: {
                id: true,
                amount: true,
                received_on: true,
                reference: true,
                notes: true,
                isVoided: true,
                voidedAt: true,
                voidReason: true,
                paymentMode: { select: { name: true } },
                bank: { select: { bankName: true } },
                receivedByUser: { select: { firstName: true, lastName: true } },
                voidedBy: { select: { firstName: true, lastName: true } },
            },
        });
        const paid = payments
            .filter((p) => !p.isVoided)
            .reduce((sum, p) => sum + Number(p.amount), 0);
        const total = Number(invoice.TotalAmount);
        res.status(200).json({
            success: true,
            message: 'Invoice payments fetched successfully',
            data: {
                payments,
                summary: {
                    total,
                    paid,
                    remaining: total - paid,
                    status: invoice.status,
                },
            },
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        (0, prismaError_1.sendPrismaError)(res, err);
    }
}
async function invoiceActivity(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const invoice = await prisma_1.prisma.invoice.findFirst({
            where: { id, userId, isDeleted: false },
            select: { id: true },
        });
        if (!invoice) {
            res.status(404).json({ success: false, message: 'Invoice not found' });
            return;
        }
        const page = toPositiveInt(req.query.page, 1);
        const limit = toPositiveInt(req.query.limit, 10);
        const skip = (page - 1) * limit;
        const paymentRows = await prisma_1.prisma.invoicePayment.findMany({
            where: { invoiceId: id },
            select: { id: true },
        });
        const paymentIds = paymentRows.map((p) => p.id);
        const where = {
            OR: [
                { entityType: 'Invoice', entityId: id },
                ...(paymentIds.length > 0
                    ? [{ entityType: 'InvoicePayment', entityId: { in: paymentIds } }]
                    : []),
            ],
        };
        const [total, items] = await Promise.all([
            prisma_1.prisma.auditLog.count({ where }),
            prisma_1.prisma.auditLog.findMany({
                where,
                orderBy: { createdAt: 'desc' },
                skip,
                take: limit,
                select: {
                    id: true,
                    action: true,
                    entityType: true,
                    entityId: true,
                    entityLabel: true,
                    summary: true,
                    userName: true,
                    createdAt: true,
                },
            }),
        ]);
        res.status(200).json({
            success: true,
            message: 'Invoice activity fetched successfully',
            data: {
                items,
                pagination: { total, page, limit, totalPages: Math.ceil(total / limit) },
            },
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        (0, prismaError_1.sendPrismaError)(res, err);
    }
}
async function voidInvoicePayment(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { paymentId } = req.params;
        const reason = typeof req.body?.reason === 'string'
            ? (req.body.reason)
            : null;
        const result = await prisma_1.prisma.$transaction(async (tx) => {
            const payment = await tx.invoicePayment.findFirst({
                where: { id: paymentId, invoice: { userId, isDeleted: false } },
                include: { invoice: true, bank: true, paymentMode: true },
            });
            if (!payment) {
                return { error: 'NOT_FOUND' };
            }
            if (payment.isVoided) {
                return { error: 'ALREADY_VOIDED' };
            }
            const invoice = payment.invoice;
            await (0, voidPaymentEffects_1.reverseInvoicePaymentEffects)(tx, {
                userId,
                payment,
            });
            await tx.invoicePayment.update({
                where: { id: payment.id },
                data: {
                    isVoided: true,
                    voidedById: userId,
                    voidedAt: new Date(),
                    voidReason: reason,
                },
            });
            const derived = await (0, invoiceOutstanding_1.recomputeInvoiceStatus)(tx, invoice.id, userId);
            const { totalPaid } = await (0, invoiceOutstanding_1.getInvoiceSettlement)(tx, invoice.id, userId);
            const total = Number(invoice.TotalAmount);
            const paid = Number(totalPaid);
            const status = derived?.status ?? invoice.status;
            const remaining = derived ? Number(derived.outstanding) : total - paid;
            return {
                summary: { total, paid, remaining, status },
            };
        });
        if ('error' in result) {
            if (result.error === 'NOT_FOUND') {
                res.status(404).json({ success: false, message: 'Payment not found' });
                return;
            }
            res.status(400).json({ success: false, message: 'Payment is already voided' });
            return;
        }
        res.status(200).json({
            success: true,
            message: 'Payment voided successfully',
            data: result.summary,
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        (0, prismaError_1.sendPrismaError)(res, err);
    }
}
module.exports = { listInvoicePayments, invoiceActivity, voidInvoicePayment };
module.exports.listInvoicePayments = listInvoicePayments;
module.exports.invoiceActivity = invoiceActivity;
module.exports.voidInvoicePayment = voidInvoicePayment;
//# sourceMappingURL=invoicePaymentController.js.map