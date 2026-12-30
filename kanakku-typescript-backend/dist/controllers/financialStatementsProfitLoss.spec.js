"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
vitest_1.vi.mock('../lib/prisma', () => ({
    prisma: {
        companySettings: { findFirst: vitest_1.vi.fn().mockResolvedValue({ ledgerInitialized: false }) },
        creditNote: { findMany: vitest_1.vi.fn().mockResolvedValue([]) },
        purchase: { findMany: vitest_1.vi.fn().mockResolvedValue([]) },
        journalLine: {
            findMany: vitest_1.vi.fn().mockResolvedValue([
                { credit: '300', debit: '0', account: { id: 'inc1', name: 'Interest Income', accountType: 'INCOME' } },
                { credit: '0', debit: '150', account: { id: 'exp1', name: 'Bank Charges', accountType: 'EXPENSE' } },
            ]),
        },
    },
}));
vitest_1.vi.mock('../lib/financialQueries', () => ({
    getRevenueSummary: vitest_1.vi.fn().mockResolvedValue({ taxableRevenue: 1000, outputTax: 0 }),
    getExpenseSummary: vitest_1.vi.fn().mockResolvedValue({ total: 200, byCategory: [{ categoryId: 'c1', name: 'Rent', total: 200 }] }),
}));
const financialStatementsController_1 = require("./financialStatementsController");
function fakeRes() {
    return {
        statusCode: 0,
        body: undefined,
        status(code) { this.statusCode = code; return this; },
        json(payload) { this.body = payload; return this; },
    };
}
const req = { query: {}, user: 'u1' };
(0, vitest_1.describe)('profitLoss (legacy) — finding 4: symmetric other income/expense below the line', () => {
    (0, vitest_1.it)('gross profit & operating income are operating-only; total==Σ(byCategory); netIncome reconciles', async () => {
        const res = fakeRes();
        await (0, financialStatementsController_1.profitLoss)(req, res);
        const d = res.body.data;
        (0, vitest_1.expect)(d.revenue.total).toBe(1000);
        const catSum = d.revenue.byCategory.reduce((s, c) => s + c.total, 0);
        (0, vitest_1.expect)(catSum).toBe(d.revenue.total);
        (0, vitest_1.expect)(d.grossProfit).toBe(1000);
        (0, vitest_1.expect)(d.operatingIncome).toBe(800);
        (0, vitest_1.expect)(d.manualEntries.income).toBe(300);
        (0, vitest_1.expect)(d.manualEntries.expense).toBe(150);
        (0, vitest_1.expect)(d.netIncome).toBe(950);
    });
});
//# sourceMappingURL=financialStatementsProfitLoss.spec.js.map