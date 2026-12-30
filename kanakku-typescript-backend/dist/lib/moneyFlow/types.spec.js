"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const types_1 = require("./types");
(0, vitest_1.describe)('transaction type registry', () => {
    (0, vitest_1.it)('has all four flows represented', () => {
        const flows = new Set(types_1.TRANSACTION_TYPES.map(t => t.flow));
        (0, vitest_1.expect)(flows).toEqual(new Set(['MONEY_IN', 'MONEY_OUT', 'MONEY_IN_USER', 'MONEY_OUT_USER']));
    });
    (0, vitest_1.it)('Payment is a generic expense with category+tax', () => {
        const t = (0, types_1.getTransactionType)('payment');
        (0, vitest_1.expect)(t?.postingBehaviour).toBe('generic_category');
        (0, vitest_1.expect)(t?.fields).toContain('category');
        (0, vitest_1.expect)(t?.fields).toContain('tax');
    });
    (0, vitest_1.it)('user-flow types have no tax field and taxApplicable=false', () => {
        const div = (0, types_1.getTransactionType)('dividend');
        (0, vitest_1.expect)(div?.flow).toBe('MONEY_OUT_USER');
        (0, vitest_1.expect)(div?.taxApplicable).toBe(false);
        (0, vitest_1.expect)(div?.fields).toContain('person');
        (0, vitest_1.expect)(div?.fields).not.toContain('tax');
    });
    (0, vitest_1.it)('invoice receipt links an invoice', () => {
        (0, vitest_1.expect)((0, types_1.getTransactionType)('invoice_receipt')?.postingBehaviour).toBe('invoice_link');
    });
});
//# sourceMappingURL=types.spec.js.map