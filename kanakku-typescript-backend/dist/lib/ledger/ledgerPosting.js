"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.cashRoleFor = cashRoleFor;
exports.gatedPost = gatedPost;
exports.postInvoiceIssued = postInvoiceIssued;
exports.postInvoicePayment = postInvoicePayment;
exports.postPurchaseReceived = postPurchaseReceived;
exports.postSupplierPayment = postSupplierPayment;
exports.postExpense = postExpense;
exports.postCreditNoteIssued = postCreditNoteIssued;
exports.postCreditNoteRefund = postCreditNoteRefund;
exports.postDebitNoteIssued = postDebitNoteIssued;
exports.postSaleCogs = postSaleCogs;
exports.postReturnCogs = postReturnCogs;
exports.postDepreciation = postDepreciation;
exports.postAssetAcquisition = postAssetAcquisition;
exports.postAssetDisposal = postAssetDisposal;
exports.reverseDocument = reverseDocument;
exports.voidDocument = voidDocument;
const postingEngine_1 = require("./postingEngine");
const postingGate_1 = require("./postingGate");
const buildLines_1 = require("./buildLines");
const money_1 = require("./money");
const sub = (total, tax) => (0, money_1.toDecimal)(total).minus((0, money_1.toDecimal)(tax)).toString();
const isPos = (v) => (0, money_1.toDecimal)(v).greaterThan(0);
function assertSplit(label, total, parts) {
    const partsSum = (0, money_1.sumDecimals)(parts.map((p) => (0, money_1.toDecimal)(p)));
    if (!partsSum.equals((0, money_1.toDecimal)(total))) {
        throw new buildLines_1.LedgerError(`${label} split does not reconcile: parts ${partsSum.toFixed(4)} != total ${(0, money_1.toDecimal)(total).toFixed(4)}`);
    }
}
function cashRoleFor(p) {
    if (p.sourceType === 'PETTY_CASH')
        return 'CASH';
    if (p.paymentModeSlug && p.paymentModeSlug.toLowerCase().includes('cash'))
        return 'CASH';
    return 'BANK';
}
function bankCashLeg(role, side, amount, bankGlAccountId, baseAmount) {
    const leg = role === 'BANK' && bankGlAccountId
        ? { accountId: bankGlAccountId, side, amount }
        : { roleKey: role, side, amount };
    if (baseAmount != null)
        leg.baseAmount = baseAmount;
    return leg;
}
async function gatedPost(tx, userId, date, sourceType, sourceId, event, instructions, description, currencyCode = 'BASE', exchangeRate, costCenterId, projectId) {
    const settings = await tx.companySettings.findFirst({ where: { userId } });
    if (!(0, postingGate_1.shouldPost)(settings, date))
        return;
    await (0, postingEngine_1.post)(tx, { userId, sourceType, sourceId, event, date, currencyCode, exchangeRate, instructions, description, costCenterId, projectId });
}
async function postInvoiceIssued(tx, p) {
    const net = sub(p.total, p.tax);
    const lines = [
        { roleKey: 'AR', side: 'debit', amount: p.total },
        { roleKey: 'SALES_REVENUE', side: 'credit', amount: net },
    ];
    if (isPos(p.tax))
        lines.push({ roleKey: 'OUTPUT_TAX', side: 'credit', amount: p.tax, taxRoleKey: 'OUTPUT_TAX' });
    await gatedPost(tx, p.userId, p.date, 'Invoice', p.invoiceId, 'issued', lines, undefined, p.currencyCode ?? 'BASE', p.exchangeRate, p.costCenterId, p.projectId);
}
async function postInvoicePayment(tx, p) {
    const into = cashRoleFor({ paymentModeSlug: p.paymentModeSlug });
    const isForeign = !!p.currencyCode && p.currencyCode !== 'BASE';
    const payRate = isForeign && p.paymentRate != null ? (0, money_1.toDecimal)(p.paymentRate) : null;
    const docRate = isForeign && p.documentRate != null ? (0, money_1.toDecimal)(p.documentRate) : null;
    const hasFxDiff = payRate != null && docRate != null && !payRate.equals(docRate);
    if (isForeign && hasFxDiff && payRate != null && docRate != null) {
        const amount = (0, money_1.toDecimal)(p.amount);
        const bankBase = amount.times(payRate).toFixed(4);
        const arBase = amount.times(docRate).toFixed(4);
        const fxBase = (0, money_1.toDecimal)(bankBase).minus((0, money_1.toDecimal)(arBase)).abs().toFixed(4);
        const fxSide = payRate.greaterThan(docRate) ? 'credit' : 'debit';
        const lines = [
            bankCashLeg(into, 'debit', p.amount, p.bankGlAccountId, bankBase),
            { roleKey: 'AR', side: 'credit', amount: p.amount, baseAmount: arBase },
            { roleKey: 'FX_GAIN_LOSS', side: fxSide, amount: '0', baseAmount: fxBase },
        ];
        await gatedPost(tx, p.userId, p.date, 'InvoicePayment', p.paymentId, 'payment', lines, undefined, p.currencyCode, payRate);
    }
    else {
        await gatedPost(tx, p.userId, p.date, 'InvoicePayment', p.paymentId, 'payment', [
            bankCashLeg(into, 'debit', p.amount, p.bankGlAccountId),
            { roleKey: 'AR', side: 'credit', amount: p.amount },
        ], undefined, p.currencyCode ?? 'BASE', p.paymentRate);
    }
}
async function postPurchaseReceived(tx, p) {
    assertSplit('purchase.received', p.total, [p.inventoryNet, p.expenseNet, p.tax]);
    const lines = [];
    if (isPos(p.inventoryNet))
        lines.push({ roleKey: 'INVENTORY', side: 'debit', amount: p.inventoryNet });
    if (isPos(p.expenseNet))
        lines.push({ roleKey: 'PURCHASES', side: 'debit', amount: p.expenseNet });
    if (isPos(p.tax))
        lines.push({ roleKey: 'INPUT_TAX', side: 'debit', amount: p.tax, taxRoleKey: 'INPUT_TAX' });
    lines.push({ roleKey: 'AP', side: 'credit', amount: p.total });
    await gatedPost(tx, p.userId, p.date, 'Purchase', p.purchaseId, 'received', lines, undefined, p.currencyCode ?? 'BASE', p.exchangeRate, p.costCenterId, p.projectId);
}
async function postSupplierPayment(tx, p) {
    const from = cashRoleFor({ sourceType: p.sourceType, paymentModeSlug: p.paymentModeSlug });
    const isForeign = !!p.currencyCode && p.currencyCode !== 'BASE';
    const payRate = isForeign && p.paymentRate != null ? (0, money_1.toDecimal)(p.paymentRate) : null;
    const docRate = isForeign && p.documentRate != null ? (0, money_1.toDecimal)(p.documentRate) : null;
    const hasFxDiff = payRate != null && docRate != null && !payRate.equals(docRate);
    if (isForeign && hasFxDiff && payRate != null && docRate != null) {
        const amount = (0, money_1.toDecimal)(p.amount);
        const apBase = amount.times(docRate).toFixed(4);
        const cashBase = amount.times(payRate).toFixed(4);
        const fxBase = (0, money_1.toDecimal)(cashBase).minus((0, money_1.toDecimal)(apBase)).abs().toFixed(4);
        const fxSide = payRate.greaterThan(docRate) ? 'debit' : 'credit';
        const lines = [
            { roleKey: 'AP', side: 'debit', amount: p.amount, baseAmount: apBase },
            bankCashLeg(from, 'credit', p.amount, p.bankGlAccountId, cashBase),
            { roleKey: 'FX_GAIN_LOSS', side: fxSide, amount: '0', baseAmount: fxBase },
        ];
        await gatedPost(tx, p.userId, p.date, 'SupplierPayment', p.paymentId, 'payment', lines, undefined, p.currencyCode, payRate);
    }
    else {
        await gatedPost(tx, p.userId, p.date, 'SupplierPayment', p.paymentId, 'payment', [
            { roleKey: 'AP', side: 'debit', amount: p.amount },
            bankCashLeg(from, 'credit', p.amount, p.bankGlAccountId),
        ], undefined, p.currencyCode ?? 'BASE', p.paymentRate);
    }
}
async function postExpense(tx, p) {
    const net = sub(p.total, p.tax);
    const lines = [{ accountId: p.expenseAccountId, side: 'debit', amount: net }];
    if (isPos(p.tax))
        lines.push({ roleKey: 'INPUT_TAX', side: 'debit', amount: p.tax, taxRoleKey: 'INPUT_TAX' });
    if (p.sourceType === 'EMPLOYEE_PAID') {
        if (!p.employeePayableAccountId) {
            throw new buildLines_1.LedgerError('postExpense: employeePayableAccountId is required for EMPLOYEE_PAID expenses');
        }
        lines.push({ accountId: p.employeePayableAccountId, side: 'credit', amount: p.total });
    }
    else {
        const from = cashRoleFor({ sourceType: p.sourceType, paymentModeSlug: p.paymentModeSlug });
        lines.push(bankCashLeg(from, 'credit', p.total, p.bankGlAccountId));
    }
    const effectiveCurrency = p.currencyCode && p.currencyCode !== 'BASE' ? p.currencyCode : 'BASE';
    const effectiveRate = effectiveCurrency !== 'BASE' ? p.exchangeRate : undefined;
    await gatedPost(tx, p.userId, p.date, 'Expense', p.expenseId, 'recorded', lines, undefined, effectiveCurrency, effectiveRate, p.costCenterId, p.projectId);
}
async function postCreditNoteIssued(tx, p) {
    const net = sub(p.total, p.tax);
    const lines = [{ roleKey: 'SALES_RETURNS', side: 'debit', amount: net }];
    if (isPos(p.tax))
        lines.push({ roleKey: 'OUTPUT_TAX', side: 'debit', amount: p.tax, taxRoleKey: 'OUTPUT_TAX' });
    lines.push({ roleKey: 'AR', side: 'credit', amount: p.total });
    await gatedPost(tx, p.userId, p.date, 'CreditNote', p.creditNoteId, 'issued', lines, undefined, p.currencyCode ?? 'BASE', p.exchangeRate);
}
async function postCreditNoteRefund(tx, p) {
    await gatedPost(tx, p.userId, p.date, 'CreditNote', p.creditNoteId, 'refund', [
        { roleKey: 'AR', side: 'debit', amount: p.amount },
        { roleKey: 'BANK', side: 'credit', amount: p.amount },
    ], undefined, p.currencyCode ?? 'BASE', p.exchangeRate);
}
async function postDebitNoteIssued(tx, p) {
    assertSplit('debitNote.issued', p.total, [p.inventoryNet, p.expenseNet, p.tax]);
    const lines = [{ roleKey: 'AP', side: 'debit', amount: p.total }];
    if (isPos(p.tax))
        lines.push({ roleKey: 'INPUT_TAX', side: 'credit', amount: p.tax, taxRoleKey: 'INPUT_TAX' });
    if (isPos(p.inventoryNet))
        lines.push({ roleKey: 'INVENTORY', side: 'credit', amount: p.inventoryNet });
    if (isPos(p.expenseNet))
        lines.push({ roleKey: 'PURCHASES', side: 'credit', amount: p.expenseNet });
    await gatedPost(tx, p.userId, p.date, 'DebitNote', p.debitNoteId, 'issued', lines);
}
async function postSaleCogs(tx, p) {
    if (!isPos(p.cost))
        return;
    await gatedPost(tx, p.userId, p.date, 'Invoice', p.invoiceId, 'cogs', [
        { roleKey: 'COGS', side: 'debit', amount: p.cost },
        { roleKey: 'INVENTORY', side: 'credit', amount: p.cost },
    ]);
}
async function postReturnCogs(tx, p) {
    if (!isPos(p.cost))
        return;
    await gatedPost(tx, p.userId, p.date, 'CreditNote', p.creditNoteId, 'cogs', [
        { roleKey: 'INVENTORY', side: 'debit', amount: p.cost },
        { roleKey: 'COGS', side: 'credit', amount: p.cost },
    ]);
}
async function postDepreciation(tx, p) {
    await gatedPost(tx, p.userId, p.date, 'FixedAsset', p.assetId, `depr.${p.period}`, [
        { roleKey: 'DEPRECIATION_EXPENSE', side: 'debit', amount: p.amount },
        { roleKey: 'ACCUMULATED_DEPRECIATION', side: 'credit', amount: p.amount },
    ]);
}
async function postAssetAcquisition(tx, p) {
    await gatedPost(tx, p.userId, p.date, 'FixedAsset', p.assetId, 'acquisition', [
        { roleKey: 'FIXED_ASSET', side: 'debit', amount: p.cost },
        { roleKey: 'BANK', side: 'credit', amount: p.cost },
    ]);
}
async function postAssetDisposal(tx, p) {
    const gross = (0, money_1.toDecimal)(p.grossProceeds);
    const tax = (0, money_1.toDecimal)(p.tax);
    const cost = (0, money_1.toDecimal)(p.cost);
    const accum = (0, money_1.toDecimal)(p.accumulatedDepreciation);
    const netP = gross.minus(tax);
    const nbv = cost.minus(accum);
    const gl = netP.minus(nbv);
    const lines = [
        bankCashLeg('BANK', 'debit', gross.toString(), p.bankGlAccountId),
    ];
    if (tax.greaterThan(0)) {
        lines.push({ roleKey: 'OUTPUT_TAX', side: 'credit', amount: tax.toString(), taxRoleKey: 'OUTPUT_TAX' });
    }
    lines.push({ roleKey: 'ACCUMULATED_DEPRECIATION', side: 'debit', amount: accum.toString() });
    lines.push({ roleKey: 'FIXED_ASSET', side: 'credit', amount: cost.toString() });
    if (gl.greaterThan(0)) {
        lines.push({ roleKey: 'GAIN_ON_DISPOSAL', side: 'credit', amount: gl.toString() });
    }
    else if (gl.lessThan(0)) {
        lines.push({ roleKey: 'LOSS_ON_DISPOSAL', side: 'debit', amount: gl.abs().toString() });
    }
    await gatedPost(tx, p.userId, p.date, 'FixedAssetDisposal', p.assetId, 'disposal', lines, undefined, p.currencyCode ?? 'BASE');
}
async function reverseDocument(tx, p) {
    const existing = await tx.journalEntry.findFirst({
        where: { userId: p.userId, sourceType: p.sourceType, sourceId: p.sourceId, event: p.event, isDeleted: false },
    });
    if (!existing)
        return;
    await (0, postingEngine_1.reverse)(tx, existing.id);
}
async function voidDocument(tx, p) {
    const existing = (await tx.journalEntry.findFirst({
        where: { userId: p.userId, sourceType: p.sourceType, sourceId: p.sourceId, event: p.event, isDeleted: false },
    }));
    if (!existing)
        return;
    const locked = await tx.accountingPeriod.findFirst({
        where: {
            userId: p.userId, isLocked: true,
            startDate: { lte: existing.entryDate }, endDate: { gte: existing.entryDate },
        },
    });
    if (locked) {
        throw new buildLines_1.PeriodLockedError(`Accounting period is locked for ${existing.entryDate.toISOString().slice(0, 10)}`);
    }
    await tx.journalEntry.update({
        where: { id: existing.id },
        data: { isDeleted: true, event: `${p.event}.voided.${existing.id}` },
    });
}
//# sourceMappingURL=ledgerPosting.js.map