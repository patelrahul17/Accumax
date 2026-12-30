"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.OSS_NOTE = void 0;
exports.isFlatRegime = isFlatRegime;
exports.resolveSupplierCountry = resolveSupplierCountry;
exports.resolveCustomerTaxContext = resolveCustomerTaxContext;
exports.recomputeServerTax = recomputeServerTax;
const taxEngine_1 = require("../taxEngine");
const euVat_1 = require("../euVat");
const documentTotals_1 = require("../documentTotals");
const FLAT_REGIMES = new Set(['VAT_UK', 'VAT_EU', 'GST_AU', 'GST_NZ']);
function isFlatRegime(regime) {
    return regime != null && FLAT_REGIMES.has(regime);
}
function round2(n) {
    return Math.round((n + Number.EPSILON) * 100) / 100;
}
exports.OSS_NOTE = 'VAT charged at the destination member-state rate under the EU One-Stop-Shop (OSS) scheme';
const VAT_UK_ALLOWED_RATES = new Set([0, 5, 20]);
const VAT_UK_STANDARD_RATE = 20;
function clampUkLineRate(rate) {
    return VAT_UK_ALLOWED_RATES.has(rate) ? rate : VAT_UK_STANDARD_RATE;
}
function normIso2(value) {
    const v = (value ?? '').trim().toUpperCase();
    if (v === 'EU')
        return null;
    return /^[A-Z]{2}$/.test(v) ? v : null;
}
async function resolveSupplierCountry(tx, settings) {
    if (!settings)
        return null;
    const fromCode = normIso2(settings.countryCode);
    if (fromCode)
        return fromCode;
    if (settings.countryId) {
        const c = await tx.country.findUnique({ where: { id: settings.countryId }, select: { iso2: true } });
        const fromFk = normIso2(c?.iso2);
        if (fromFk)
            return fromFk;
    }
    return normIso2(settings.country);
}
async function resolveCustomerTaxContext(tx, contact) {
    if (!contact)
        return { customerCountry: null, customerVatNumber: null };
    let customerCountry = normIso2(contact.country);
    if (!customerCountry && contact.countryId) {
        const c = await tx.country.findUnique({ where: { id: contact.countryId }, select: { iso2: true } });
        customerCountry = normIso2(c?.iso2);
    }
    const customerVatNumber = (contact.vatNumber && contact.vatNumber.trim()) ||
        (contact.vatRegNumber && contact.vatRegNumber.trim()) ||
        null;
    return { customerCountry, customerVatNumber };
}
function recomputeServerTax(input) {
    if (!isFlatRegime(input.regime))
        return null;
    const customerVatValid = input.regime === 'VAT_EU' && input.customerVatNumber
        ? (0, euVat_1.parseVatNumber)(input.customerVatNumber).valid
        : false;
    let totalTax = 0;
    let reverseCharge = false;
    let oss = false;
    let note = null;
    for (const item of input.items) {
        const taxableAmount = (0, documentTotals_1.lineTaxableBase)(item);
        const out = (0, taxEngine_1.computeRegimeTax)({
            regime: input.regime,
            taxableAmount,
            ...(input.regime === 'VAT_UK' && item.tax !== undefined && item.tax !== null
                ? { lineRate: clampUkLineRate(Number(item.tax)) }
                : {}),
            supplierCountry: input.supplierCountry ?? null,
            customerCountry: input.customerCountry ?? null,
            customerVatValid,
            ossRegistered: input.ossRegistered === true,
        });
        totalTax = round2(totalTax + out.totalTax);
        if (out.reverseCharge) {
            reverseCharge = true;
            if (out.note)
                note = out.note;
        }
        if (out.oss) {
            oss = true;
            if (!note)
                note = exports.OSS_NOTE;
        }
    }
    return { totalTax, reverseCharge, note, oss };
}
//# sourceMappingURL=serverAuthoritativeTax.js.map