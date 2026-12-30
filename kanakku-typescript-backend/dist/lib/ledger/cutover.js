"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.buildOpeningInstructions = buildOpeningInstructions;
exports.computeOpeningSummary = computeOpeningSummary;
exports.previewCutover = previewCutover;
exports.commitCutover = commitCutover;
const money_1 = require("./money");
const postingEngine_1 = require("./postingEngine");
const buildLines_1 = require("./buildLines");
const isPos = (v) => (0, money_1.toDecimal)(v).greaterThan(0);
function buildOpeningInstructions(s) {
    const lines = [];
    if (isPos(s.bank))
        lines.push({ roleKey: 'BANK', side: 'debit', amount: s.bank });
    if (isPos(s.cash))
        lines.push({ roleKey: 'CASH', side: 'debit', amount: s.cash });
    if (isPos(s.ar))
        lines.push({ roleKey: 'AR', side: 'debit', amount: s.ar });
    if (isPos(s.inventory))
        lines.push({ roleKey: 'INVENTORY', side: 'debit', amount: s.inventory });
    if (isPos(s.ap))
        lines.push({ roleKey: 'AP', side: 'credit', amount: s.ap });
    const assets = (0, money_1.toDecimal)(s.bank).plus(s.cash).plus(s.ar).plus(s.inventory);
    const equity = assets.minus((0, money_1.toDecimal)(s.ap));
    if (equity.greaterThan(0)) {
        lines.push({ roleKey: 'OPENING_BALANCE_EQUITY', side: 'credit', amount: equity.toString() });
    }
    else if (equity.lessThan(0)) {
        lines.push({ roleKey: 'OPENING_BALANCE_EQUITY', side: 'debit', amount: equity.abs().toString() });
    }
    return lines;
}
const dec = (v) => (0, money_1.toDecimal)((v ?? 0));
function priorDay(d) { return new Date(d.getTime() - 24 * 60 * 60 * 1000); }
async function loadSettings(tx, userId) {
    const s = await tx.companySettings.findFirst({ where: { userId } });
    if (!s || !s.goLiveDate)
        throw new buildLines_1.LedgerError('ledger not configured (run country setup first)');
    return s;
}
async function computeOpeningSummary(tx, userId, asOf) {
    const banks = await tx.bankDetail.findMany({
        where: { userId, isDeleted: false },
        select: { id: true, openingBalance: true, currentBalance: true },
    });
    let bank = money_1.ZERO;
    for (const b of banks) {
        const last = await tx.bankTransaction.findFirst({
            where: { bankAccountId: b.id, isDeleted: false, transactionDate: { lte: asOf } },
            orderBy: [{ transactionDate: 'desc' }, { createdAt: 'desc' }],
            select: { balanceAfter: true },
        });
        bank = bank.plus(last ? dec(last.balanceAfter) : dec(b.openingBalance));
    }
    const petty = await tx.pettyCash.findFirst({
        where: { userId },
        select: { id: true, openingBalance: true, currentBalance: true },
    });
    let cash = money_1.ZERO;
    if (petty) {
        const last = await tx.pettyCashTransaction.findFirst({
            where: { pettyCashId: petty.id, isDeleted: false, transactionDate: { lte: asOf } },
            orderBy: [{ transactionDate: 'desc' }, { createdAt: 'desc' }],
            select: { balanceAfter: true },
        });
        cash = last ? dec(last.balanceAfter) : dec(petty.openingBalance);
    }
    const invoices = await tx.invoice.findMany({
        where: { userId, isDeleted: false, invoiceType: 'INVOICE', invoiceDate: { lte: asOf } },
        select: { TotalAmount: true, payments: { where: { isVoided: false, received_on: { lte: asOf } }, select: { amount: true } } },
    });
    let grossAr = money_1.ZERO;
    let overpayCredits = money_1.ZERO;
    for (const i of invoices) {
        const paid = i.payments.reduce((p, x) => p.plus(dec(x.amount)), money_1.ZERO);
        const bal = dec(i.TotalAmount).minus(paid);
        if (bal.greaterThan(0))
            grossAr = grossAr.plus(bal);
        else if (bal.lessThan(0))
            overpayCredits = overpayCredits.plus(bal.abs());
    }
    const creditNotes = await tx.creditNote.findMany({
        where: { userId, isDeleted: false, status: 'PENDING', creditNoteDate: { lte: asOf } },
        select: { totalAmount: true },
    });
    const openCredits = creditNotes.reduce((a, c) => a.plus(dec(c.totalAmount)), money_1.ZERO);
    let ar = grossAr.minus(overpayCredits).minus(openCredits);
    if (ar.lessThan(0))
        ar = money_1.ZERO;
    const purchases = await tx.purchase.findMany({
        where: { userId, isDeleted: false, purchaseDate: { lte: asOf } },
        select: {
            totalAmount: true,
            supplierPayments: { where: { isVoided: false, isDeleted: false, paymentDate: { lte: asOf } }, select: { amount: true } },
        },
    });
    const ap = purchases.reduce((a, p) => {
        const paid = p.supplierPayments.reduce((s, x) => s.plus(dec(x.amount)), money_1.ZERO);
        const bal = dec(p.totalAmount).minus(paid);
        return bal.greaterThan(0) ? a.plus(bal) : a;
    }, money_1.ZERO);
    const inv = await tx.inventory.findMany({
        where: { userId, isDeleted: false },
        select: { quantityOnHand: true, avgCost: true },
    });
    const inventory = inv.reduce((a, r) => a.plus(dec(r.quantityOnHand).times(dec(r.avgCost))), money_1.ZERO);
    return {
        bank: bank.toString(),
        cash: cash.toString(),
        ar: ar.toString(),
        inventory: inventory.toString(),
        ap: ap.toString(),
    };
}
async function previewCutover(tx, userId) {
    const s = await loadSettings(tx, userId);
    const asOf = priorDay(s.goLiveDate);
    const summary = await computeOpeningSummary(tx, userId, asOf);
    const lines = buildOpeningInstructions(summary);
    return { summary, lines, balanced: true, asOf: asOf.toISOString() };
}
async function commitCutover(tx, userId) {
    const s = await loadSettings(tx, userId);
    const existing = await tx.journalEntry.findFirst({
        where: { userId, sourceType: 'Cutover', event: 'opening', isDeleted: false },
    });
    if (existing) {
        await tx.companySettings.update({ where: { id: s.id }, data: { ledgerInitialized: true } });
        return existing;
    }
    const asOf = priorDay(s.goLiveDate);
    const summary = await computeOpeningSummary(tx, userId, asOf);
    const instructions = buildOpeningInstructions(summary);
    let entry = null;
    if (instructions.length > 0) {
        entry = await (0, postingEngine_1.post)(tx, {
            userId,
            sourceType: 'Cutover',
            sourceId: userId,
            event: 'opening',
            date: asOf,
            currencyCode: s.functionalCurrency ?? 'BASE',
            description: 'Opening balances (cutover)',
            isOpeningBalance: true,
            instructions,
        });
    }
    await tx.companySettings.update({ where: { id: s.id }, data: { ledgerInitialized: true } });
    return entry;
}
//# sourceMappingURL=cutover.js.map