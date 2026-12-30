"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.applyDocumentTreatment = applyDocumentTreatment;
const taxTreatment_1 = require("./taxTreatment");
function applyDocumentTreatment(treatment, suppliedTax, items) {
    const tax = (0, taxTreatment_1.resolveDocumentTax)(treatment, suppliedTax);
    if (!(0, taxTreatment_1.suppressesTax)(treatment))
        return { tax, items };
    const zeroed = items.map((it) => ({
        ...it,
        ...(it.tax !== undefined ? { tax: 0 } : {}),
        ...(it.totalTax !== undefined ? { totalTax: 0 } : {}),
        ...(it.taxes !== undefined ? { taxes: (it.taxes ?? []).map((t) => ({ ...t, amount: 0 })) } : {}),
    }));
    return { tax, items: zeroed };
}
//# sourceMappingURL=applyTreatment.js.map