"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.listSupplierPaymentsForPurchase = listSupplierPaymentsForPurchase;
exports.purchaseActivity = purchaseActivity;
exports.voidSupplierPayment = voidSupplierPayment;
const prisma_1 = require("../../../lib/prisma");
const tenantScope_1 = require("../../../lib/tenantScope");
const prismaError_1 = require("../../../middleware/prismaError");
const voidPaymentEffects_1 = require("../../../lib/ledger/voidPaymentEffects");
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
async function listSupplierPaymentsForPurchase(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const purchase = await prisma_1.prisma.purchase.findFirst({
            where: { id, userId, isDeleted: false },
            select: { id: true, totalAmount: true, status: true },
        });
        if (!purchase) {
            res.status(404).json({ success: false, message: 'Purchase not found' });
            return;
        }
        const payments = await prisma_1.prisma.supplierPayment.findMany({
            where: { purchaseId: id },
            orderBy: { paymentDate: 'desc' },
            select: {
                id: true,
                paidAmount: true,
                paymentDate: true,
                referenceNumber: true,
                notes: true,
                isVoided: true,
                voidedAt: true,
                voidReason: true,
                currencyCode: true,
                paymentMode: { select: { name: true } },
                bank: { select: { bankName: true } },
                createdByUser: { select: { firstName: true, lastName: true } },
                voidedBy: { select: { firstName: true, lastName: true } },
            },
        });
        const paid = payments
            .filter((p) => !p.isVoided)
            .reduce((sum, p) => sum + Number(p.paidAmount), 0);
        const total = Number(purchase.totalAmount);
        res.status(200).json({
            success: true,
            message: 'Purchase payments fetched successfully',
            data: {
                payments,
                summary: {
                    total,
                    paid,
                    remaining: total - paid,
                    status: purchase.status,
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
async function purchaseActivity(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const purchase = await prisma_1.prisma.purchase.findFirst({
            where: { id, userId, isDeleted: false },
            select: { id: true },
        });
        if (!purchase) {
            res.status(404).json({ success: false, message: 'Purchase not found' });
            return;
        }
        const page = toPositiveInt(req.query.page, 1);
        const limit = toPositiveInt(req.query.limit, 10);
        const skip = (page - 1) * limit;
        const paymentRows = await prisma_1.prisma.supplierPayment.findMany({
            where: { purchaseId: id },
            select: { id: true },
        });
        const paymentIds = paymentRows.map((p) => p.id);
        const where = {
            OR: [
                { entityType: 'Purchase', entityId: id },
                ...(paymentIds.length > 0
                    ? [{ entityType: 'SupplierPayment', entityId: { in: paymentIds } }]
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
            message: 'Purchase activity fetched successfully',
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
async function voidSupplierPayment(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { paymentId } = req.params;
        const reason = typeof req.body?.reason === 'string'
            ? (req.body.reason)
            : null;
        const result = await prisma_1.prisma.$transaction(async (tx) => {
            const payment = await tx.supplierPayment.findFirst({
                where: { id: paymentId, purchase: { userId, isDeleted: false } },
                include: { purchase: true, bank: true, paymentMode: true },
            });
            if (!payment) {
                return { error: 'NOT_FOUND' };
            }
            if (payment.isVoided) {
                return { error: 'ALREADY_VOIDED' };
            }
            const purchase = payment.purchase;
            await (0, voidPaymentEffects_1.reverseSupplierPaymentEffects)(tx, {
                userId,
                payment,
            });
            await tx.supplierPayment.update({
                where: { id: payment.id },
                data: {
                    isVoided: true,
                    voidedById: userId,
                    voidedAt: new Date(),
                    voidReason: reason,
                },
            });
            const paidAgg = await tx.supplierPayment.aggregate({
                where: { purchaseId: purchase.id, isVoided: false },
                _sum: { paidAmount: true },
            });
            const paid = Number(paidAgg._sum.paidAmount ?? 0);
            const total = Number(purchase.totalAmount);
            let status = 'pending';
            if (paid >= total)
                status = 'paid';
            else if (paid > 0)
                status = 'partially_paid';
            await tx.purchase.update({
                where: { id: purchase.id },
                data: { status },
            });
            return {
                summary: { total, paid, remaining: total - paid, status },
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
module.exports = {
    listSupplierPaymentsForPurchase,
    purchaseActivity,
    voidSupplierPayment,
};
module.exports.listSupplierPaymentsForPurchase = listSupplierPaymentsForPurchase;
module.exports.purchaseActivity = purchaseActivity;
module.exports.voidSupplierPayment = voidSupplierPayment;
//# sourceMappingURL=supplierPaymentReadController.js.map