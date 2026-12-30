"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.listBudgets = listBudgets;
exports.createBudget = createBudget;
exports.updateBudget = updateBudget;
exports.deleteBudget = deleteBudget;
exports.budgetVarianceReport = budgetVarianceReport;
exports.cashFlowForecastReport = cashFlowForecastReport;
const client_1 = require("@prisma/client");
const prisma_1 = require("../lib/prisma");
const tenantScope_1 = require("../lib/tenantScope");
const budgetVariance_1 = require("../lib/reports/budgetVariance");
const cashFlowForecast_1 = require("../lib/reports/cashFlowForecast");
const statements_1 = require("../lib/ledger/statements");
function handleUnauthorized(res, err) {
    if (err instanceof tenantScope_1.UnauthorizedError) {
        res.status(err.status).json({ success: false, message: err.message });
        return true;
    }
    return false;
}
function parseDate(value) {
    if (!value)
        return undefined;
    const d = new Date(String(value));
    return Number.isNaN(d.getTime()) ? undefined : d;
}
async function listBudgets(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const budgets = await prisma_1.prisma.budget.findMany({
            where: { userId },
            include: { account: { select: { id: true, code: true, name: true, accountType: true } } },
            orderBy: [{ periodStart: 'desc' }, { account: { code: 'asc' } }],
        });
        res.json({ success: true, data: budgets });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('listBudgets error:', err);
        res.status(500).json({ success: false, message: 'Failed to list budgets' });
    }
}
async function createBudget(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { accountId, periodStart, periodEnd, amount } = req.body;
        if (!accountId || !periodStart || !periodEnd || amount == null) {
            res.status(400).json({ success: false, message: 'accountId, periodStart, periodEnd, and amount are required' });
            return;
        }
        const budget = await prisma_1.prisma.budget.create({
            data: {
                userId,
                accountId,
                periodStart: new Date(periodStart),
                periodEnd: new Date(periodEnd),
                amount: new client_1.Prisma.Decimal(String(amount)),
            },
            include: { account: { select: { id: true, code: true, name: true, accountType: true } } },
        });
        res.status(201).json({ success: true, data: budget });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('createBudget error:', err);
        res.status(500).json({ success: false, message: 'Failed to create budget' });
    }
}
async function updateBudget(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const id = String(req.params.id);
        const existing = await prisma_1.prisma.budget.findFirst({ where: { id, userId } });
        if (!existing) {
            res.status(404).json({ success: false, message: 'Budget not found' });
            return;
        }
        const { accountId, periodStart, periodEnd, amount } = req.body;
        const budget = await prisma_1.prisma.budget.update({
            where: { id },
            data: {
                ...(accountId != null && { accountId }),
                ...(periodStart != null && { periodStart: new Date(periodStart) }),
                ...(periodEnd != null && { periodEnd: new Date(periodEnd) }),
                ...(amount != null && { amount: new client_1.Prisma.Decimal(String(amount)) }),
            },
            include: { account: { select: { id: true, code: true, name: true, accountType: true } } },
        });
        res.json({ success: true, data: budget });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('updateBudget error:', err);
        res.status(500).json({ success: false, message: 'Failed to update budget' });
    }
}
async function deleteBudget(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const id = String(req.params.id);
        const existing = await prisma_1.prisma.budget.findFirst({ where: { id, userId } });
        if (!existing) {
            res.status(404).json({ success: false, message: 'Budget not found' });
            return;
        }
        await prisma_1.prisma.budget.delete({ where: { id } });
        res.json({ success: true, message: 'Budget deleted' });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('deleteBudget error:', err);
        res.status(500).json({ success: false, message: 'Failed to delete budget' });
    }
}
async function loadActualsByAccount(userId, from, to) {
    const accounts = await prisma_1.prisma.account.findMany({
        where: { userId, isDeleted: false, accountType: { in: ['INCOME', 'EXPENSE'] } },
        include: {
            journalLines: {
                where: {
                    journalEntry: {
                        userId,
                        isDeleted: false,
                        entryDate: { gte: from, lte: to },
                    },
                },
                select: { baseDebit: true, baseCredit: true },
            },
        },
    });
    const map = new Map();
    for (const a of accounts) {
        const sumDebit = a.journalLines.reduce((s, l) => s.plus(l.baseDebit), new client_1.Prisma.Decimal(0));
        const sumCredit = a.journalLines.reduce((s, l) => s.plus(l.baseCredit), new client_1.Prisma.Decimal(0));
        const actual = a.accountType === 'INCOME' ? sumCredit.minus(sumDebit) : sumDebit.minus(sumCredit);
        map.set(a.id, { actual, accountName: a.name, accountType: a.accountType });
    }
    return map;
}
async function budgetVarianceReport(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const fromDate = parseDate(req.query.from);
        const toDateRaw = parseDate(req.query.to);
        const toDate = toDateRaw ?? new Date();
        toDate.setHours(23, 59, 59, 999);
        const fromDateFinal = fromDate ?? new Date(toDate.getFullYear(), 0, 1);
        fromDateFinal.setHours(0, 0, 0, 0);
        const budgets = await prisma_1.prisma.budget.findMany({
            where: {
                userId,
                periodStart: { lte: toDate },
                periodEnd: { gte: fromDateFinal },
            },
            include: {
                account: { select: { id: true, name: true, accountType: true } },
            },
        });
        const budgetByAccount = new Map();
        for (const b of budgets) {
            const existing = budgetByAccount.get(b.accountId);
            if (existing) {
                existing.budget = existing.budget.plus(b.amount);
            }
            else {
                budgetByAccount.set(b.accountId, {
                    budget: new client_1.Prisma.Decimal(b.amount),
                    accountName: b.account.name,
                    accountType: b.account.accountType,
                });
            }
        }
        const actuals = await loadActualsByAccount(userId, fromDateFinal, toDate);
        const allAccountIds = new Set([...budgetByAccount.keys(), ...actuals.keys()]);
        const rows = Array.from(allAccountIds).map((accountId) => {
            const budgetEntry = budgetByAccount.get(accountId);
            const actualEntry = actuals.get(accountId);
            const accountName = budgetEntry?.accountName ?? actualEntry?.accountName ?? '';
            const accountType = budgetEntry?.accountType ?? actualEntry?.accountType ?? '';
            return {
                accountId,
                accountName,
                accountType,
                budget: (budgetEntry?.budget ?? new client_1.Prisma.Decimal(0)).toFixed(4),
                actual: (actualEntry?.actual ?? new client_1.Prisma.Decimal(0)).toFixed(4),
            };
        });
        const result = (0, budgetVariance_1.computeVariance)(rows);
        res.json({
            success: true,
            data: {
                period: { from: fromDateFinal, to: toDate },
                rows: result.rows,
                totals: result.totals,
            },
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('budgetVarianceReport error:', err);
        res.status(500).json({ success: false, message: 'Failed to compute budget variance report' });
    }
}
async function cashFlowForecastReport(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const monthsParam = parseInt(String(req.query.months ?? '6'), 10);
        const months = Number.isFinite(monthsParam) && monthsParam > 0 ? monthsParam : 6;
        const fromMonthIndex = new Date();
        const today = new Date();
        today.setHours(23, 59, 59, 999);
        const accounts = await prisma_1.prisma.account.findMany({
            where: { userId, isDeleted: false },
            include: {
                journalLines: {
                    where: { journalEntry: { userId, isDeleted: false, entryDate: { lte: today } } },
                    select: { baseDebit: true, baseCredit: true },
                },
                roleMappings: { select: { roleKey: true } },
            },
        });
        const balances = accounts.map((a) => {
            const debit = a.journalLines.reduce((s, l) => s.plus(l.baseDebit), new client_1.Prisma.Decimal(0));
            const credit = a.journalLines.reduce((s, l) => s.plus(l.baseCredit), new client_1.Prisma.Decimal(0));
            return {
                id: a.id,
                code: a.code,
                name: a.name,
                accountType: a.accountType,
                parentId: a.parentId ?? null,
                debit: debit.toString(),
                credit: credit.toString(),
                role: a.roleMappings[0]?.roleKey ?? null,
            };
        });
        const openingCash = new client_1.Prisma.Decimal((0, statements_1.sumBankCashWithChildren)(balances)).toFixed(4);
        const openInvoices = await prisma_1.prisma.invoice.findMany({
            where: {
                userId,
                isDeleted: false,
                invoiceType: 'INVOICE',
                status: { in: ['UNPAID', 'PARTIALLY_PAID', 'OVERDUE', 'SENT'] },
            },
            select: {
                id: true,
                invoiceDate: true,
                dueDate: true,
                TotalAmount: true,
                payments: { where: { isVoided: false }, select: { amount: true } },
            },
        });
        const inflows = openInvoices
            .map((inv) => {
            const totalPaid = inv.payments.reduce((acc, p) => acc.add(new client_1.Prisma.Decimal(p.amount.toString())), new client_1.Prisma.Decimal(0));
            const outstanding = new client_1.Prisma.Decimal(inv.TotalAmount.toString()).sub(totalPaid);
            if (outstanding.lte(0))
                return null;
            return {
                date: inv.dueDate ?? inv.invoiceDate,
                amount: outstanding.toString(),
            };
        })
            .filter((x) => x !== null);
        const openPurchases = await prisma_1.prisma.purchase.findMany({
            where: {
                userId,
                isDeleted: false,
                balanceAmount: { gt: 0 },
            },
            select: {
                id: true,
                dueDate: true,
                balanceAmount: true,
            },
        });
        const outflows = openPurchases.map((p) => ({
            date: p.dueDate,
            amount: p.balanceAmount.toString(),
        }));
        const result = (0, cashFlowForecast_1.forecastCashFlow)({
            openingCash,
            inflows,
            outflows,
            months,
            fromMonthIndex,
        });
        res.json({
            success: true,
            data: {
                openingCash,
                months,
                buckets: result.buckets.map((b) => ({
                    monthStart: b.monthStart.toISOString(),
                    inflow: b.inflow,
                    outflow: b.outflow,
                    net: b.net,
                    runningCash: b.runningCash,
                })),
                droppedBeyondHorizon: result.droppedBeyondHorizon,
            },
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('cashFlowForecastReport error:', err);
        res.status(500).json({ success: false, message: 'Failed to compute cash-flow forecast' });
    }
}
//# sourceMappingURL=budgetController.js.map