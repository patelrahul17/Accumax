"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const taxTreatment_1 = require("./taxTreatment");
(0, vitest_1.describe)('resolveDocumentTax', () => {
    (0, vitest_1.it)('STANDARD passes the supplied tax through', () => {
        (0, vitest_1.expect)((0, taxTreatment_1.resolveDocumentTax)('STANDARD', 18)).toBe(18);
    });
    (0, vitest_1.it)('null/undefined treated as STANDARD (legacy rows)', () => {
        (0, vitest_1.expect)((0, taxTreatment_1.resolveDocumentTax)(null, 18)).toBe(18);
        (0, vitest_1.expect)((0, taxTreatment_1.resolveDocumentTax)(undefined, 18)).toBe(18);
    });
    (0, vitest_1.it)('ZERO_RATED / EXEMPT / REVERSE_CHARGE / OUT_OF_SCOPE force 0', () => {
        for (const t of ['ZERO_RATED', 'EXEMPT', 'REVERSE_CHARGE', 'OUT_OF_SCOPE']) {
            (0, vitest_1.expect)((0, taxTreatment_1.resolveDocumentTax)(t, 18)).toBe(0);
        }
    });
});
(0, vitest_1.describe)('suppressesTax', () => {
    (0, vitest_1.it)('false for STANDARD/null', () => {
        (0, vitest_1.expect)((0, taxTreatment_1.suppressesTax)('STANDARD')).toBe(false);
        (0, vitest_1.expect)((0, taxTreatment_1.suppressesTax)(null)).toBe(false);
        (0, vitest_1.expect)((0, taxTreatment_1.suppressesTax)(undefined)).toBe(false);
    });
    (0, vitest_1.it)('true for every non-standard treatment', () => {
        for (const t of ['ZERO_RATED', 'EXEMPT', 'REVERSE_CHARGE', 'OUT_OF_SCOPE']) {
            (0, vitest_1.expect)((0, taxTreatment_1.suppressesTax)(t)).toBe(true);
        }
    });
});
(0, vitest_1.describe)('parseTaxTreatment', () => {
    (0, vitest_1.it)('returns the value for each valid enum string', () => {
        for (const t of ['STANDARD', 'ZERO_RATED', 'EXEMPT', 'REVERSE_CHARGE', 'OUT_OF_SCOPE']) {
            (0, vitest_1.expect)((0, taxTreatment_1.parseTaxTreatment)(t)).toBe(t);
        }
    });
    (0, vitest_1.it)('returns undefined for unknown/invalid values', () => {
        (0, vitest_1.expect)((0, taxTreatment_1.parseTaxTreatment)('INVALID')).toBeUndefined();
        (0, vitest_1.expect)((0, taxTreatment_1.parseTaxTreatment)('')).toBeUndefined();
        (0, vitest_1.expect)((0, taxTreatment_1.parseTaxTreatment)(null)).toBeUndefined();
        (0, vitest_1.expect)((0, taxTreatment_1.parseTaxTreatment)(undefined)).toBeUndefined();
        (0, vitest_1.expect)((0, taxTreatment_1.parseTaxTreatment)(42)).toBeUndefined();
        (0, vitest_1.expect)((0, taxTreatment_1.parseTaxTreatment)('standard')).toBeUndefined();
    });
});
//# sourceMappingURL=taxTreatment.spec.js.map