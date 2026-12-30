"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const applyTreatment_1 = require("./applyTreatment");
(0, vitest_1.describe)('applyDocumentTreatment', () => {
    const items = [{ totalTax: 18, taxes: [{ amount: 18 }] }, { totalTax: 9, taxes: [{ amount: 9 }] }];
    (0, vitest_1.it)('zeroes a `tax`-named line field too (doc types using `tax`)', () => {
        const taxItems = [{ tax: 18 }, { tax: 9 }];
        const r = (0, applyTreatment_1.applyDocumentTreatment)('EXEMPT', 27, taxItems);
        (0, vitest_1.expect)(r.tax).toBe(0);
        (0, vitest_1.expect)(r.items.every((i) => i.tax === 0)).toBe(true);
        (0, vitest_1.expect)(taxItems[0].tax).toBe(18);
    });
    (0, vitest_1.it)('STANDARD: passes tax + items through unchanged', () => {
        const r = (0, applyTreatment_1.applyDocumentTreatment)('STANDARD', 27, items);
        (0, vitest_1.expect)(r.tax).toBe(27);
        (0, vitest_1.expect)(r.items[0].totalTax).toBe(18);
        (0, vitest_1.expect)(r.items[0].taxes[0].amount).toBe(18);
    });
    (0, vitest_1.it)('null treatment behaves as STANDARD', () => {
        (0, vitest_1.expect)((0, applyTreatment_1.applyDocumentTreatment)(null, 27, items).tax).toBe(27);
    });
    (0, vitest_1.it)('ZERO_RATED: tax 0 and every item tax zeroed', () => {
        const r = (0, applyTreatment_1.applyDocumentTreatment)('ZERO_RATED', 27, items);
        (0, vitest_1.expect)(r.tax).toBe(0);
        (0, vitest_1.expect)(r.items.every((i) => i.totalTax === 0)).toBe(true);
        (0, vitest_1.expect)(r.items.every((i) => (i.taxes ?? []).every((t) => t.amount === 0))).toBe(true);
    });
    (0, vitest_1.it)('REVERSE_CHARGE / EXEMPT / OUT_OF_SCOPE also suppress', () => {
        for (const t of ['REVERSE_CHARGE', 'EXEMPT', 'OUT_OF_SCOPE']) {
            (0, vitest_1.expect)((0, applyTreatment_1.applyDocumentTreatment)(t, 27, items).tax).toBe(0);
        }
    });
    (0, vitest_1.it)('does not mutate the input items array', () => {
        (0, applyTreatment_1.applyDocumentTreatment)('ZERO_RATED', 27, items);
        (0, vitest_1.expect)(items[0].totalTax).toBe(18);
    });
});
//# sourceMappingURL=applyTreatment.spec.js.map