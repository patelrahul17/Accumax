"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.EU_MEMBER_RATES = void 0;
exports.isEuMember = isEuMember;
exports.euStandardRate = euStandardRate;
exports.parseVatNumber = parseVatNumber;
exports.isReverseCharge = isReverseCharge;
exports.EU_MEMBER_RATES = {
    AT: 20,
    BE: 21,
    BG: 20,
    HR: 25,
    CY: 19,
    CZ: 21,
    DK: 25,
    EE: 22,
    FI: 25.5,
    FR: 20,
    DE: 19,
    GR: 24,
    HU: 27,
    IE: 23,
    IT: 22,
    LV: 21,
    LT: 21,
    LU: 17,
    MT: 18,
    NL: 21,
    PL: 23,
    PT: 23,
    RO: 19,
    SK: 23,
    SI: 22,
    ES: 21,
    SE: 25,
};
function normalizeCountry(country) {
    return (country ?? '').trim().toUpperCase();
}
function isEuMember(country) {
    return Object.prototype.hasOwnProperty.call(exports.EU_MEMBER_RATES, normalizeCountry(country));
}
function euStandardRate(country) {
    const code = normalizeCountry(country);
    return isEuMember(code) ? exports.EU_MEMBER_RATES[code] : null;
}
const VAT_BODY_PATTERNS = {
    DE: /^[0-9]{9}$/,
    FR: /^[0-9A-Z]{2}[0-9]{9}$/,
    IE: /^[0-9][0-9A-Z][0-9]{5}[A-Z]{1,2}$/,
    NL: /^[0-9]{9}B[0-9]{2}$/,
    GB: /^([0-9]{9}|[0-9]{12})$/,
};
const GENERIC_VAT_BODY = /^[0-9A-Z]{2,12}$/;
function isValidVatPrefix(country) {
    return isEuMember(country) || country === 'GB';
}
function parseVatNumber(vat) {
    const cleaned = (vat ?? '').replace(/\s+/g, '').toUpperCase();
    if (cleaned.length < 3) {
        return { country: cleaned.slice(0, 2), number: cleaned.slice(2), valid: false };
    }
    const country = cleaned.slice(0, 2);
    const number = cleaned.slice(2);
    if (!isValidVatPrefix(country)) {
        return { country, number, valid: false };
    }
    const pattern = VAT_BODY_PATTERNS[country] ?? GENERIC_VAT_BODY;
    return { country, number, valid: pattern.test(number) };
}
function isReverseCharge(args) {
    const supplier = normalizeCountry(args.supplierCountry);
    const customer = normalizeCountry(args.customerCountry);
    return (isEuMember(supplier) &&
        isEuMember(customer) &&
        supplier !== customer &&
        args.customerVatValid === true);
}
//# sourceMappingURL=euVat.js.map