"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.resolveDocumentTax = resolveDocumentTax;
exports.suppressesTax = suppressesTax;
exports.parseTaxTreatment = parseTaxTreatment;
function resolveDocumentTax(treatment, suppliedTax) {
    if (!treatment || treatment === 'STANDARD')
        return suppliedTax;
    return 0;
}
function suppressesTax(treatment) {
    return !!treatment && treatment !== 'STANDARD';
}
const VALID_TAX_TREATMENTS = new Set([
    'STANDARD', 'ZERO_RATED', 'EXEMPT', 'REVERSE_CHARGE', 'OUT_OF_SCOPE',
]);
function parseTaxTreatment(raw) {
    if (typeof raw === 'string' && VALID_TAX_TREATMENTS.has(raw)) {
        return raw;
    }
    return undefined;
}
//# sourceMappingURL=taxTreatment.js.map