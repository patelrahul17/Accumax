"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.reverseInvoicePaymentEffects = reverseInvoicePaymentEffects;
exports.reverseSupplierPaymentEffects = reverseSupplierPaymentEffects;
const client_1 = require("@prisma/client");
const ledgerPosting_1 = require("./ledgerPosting");
const money_1 = require("./money");
function toDecimal(value, fallback = 0) {
    return new client_1.Prisma.Decimal(typeof value === 'number' || typeof value === 'string' ? value : fallback);
}
function baseFor(amount, exchangeRate) {
    return (0, money_1.toBaseAmount)(typeof amount === 'number' || typeof amount === 'string' || amount instanceof client_1.Prisma.Decimal
        ? amount
        : 0, typeof exchangeRate === 'number' || typeof exchangeRate === 'string' || exchangeRate instanceof client_1.Prisma.Decimal
        ? exchangeRate
        : null);
}
async function reverseInvoicePaymentEffects(tx, params) {
    const { userId, payment } = params;
    const amount = baseFor(payment.amount, payment.exchangeRate);
    await (0, ledgerPosting_1.reverseDocument)(tx, {
        userId,
        sourceType: 'InvoicePayment',
        sourceId: payment.id,
        event: 'payment',
    });
    if (payment.bank && payment.movedBankBalance === true) {
        const isCashMode = payment.paymentMode?.slug?.toLowerCase() === 'cash';
        const reversalType = isCashMode ? 'WITHDRAWAL' : 'TRANSFER_OUT';
        const balanceBefore = Number(payment.bank.currentBalance ?? 0);
        const newBalance = balanceBefore - amount;
        await tx.bankDetail.update({
            where: { id: payment.bank.id },
            data: { currentBalance: toDecimal(newBalance), asOnDate: new Date() },
        });
        await tx.bankTransaction.create({
            data: {
                bankAccountId: payment.bank.id,
                transactionDate: new Date(),
                type: reversalType,
                amount: toDecimal(amount),
                balanceBefore: toDecimal(balanceBefore),
                balanceAfter: toDecimal(newBalance),
                paymentModeId: payment.paymentModeId,
                remarks: params.remarks ?? `Void of invoice payment ${payment.id}`,
                relatedType: 'INVOICE_PAYMENT',
                relatedId: payment.id,
                explainStatus: 'EXPLAINED',
            },
        });
    }
}
async function reverseSupplierPaymentEffects(tx, params) {
    const { userId, payment } = params;
    const amount = baseFor(payment.paidAmount, payment.exchangeRate);
    await (0, ledgerPosting_1.reverseDocument)(tx, {
        userId,
        sourceType: 'SupplierPayment',
        sourceId: payment.id,
        event: 'payment',
    });
    if (payment.sourceType === 'BANK' &&
        payment.bank &&
        payment.movedBankBalance === true) {
        const balanceBefore = Number(payment.bank.currentBalance ?? 0);
        const newBalance = balanceBefore + amount;
        await tx.bankDetail.update({
            where: { id: payment.bank.id },
            data: { currentBalance: toDecimal(newBalance), asOnDate: new Date() },
        });
        await tx.bankTransaction.create({
            data: {
                bankAccountId: payment.bank.id,
                transactionDate: new Date(),
                type: 'TRANSFER_IN',
                amount: toDecimal(amount),
                balanceBefore: toDecimal(balanceBefore),
                balanceAfter: toDecimal(newBalance),
                paymentModeId: payment.paymentModeId,
                remarks: params.remarks ?? `Void of supplier payment ${payment.id}`,
                relatedType: 'SUPPLIER_PAYMENT',
                relatedId: payment.id,
                explainStatus: 'EXPLAINED',
            },
        });
    }
    else if (payment.sourceType === 'PETTY_CASH' &&
        payment.movedBankBalance === true) {
        const pettyCash = (await tx.pettyCash.findFirst({
            where: { userId, isDeleted: false },
        }));
        if (pettyCash) {
            const balanceBefore = Number(pettyCash.currentBalance ?? 0);
            const balanceAfter = Number((balanceBefore + amount).toFixed(2));
            await tx.pettyCash.update({
                where: { id: pettyCash.id },
                data: { currentBalance: toDecimal(balanceAfter) },
            });
            await tx.pettyCashTransaction.create({
                data: {
                    pettyCashId: pettyCash.id,
                    transactionDate: new Date(),
                    transactionType: 'RETURN',
                    amount: toDecimal(amount),
                    balanceBefore: toDecimal(balanceBefore),
                    balanceAfter: toDecimal(balanceAfter),
                    remarks: params.remarks ?? `Void of supplier payment ${payment.id}`,
                    relatedType: 'SUPPLIER_PAYMENT',
                    relatedId: payment.id,
                },
            });
        }
    }
}
//# sourceMappingURL=voidPaymentEffects.js.map