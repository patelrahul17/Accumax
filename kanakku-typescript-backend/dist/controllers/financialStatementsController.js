"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.profitLoss = profitLoss;
exports.balanceSheet = balanceSheet;
exports.trialBalance = trialBalance;
const client_1 = require("@prisma/client");
const prisma_1 = require("../lib/prisma");
const tenantScope_1 = require("../lib/tenantScope");
const financialQueries_1 = require("../lib/financialQueries");
const statements_1 = require("../lib/ledger/statements");
const cashBasis_1 = require("../lib/ledger/cashBasis");
async function gatherCashMovements(userId, from, to) {
    const invPayments = await prisma_1.prisma.invoicePayment.findMany({
        where: { invoice: { userId, isDeleted: false }, received_on: { gte: from, lte: to }, isVoided: false },
        select: { amount: true, invoice: { select: { taxableAmount: true, vat: true, TotalAmount: true } } },
    });
    const receipts = invPayments.map((p) => ({
        amount: String(p.amount ?? 0),
        doc: {
            net: String(p.invoice.taxableAmount ?? 0),
            tax: String(p.invoice.vat ?? 0),
            total: String(p.invoice.TotalAmount ?? 0),
        },
    }));
    const supPayments = await prisma_1.prisma.supplierPayment.findMany({
        where: { isDeleted: false, isVoided: false, purchase: { userId, isDeleted: false }, paymentDate: { gte: from, lte: to } },
        select: { paidAmount: true, purchase: { select: { taxableAmount: true, totalTax: true, totalAmount: true } } },
    });
    const supOut = supPayments.map((p) => ({
        amount: String(p.paidAmount ?? 0),
        doc: p.purchase
            ? {
                net: String(p.purchase.taxableAmount ?? 0),
                tax: String(p.purchase.totalTax ?? 0),
                total: String(p.purchase.totalAmount ?? 0),
            }
            : { net: String(p.paidAmount ?? 0), tax: '0', total: String(p.paidAmount ?? 0) },
    }));
    const paidExpenses = await prisma_1.prisma.expense.findMany({
        where: { userId, isDeleted: false, paymentStatus: 'PAID', expenseDate: { gte: from, lte: to } },
        select: { amount: true },
    });
    const expOut = paidExpenses.map((e) => ({
        amount: String(e.amount ?? 0),
        doc: { net: String(e.amount ?? 0), tax: '0', total: String(e.amount ?? 0) },
    }));
    return { receipts, cashOut: [...supOut, ...expOut] };
}
function defaultDateRange(req) {
    const from = req.query.from;
    const to = req.query.to;
    const toDate = to ? new Date(to) : new Date();
    const fromDate = from ? new Date(from) : new Date(toDate.getFullYear(), 0, 1);
    toDate.setHours(23, 59, 59, 999);
    fromDate.setHours(0, 0, 0, 0);
    return { fromDate, toDate };
}
async function loadAccountBalances(userId, opts) {
    const accounts = await prisma_1.prisma.account.findMany({
        where: { userId, isDeleted: false },
        include: {
            journalLines: {
                where: { journalEntry: { userId, isDeleted: false, entryDate: opts.from ? { gte: opts.from, lte: opts.to } : { lte: opts.to } } },
                select: { baseDebit: true, baseCredit: true },
            },
            roleMappings: { select: { roleKey: true } },
        },
        orderBy: { code: 'asc' },
    });
    return accounts.map((a) => {
        const debit = a.journalLines.reduce((s, l) => s.plus(l.baseDebit), new client_1.Prisma.Decimal(0));
        const credit = a.journalLines.reduce((s, l) => s.plus(l.baseCredit), new client_1.Prisma.Decimal(0));
        return { id: a.id, code: a.code, name: a.name, accountType: a.accountType, parentId: a.parentId ?? null, debit: debit.toString(), credit: credit.toString(), role: a.roleMappings[0]?.roleKey ?? null };
    });
}
async function ledgerLive(userId) {
    const s = await prisma_1.prisma.companySettings.findFirst({ where: { userId }, select: { ledgerInitialized: true } });
    return !!s?.ledgerInitialized;
}
async function profitLoss(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { fromDate, toDate } = defaultDateRange(req);
        if (req.query.basis === 'cash') {
            const { receipts, cashOut } = await gatherCashMovements(userId, fromDate, toDate);
            const pl = (0, cashBasis_1.cashBasisProfitLoss)(receipts, cashOut);
            res.json({ success: true, data: { period: { from: fromDate, to: toDate }, ...pl } });
            return;
        }
        if (await ledgerLive(userId)) {
            const balances = await loadAccountBalances(userId, { from: fromDate, to: toDate });
            const pl = (0, statements_1.profitLossFrom)(balances);
            res.json({
                success: true,
                data: {
                    period: { from: fromDate, to: toDate },
                    ...pl,
                    manualEntries: { income: 0, expense: 0, incomeByAccount: [], expenseByAccount: [] },
                },
            });
            return;
        }
        const revenue = await (0, financialQueries_1.getRevenueSummary)(userId, fromDate, toDate);
        const salesCreditNotes = await prisma_1.prisma.creditNote.findMany({
            where: {
                userId,
                isDeleted: false,
                status: { not: 'CANCELLED' },
                creditNoteDate: { gte: fromDate, lte: toDate },
            },
            select: { taxableAmount: true, vat: true },
        });
        const creditNoteNet = salesCreditNotes.reduce((s, c) => s + Number(c.taxableAmount ?? 0), 0);
        const creditNoteTax = salesCreditNotes.reduce((s, c) => s + Number(c.vat ?? 0), 0);
        const salesRevenue = revenue.taxableRevenue - creditNoteNet;
        const outputTaxTotal = revenue.outputTax - creditNoteTax;
        const purchases = await prisma_1.prisma.purchase.findMany({
            where: {
                userId,
                isDeleted: false,
                purchaseDate: { gte: fromDate, lte: toDate },
            },
            select: { taxableAmount: true, totalTax: true },
        });
        const cogsTotal = purchases.reduce((s, p) => s + Number(p.taxableAmount ?? 0), 0);
        const inputTaxTotal = purchases.reduce((s, p) => s + Number(p.totalTax ?? 0), 0);
        const expenseSummary = await (0, financialQueries_1.getExpenseSummary)(userId, fromDate, toDate);
        const opexTotal = expenseSummary.total;
        const operatingExpensesBy = expenseSummary.byCategory.map((c) => ({
            categoryId: c.categoryId,
            name: c.name,
            total: c.total,
        }));
        const manualLines = await prisma_1.prisma.journalLine.findMany({
            where: {
                journalEntry: {
                    userId,
                    isDeleted: false,
                    entryDate: { gte: fromDate, lte: toDate },
                },
            },
            include: { account: { select: { id: true, name: true, accountType: true } } },
        });
        let manualIncome = 0;
        let manualExpense = 0;
        const manualIncomeBy = new Map();
        const manualExpenseBy = new Map();
        for (const ln of manualLines) {
            const credit = Number(ln.credit ?? 0);
            const debit = Number(ln.debit ?? 0);
            if (ln.account.accountType === 'INCOME') {
                const net = credit - debit;
                manualIncome += net;
                const cur = manualIncomeBy.get(ln.account.id);
                if (cur)
                    cur.total += net;
                else
                    manualIncomeBy.set(ln.account.id, { name: ln.account.name, total: net });
            }
            else if (ln.account.accountType === 'EXPENSE') {
                const net = debit - credit;
                manualExpense += net;
                const cur = manualExpenseBy.get(ln.account.id);
                if (cur)
                    cur.total += net;
                else
                    manualExpenseBy.set(ln.account.id, { name: ln.account.name, total: net });
            }
        }
        const revenueTotal = salesRevenue;
        const grossProfit = revenueTotal - cogsTotal;
        const operatingIncome = grossProfit - opexTotal;
        const netIncome = operatingIncome + manualIncome - manualExpense;
        res.json({
            success: true,
            data: {
                period: { from: fromDate, to: toDate },
                revenue: {
                    total: revenueTotal,
                    byCategory: [
                        { name: 'Sales Revenue', total: salesRevenue },
                    ],
                },
                costOfGoodsSold: { total: cogsTotal },
                grossProfit,
                operatingExpenses: { total: opexTotal, byCategory: operatingExpensesBy },
                operatingIncome,
                manualEntries: {
                    income: manualIncome,
                    expense: manualExpense,
                    incomeByAccount: Array.from(manualIncomeBy.values()),
                    expenseByAccount: Array.from(manualExpenseBy.values()),
                },
                netIncome,
                taxes: {
                    outputTax: outputTaxTotal,
                    inputTax: inputTaxTotal,
                    netTax: outputTaxTotal - inputTaxTotal,
                },
            },
        });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('profitLoss error:', err);
        res.status(500).json({ success: false, message: 'Failed to compute P&L' });
    }
}
async function balanceSheet(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const asOfStr = req.query.asOf;
        const asOf = asOfStr ? new Date(asOfStr) : new Date();
        asOf.setHours(23, 59, 59, 999);
        if (await ledgerLive(userId)) {
            const balances = await loadAccountBalances(userId, { to: asOf });
            const bs = (0, statements_1.balanceSheetFrom)(balances);
            const banks = await prisma_1.prisma.bankDetail.findMany({ where: { userId, isDeleted: false }, select: { id: true, bankName: true, currentBalance: true } });
            res.json({
                success: true,
                data: {
                    asOf,
                    ...bs,
                    bankBreakdown: banks.map((b) => ({ id: b.id, name: b.bankName, balance: Number(b.currentBalance ?? 0) })),
                },
            });
            return;
        }
        const banks = await prisma_1.prisma.bankDetail.findMany({
            where: { userId, isDeleted: false },
            select: { id: true, bankName: true, currentBalance: true },
        });
        const cashAndBank = banks.reduce((s, b) => s + Number(b.currentBalance ?? 0), 0);
        const unpaidInvoices = await prisma_1.prisma.invoice.findMany({
            where: {
                userId,
                isDeleted: false,
                invoiceType: 'INVOICE',
                invoiceDate: { lte: asOf },
                status: { in: ['UNPAID', 'PARTIALLY_PAID', 'OVERDUE', 'SENT'] },
            },
            select: {
                TotalAmount: true,
                payments: { where: { isVoided: false }, select: { amount: true, received_on: true } },
            },
        });
        const receivables = unpaidInvoices.reduce((s, inv) => {
            const total = Number(inv.TotalAmount ?? 0);
            const paid = inv.payments
                .filter((p) => p.received_on <= asOf)
                .reduce((sp, p) => sp + Number(p.amount ?? 0), 0);
            return s + Math.max(0, total - paid);
        }, 0);
        const inventoryRows = await prisma_1.prisma.inventory.findMany({
            where: { userId, isDeleted: false },
            select: {
                quantity: true,
                product: { select: { purchase_price: true } },
            },
        });
        const inventory = inventoryRows.reduce((s, i) => s + Number(i.quantity ?? 0) * Number(i.product?.purchase_price ?? 0), 0);
        const unpaidPurchases = await prisma_1.prisma.purchase.findMany({
            where: {
                userId,
                isDeleted: false,
                purchaseDate: { lte: asOf },
                status: { in: ['new', 'pending', 'partially_paid'] },
            },
            select: { totalAmount: true, paidAmount: true, balanceAmount: true },
        });
        const payables = unpaidPurchases.reduce((s, p) => s + Number(p.balanceAmount ?? 0), 0);
        const allInvoices = await prisma_1.prisma.invoice.findMany({
            where: { userId, isDeleted: false, invoiceDate: { lte: asOf } },
            select: { vat: true },
        });
        const allPurchases = await prisma_1.prisma.purchase.findMany({
            where: { userId, isDeleted: false, purchaseDate: { lte: asOf } },
            select: { totalTax: true },
        });
        const outputTax = allInvoices.reduce((s, i) => s + Number(i.vat ?? 0), 0);
        const inputTax = allPurchases.reduce((s, p) => s + Number(p.totalTax ?? 0), 0);
        const taxLiability = Math.max(0, outputTax - inputTax);
        const totalAssets = cashAndBank + receivables + inventory;
        const totalLiabilities = payables + taxLiability;
        const equity = totalAssets - totalLiabilities;
        res.json({
            success: true,
            data: {
                asOf,
                assets: {
                    current: {
                        cashAndBank,
                        receivables,
                        inventory,
                    },
                    fixed: { total: 0 },
                    total: totalAssets,
                },
                liabilities: {
                    current: { payables, taxLiability },
                    longTerm: { total: 0 },
                    total: totalLiabilities,
                },
                equity: {
                    ownerEquity: 0,
                    retainedEarnings: equity,
                    total: equity,
                },
                totalLiabilitiesAndEquity: totalLiabilities + equity,
                bankBreakdown: banks.map((b) => ({
                    id: b.id,
                    name: b.bankName,
                    balance: Number(b.currentBalance ?? 0),
                })),
            },
        });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('balanceSheet error:', err);
        res.status(500).json({ success: false, message: 'Failed to compute balance sheet' });
    }
}
async function trialBalance(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const asOfStr = req.query.asOf;
        const asOf = asOfStr ? new Date(asOfStr) : new Date();
        asOf.setHours(23, 59, 59, 999);
        const balances = await loadAccountBalances(userId, { to: asOf });
        const tb = (0, statements_1.trialBalanceFrom)(balances);
        res.json({
            success: true,
            data: {
                asOf,
                accounts: tb.accounts,
                totals: tb.totals,
                balanced: tb.balanced,
            },
        });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('trialBalance error:', err);
        res.status(500).json({ success: false, message: 'Failed to compute trial balance' });
    }
}
const handlers = { profitLoss, balanceSheet, trialBalance };
module.exports = handlers;
module.exports.default = handlers;
//# sourceMappingURL=financialStatementsController.js.map