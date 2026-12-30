"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.applyBillPayment = applyBillPayment;
const money_1 = require("./money");
const ledgerPosting_1 = require("./ledgerPosting");
const documentNumbering_1 = require("../documentNumbering");
function generatePaymentId(db, userId, prefix = 'PAY-') {
    return (0, documentNumbering_1.nextDocumentNumber)({
        model: db.supplierPayment,
        field: 'paymentId',
        prefix,
        tenantWhere: { purchase: { userId } },
    });
}
async function applyBillPayment(db, input) {
    const { userId, purchaseId, amount, date, bankAccountId, bankGlAccountId, paymentModeId, paymentModeSlug, currencyCode } = input;
    const purchase = await db.purchase.findFirst({ where: { id: purchaseId, userId, isDeleted: false } });
    if (!purchase)
        throw new Error('BILL_NOT_FOUND');
    if (purchase.status === 'paid' || purchase.status === 'cancelled')
        throw new Error('BILL_ALREADY_PAID');
    const paidAgg = await db.supplierPayment.aggregate({
        where: { purchaseId: purchase.id, isVoided: false, isDeleted: false },
        _sum: { amount: true },
    });
    const alreadyPaid = Number(paidAgg._sum.amount ?? 0);
    const totalAmount = Number(purchase.totalAmount);
    const remaining = totalAmount - alreadyPaid;
    if (Number(amount) > remaining + 0.005) {
        throw new Error(`PAYMENT_EXCEEDS:${remaining}`);
    }
    const supplierId = purchase.supplierId ?? null;
    const paymentIdVal = await generatePaymentId(db, userId);
    const spData = {
        paymentId: paymentIdVal,
        purchaseId: purchase.id,
        supplierId,
        paymentDate: date,
        paymentModeId: paymentModeId ?? null,
        sourceType: 'BANK',
        bankId: bankAccountId,
        amount: (0, money_1.toDecimal)(amount),
        paidAmount: (0, money_1.toDecimal)(amount),
        dueAmount: (0, money_1.toDecimal)(0),
        createdBy: userId,
    };
    if (currencyCode)
        spData['currencyCode'] = currencyCode;
    const supplierPayment = await db.supplierPayment.create({ data: spData });
    const isForeign = !!currencyCode && currencyCode !== 'BASE';
    const documentRate = isForeign && purchase.exchangeRate != null ? (0, money_1.toDecimal)(purchase.exchangeRate) : undefined;
    await (0, ledgerPosting_1.postSupplierPayment)(db, {
        userId,
        purchaseId: purchase.id,
        paymentId: supplierPayment.id,
        date,
        amount,
        paymentModeSlug,
        bankGlAccountId,
        ...(isForeign
            ? { currencyCode, paymentRate: documentRate, documentRate }
            : { currencyCode }),
    });
    const newTotalPaid = alreadyPaid + Number(amount);
    const newBalance = totalAmount - newTotalPaid;
    let newStatus;
    if (newBalance <= 0) {
        newStatus = 'paid';
    }
    else if (newTotalPaid > 0) {
        newStatus = 'partially_paid';
    }
    else {
        newStatus = purchase.status;
    }
    await db.purchase.update({
        where: { id: purchase.id },
        data: {
            paidAmount: (0, money_1.toDecimal)(newTotalPaid),
            balanceAmount: (0, money_1.toDecimal)(newBalance),
            status: newStatus,
        },
    });
    return { supplierPaymentId: supplierPayment.id };
}
//# sourceMappingURL=applyBillPayment.js.map