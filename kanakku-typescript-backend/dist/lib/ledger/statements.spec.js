"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const statements_1 = require("./statements");
const book = [
    { id: 'ar', code: '1100', name: 'AR', accountType: 'ASSET', role: 'AR', debit: '118', credit: '0' },
    { id: 'inv', code: '1200', name: 'Inventory', accountType: 'ASSET', role: 'INVENTORY', debit: '60', credit: '60' },
    { id: 'otax', code: '2100', name: 'Output Tax', accountType: 'LIABILITY', role: 'OUTPUT_TAX', debit: '0', credit: '18' },
    { id: 'obe', code: '3050', name: 'OBE', accountType: 'EQUITY', role: 'OPENING_BALANCE_EQUITY', debit: '0', credit: '60' },
    { id: 'sales', code: '4001', name: 'Sales', accountType: 'INCOME', role: 'SALES_REVENUE', debit: '0', credit: '100' },
    { id: 'cogs', code: '5001', name: 'COGS', accountType: 'EXPENSE', role: 'COGS', debit: '60', credit: '0' },
];
(0, vitest_1.describe)('trialBalanceFrom', () => {
    (0, vitest_1.it)('lists accounts and balances; total debits == total credits', () => {
        const tb = (0, statements_1.trialBalanceFrom)(book);
        (0, vitest_1.expect)(tb.totals.debit).toBeCloseTo(tb.totals.credit, 4);
        (0, vitest_1.expect)(tb.balanced).toBe(true);
        (0, vitest_1.expect)(tb.accounts).toHaveLength(6);
    });
});
(0, vitest_1.describe)('profitLossFrom', () => {
    (0, vitest_1.it)('revenue net of returns, COGS, gross profit, net income', () => {
        const pl = (0, statements_1.profitLossFrom)(book);
        (0, vitest_1.expect)(pl.revenue.total).toBeCloseTo(100, 4);
        (0, vitest_1.expect)(pl.costOfGoodsSold.total).toBeCloseTo(60, 4);
        (0, vitest_1.expect)(pl.grossProfit).toBeCloseTo(40, 4);
        (0, vitest_1.expect)(pl.netIncome).toBeCloseTo(40, 4);
    });
    (0, vitest_1.it)('taxes come from OUTPUT_TAX/INPUT_TAX role accounts', () => {
        const pl = (0, statements_1.profitLossFrom)(book);
        (0, vitest_1.expect)(pl.taxes.outputTax).toBeCloseTo(18, 4);
        (0, vitest_1.expect)(pl.taxes.inputTax).toBeCloseTo(0, 4);
    });
});
(0, vitest_1.describe)('balanceSheetFrom', () => {
    (0, vitest_1.it)('assets == liabilities + equity (equity includes net income)', () => {
        const bs = (0, statements_1.balanceSheetFrom)(book);
        (0, vitest_1.expect)(bs.assets.total).toBeCloseTo(118, 4);
        (0, vitest_1.expect)(bs.liabilities.total).toBeCloseTo(18, 4);
        (0, vitest_1.expect)(bs.equity.total).toBeCloseTo(100, 4);
        (0, vitest_1.expect)(bs.totalLiabilitiesAndEquity).toBeCloseTo(bs.assets.total, 4);
    });
    (0, vitest_1.it)('fills named buckets from roles', () => {
        const bs = (0, statements_1.balanceSheetFrom)(book);
        (0, vitest_1.expect)(bs.assets.current.receivables).toBeCloseTo(118, 4);
        (0, vitest_1.expect)(bs.assets.current.inventory).toBeCloseTo(0, 4);
        (0, vitest_1.expect)(bs.liabilities.current.taxLiability).toBeCloseTo(18, 4);
    });
    (0, vitest_1.it)('liability buckets sum to liabilities.total even with recoverable input tax', () => {
        const withInputTax = [
            ...book,
            { id: 'ap', code: '2000', name: 'AP', accountType: 'LIABILITY', role: 'AP', debit: '0', credit: '40' },
            { id: 'itax', code: '1300', name: 'Input Tax', accountType: 'ASSET', role: 'INPUT_TAX', debit: '5', credit: '0' },
            { id: 'purch', code: '5100', name: 'Purchases', accountType: 'EXPENSE', role: 'PURCHASES', debit: '35', credit: '0' },
        ];
        const bs = (0, statements_1.balanceSheetFrom)(withInputTax);
        const { payables, taxLiability, other } = bs.liabilities.current;
        (0, vitest_1.expect)(taxLiability).toBeCloseTo(13, 4);
        (0, vitest_1.expect)(payables + taxLiability + other).toBeCloseTo(bs.liabilities.total, 4);
        (0, vitest_1.expect)(bs.totalLiabilitiesAndEquity).toBeCloseTo(bs.assets.total, 4);
    });
    (0, vitest_1.it)('fixed.total reflects FIXED_ASSET balances and rolls into assets.total', () => {
        const withFixed = [
            ...book,
            { id: 'fa', code: '1500', name: 'Equipment', accountType: 'ASSET', role: 'FIXED_ASSET', debit: '500', credit: '0' },
            { id: 'obe2', code: '3051', name: 'OBE2', accountType: 'EQUITY', role: 'OPENING_BALANCE_EQUITY', debit: '0', credit: '500' },
        ];
        const bs = (0, statements_1.balanceSheetFrom)(withFixed);
        (0, vitest_1.expect)(bs.assets.fixed.total).toBeCloseTo(500, 4);
        (0, vitest_1.expect)(bs.assets.total).toBeCloseTo(618, 4);
        (0, vitest_1.expect)(bs.totalLiabilitiesAndEquity).toBeCloseTo(bs.assets.total, 4);
    });
});
//# sourceMappingURL=statements.spec.js.map