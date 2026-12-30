"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const applyTreatment_1 = require("../../../lib/tax/applyTreatment");
(0, vitest_1.describe)('invoice tax-treatment contract', () => {
    const items = [{ totalTax: 18, taxes: [{ amount: 18 }] }];
    (0, vitest_1.it)('STANDARD posts the supplied tax unchanged (parity)', () => {
        (0, vitest_1.expect)((0, applyTreatment_1.applyDocumentTreatment)('STANDARD', 18, items).tax).toBe(18);
    });
    (0, vitest_1.it)('ZERO_RATED posts zero tax + zeroes items', () => {
        const r = (0, applyTreatment_1.applyDocumentTreatment)('ZERO_RATED', 18, items);
        (0, vitest_1.expect)(r.tax).toBe(0);
        (0, vitest_1.expect)(r.items[0].totalTax).toBe(0);
    });
});
//# sourceMappingURL=invoiceTaxTreatment.spec.js.map