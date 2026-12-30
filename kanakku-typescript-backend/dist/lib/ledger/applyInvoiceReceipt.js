"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.applyInvoiceReceipt = applyInvoiceReceipt;
const money_1 = require("./money");
const ledgerPosting_1 = require("./ledgerPosting");
const invoiceOutstanding_1 = require("../invoiceOutstanding");
async function applyInvoiceReceipt(db, input) {
    const { userId, invoiceId, amount, date, bankAccountId, bankGlAccountId, paymentModeId, paymentModeSlug, sourceBankTxnId, currencyCode, paymentRate, documentRate } = input;
    const invoice = await db.invoice.findFirst({ where: { id: invoiceId, userId, isDeleted: false } });
    if (!invoice)
        throw new Error('INVOICE_NOT_FOUND');
    if (invoice.status === 'PAID')
        throw new Error('INVOICE_ALREADY_PAID');
    const { totalPaid, creditNoted } = await (0, invoiceOutstanding_1.getInvoiceSettlement)(db, invoiceId, userId);
    const { outstanding } = (0, invoiceOutstanding_1.deriveInvoiceStatus)(invoice.TotalAmount, totalPaid, creditNoted, invoice.status);
    const amountDec = (0, money_1.toDecimal)(amount);
    if (amountDec.gt(outstanding.add(invoiceOutstanding_1.OUTSTANDING_TOLERANCE))) {
        throw new Error(`PAYMENT_EXCEEDS:${outstanding.toNumber()}`);
    }
    const isForeign = !!currencyCode && currencyCode !== 'BASE';
    const docRate = documentRate
        ?? (invoice.exchangeRate != null ? (0, money_1.toDecimal)(invoice.exchangeRate) : undefined);
    const payRate = paymentRate ?? docRate;
    const paymentData = {
        invoiceId,
        amount: (0, money_1.toDecimal)(amount),
        received_on: date,
        received_by: userId,
        notes: '',
        paymentModeId,
        bankId: bankAccountId,
        ...(sourceBankTxnId ? { reference: sourceBankTxnId } : {}),
        ...(currencyCode ? { currencyCode } : {}),
        ...(isForeign && payRate !== undefined ? { exchangeRate: payRate } : {}),
    };
    const payment = await db.invoicePayment.create({ data: paymentData });
    await (0, ledgerPosting_1.postInvoicePayment)(db, {
        userId,
        invoiceId,
        paymentId: payment.id,
        date,
        amount,
        paymentModeSlug,
        bankGlAccountId,
        ...(isForeign ? { currencyCode, paymentRate: payRate, documentRate: docRate } : {}),
    });
    const newTotalPaid = totalPaid.add(amountDec);
    const { status: newStatus } = (0, invoiceOutstanding_1.deriveInvoiceStatus)(invoice.TotalAmount, newTotalPaid, creditNoted, invoice.status);
    await db.invoice.update({ where: { id: invoiceId }, data: { status: newStatus } });
    return { invoicePaymentId: payment.id };
}
//# sourceMappingURL=applyInvoiceReceipt.js.map