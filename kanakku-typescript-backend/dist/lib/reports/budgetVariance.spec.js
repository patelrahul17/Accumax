"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const client_1 = require("@prisma/client");
const budgetVariance_1 = require("./budgetVariance");
(0, vitest_1.describe)('computeVariance', () => {
    (0, vitest_1.it)('INCOME over-budget: variance positive, favorable', () => {
        const rows = [
            { accountId: 'a1', accountName: 'Sales', accountType: 'INCOME', budget: '1000', actual: '1200' },
        ];
        const result = (0, budgetVariance_1.computeVariance)(rows);
        (0, vitest_1.expect)(result.rows).toHaveLength(1);
        const r = result.rows[0];
        (0, vitest_1.expect)(r.variance).toBe('200.0000');
        (0, vitest_1.expect)(r.variancePct).toBe('20.0000');
        (0, vitest_1.expect)(r.favorable).toBe(true);
    });
    (0, vitest_1.it)('INCOME under-budget: variance negative, unfavorable', () => {
        const rows = [
            { accountId: 'a2', accountName: 'Sales', accountType: 'INCOME', budget: '1000', actual: '800' },
        ];
        const result = (0, budgetVariance_1.computeVariance)(rows);
        const r = result.rows[0];
        (0, vitest_1.expect)(r.variance).toBe('-200.0000');
        (0, vitest_1.expect)(r.variancePct).toBe('-20.0000');
        (0, vitest_1.expect)(r.favorable).toBe(false);
    });
    (0, vitest_1.it)('INCOME exactly on budget: variance zero, favorable (neutral counts as favorable)', () => {
        const rows = [
            { accountId: 'a3', accountName: 'Sales', accountType: 'INCOME', budget: '1000', actual: '1000' },
        ];
        const result = (0, budgetVariance_1.computeVariance)(rows);
        const r = result.rows[0];
        (0, vitest_1.expect)(r.variance).toBe('0.0000');
        (0, vitest_1.expect)(r.variancePct).toBe('0.0000');
        (0, vitest_1.expect)(r.favorable).toBe(true);
    });
    (0, vitest_1.it)('EXPENSE under-budget: variance negative, favorable', () => {
        const rows = [
            { accountId: 'b1', accountName: 'Rent', accountType: 'EXPENSE', budget: '2000', actual: '1800' },
        ];
        const result = (0, budgetVariance_1.computeVariance)(rows);
        const r = result.rows[0];
        (0, vitest_1.expect)(r.variance).toBe('-200.0000');
        (0, vitest_1.expect)(r.variancePct).toBe('-10.0000');
        (0, vitest_1.expect)(r.favorable).toBe(true);
    });
    (0, vitest_1.it)('EXPENSE over-budget: variance positive, unfavorable', () => {
        const rows = [
            { accountId: 'b2', accountName: 'Rent', accountType: 'EXPENSE', budget: '2000', actual: '2400' },
        ];
        const result = (0, budgetVariance_1.computeVariance)(rows);
        const r = result.rows[0];
        (0, vitest_1.expect)(r.variance).toBe('400.0000');
        (0, vitest_1.expect)(r.variancePct).toBe('20.0000');
        (0, vitest_1.expect)(r.favorable).toBe(false);
    });
    (0, vitest_1.it)('EXPENSE exactly on budget: variance zero, favorable', () => {
        const rows = [
            { accountId: 'b3', accountName: 'Rent', accountType: 'EXPENSE', budget: '2000', actual: '2000' },
        ];
        const result = (0, budgetVariance_1.computeVariance)(rows);
        const r = result.rows[0];
        (0, vitest_1.expect)(r.variance).toBe('0.0000');
        (0, vitest_1.expect)(r.variancePct).toBe('0.0000');
        (0, vitest_1.expect)(r.favorable).toBe(true);
    });
    (0, vitest_1.it)('zero budget returns null variancePct', () => {
        const rows = [
            { accountId: 'c1', accountName: 'Other', accountType: 'INCOME', budget: '0', actual: '500' },
        ];
        const result = (0, budgetVariance_1.computeVariance)(rows);
        const r = result.rows[0];
        (0, vitest_1.expect)(r.variancePct).toBeNull();
        (0, vitest_1.expect)(r.variance).toBe('500.0000');
    });
    (0, vitest_1.it)('computes correct totals across multiple rows', () => {
        const rows = [
            { accountId: 'a1', accountName: 'Sales', accountType: 'INCOME', budget: '1000', actual: '1200' },
            { accountId: 'b1', accountName: 'Rent', accountType: 'EXPENSE', budget: '500', actual: '400' },
        ];
        const result = (0, budgetVariance_1.computeVariance)(rows);
        (0, vitest_1.expect)(result.totals.totalBudget).toBe('1500.0000');
        (0, vitest_1.expect)(result.totals.totalActual).toBe('1600.0000');
        (0, vitest_1.expect)(result.totals.totalVariance).toBe('100.0000');
    });
    (0, vitest_1.it)('empty input returns empty rows and zero totals', () => {
        const result = (0, budgetVariance_1.computeVariance)([]);
        (0, vitest_1.expect)(result.rows).toHaveLength(0);
        (0, vitest_1.expect)(result.totals.totalBudget).toBe('0.0000');
        (0, vitest_1.expect)(result.totals.totalActual).toBe('0.0000');
        (0, vitest_1.expect)(result.totals.totalVariance).toBe('0.0000');
    });
    (0, vitest_1.it)('uses Prisma.Decimal for precise arithmetic', () => {
        const rows = [
            { accountId: 'a1', accountName: 'Sales', accountType: 'INCOME', budget: '333.3333', actual: '333.3334' },
        ];
        const result = (0, budgetVariance_1.computeVariance)(rows);
        const r = result.rows[0];
        (0, vitest_1.expect)(new client_1.Prisma.Decimal(r.variance).equals(new client_1.Prisma.Decimal('0.0001'))).toBe(true);
    });
});
//# sourceMappingURL=budgetVariance.spec.js.map