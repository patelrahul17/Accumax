"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const cashBasis_1 = require("./cashBasis");
(0, vitest_1.describe)('allocateByTaxRatio', () => {
    (0, vitest_1.it)('splits a payment into net + tax by the document ratio', () => {
        const a = (0, cashBasis_1.allocateByTaxRatio)('59', { net: '100', tax: '18', total: '118' });
        (0, vitest_1.expect)(a.net).toBeCloseTo(50, 4);
        (0, vitest_1.expect)(a.tax).toBeCloseTo(9, 4);
    });
    (0, vitest_1.it)('treats a zero-total document as all-net (no tax)', () => {
        const a = (0, cashBasis_1.allocateByTaxRatio)('40', { net: '0', tax: '0', total: '0' });
        (0, vitest_1.expect)(a.net).toBeCloseTo(40, 4);
        (0, vitest_1.expect)(a.tax).toBeCloseTo(0, 4);
    });
});
(0, vitest_1.describe)('cashBasisProfitLoss', () => {
    (0, vitest_1.it)('recognizes revenue from receipts and expense from cash-out, net of tax', () => {
        const receipts = [
            { amount: '118', doc: { net: '100', tax: '18', total: '118' } },
        ];
        const cashOut = [
            { amount: '59', doc: { net: '100', tax: '18', total: '118' } },
            { amount: '40', doc: { net: '40', tax: '0', total: '40' } },
        ];
        const pl = (0, cashBasis_1.cashBasisProfitLoss)(receipts, cashOut);
        (0, vitest_1.expect)(pl.revenue.total).toBeCloseTo(100, 4);
        (0, vitest_1.expect)(pl.taxes.outputTax).toBeCloseTo(18, 4);
        (0, vitest_1.expect)(pl.expenses.total).toBeCloseTo(90, 4);
        (0, vitest_1.expect)(pl.taxes.inputTax).toBeCloseTo(9, 4);
        (0, vitest_1.expect)(pl.netIncome).toBeCloseTo(10, 4);
    });
    (0, vitest_1.it)('empty inputs yield zeros', () => {
        const pl = (0, cashBasis_1.cashBasisProfitLoss)([], []);
        (0, vitest_1.expect)(pl.revenue.total).toBe(0);
        (0, vitest_1.expect)(pl.expenses.total).toBe(0);
        (0, vitest_1.expect)(pl.netIncome).toBe(0);
    });
});
//# sourceMappingURL=cashBasis.spec.js.map