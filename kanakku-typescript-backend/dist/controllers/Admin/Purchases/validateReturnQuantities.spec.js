"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const debitNoteController_1 = require("./debitNoteController");
const purchased = (entries) => new Map(entries);
(0, vitest_1.describe)('validateReturnQuantities (DN qty cap)', () => {
    (0, vitest_1.it)('accepts a return equal to the purchased quantity', () => {
        const r = (0, debitNoteController_1.validateReturnQuantities)([{ productId: 'p1', name: 'Widget', quantity: 5 }], purchased([['p1', 5]]));
        (0, vitest_1.expect)(r.ok).toBe(true);
    });
    (0, vitest_1.it)('accepts a partial return', () => {
        const r = (0, debitNoteController_1.validateReturnQuantities)([{ productId: 'p1', name: 'Widget', quantity: 2 }], purchased([['p1', 5]]));
        (0, vitest_1.expect)(r.ok).toBe(true);
    });
    (0, vitest_1.it)('rejects a return exceeding the purchased quantity', () => {
        const r = (0, debitNoteController_1.validateReturnQuantities)([{ productId: 'p1', name: 'Widget', quantity: 6 }], purchased([['p1', 5]]));
        (0, vitest_1.expect)(r.ok).toBe(false);
        if (!r.ok)
            (0, vitest_1.expect)(r.message).toMatch(/exceeds purchased quantity/);
    });
    (0, vitest_1.it)('rejects a product that is not on the source purchase', () => {
        const r = (0, debitNoteController_1.validateReturnQuantities)([{ productId: 'p-ghost', name: 'Ghost', quantity: 1 }], purchased([['p1', 5]]));
        (0, vitest_1.expect)(r.ok).toBe(false);
        if (!r.ok)
            (0, vitest_1.expect)(r.message).toMatch(/not part of the source purchase/);
    });
    (0, vitest_1.it)('sums purchased qty across duplicate lines for the same product', () => {
        const r = (0, debitNoteController_1.validateReturnQuantities)([{ productId: 'p1', name: 'Widget', quantity: 8 }], purchased([['p1', 10]]));
        (0, vitest_1.expect)(r.ok).toBe(true);
    });
    (0, vitest_1.it)('ignores lines with zero quantity or no product', () => {
        const r = (0, debitNoteController_1.validateReturnQuantities)([
            { productId: 'p1', name: 'Widget', quantity: 0 },
            { name: 'NoProduct', quantity: 3 },
        ], purchased([['p1', 1]]));
        (0, vitest_1.expect)(r.ok).toBe(true);
    });
});
//# sourceMappingURL=validateReturnQuantities.spec.js.map