"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const taxEngine_1 = require("./taxEngine");
const rate = (id, kind, percent, extras = {}) => ({
    id,
    name: `${kind} ${percent}%`,
    taxKind: kind,
    rate: percent,
    regime: 'GST_INDIA',
    isActive: true,
    isDeleted: false,
    countryId: null,
    stateId: null,
    ...extras,
});
(0, vitest_1.describe)('computeLineTaxes', () => {
    (0, vitest_1.it)('computes taxable + breakdown for a 2-tax IN line (CGST + SGST)', () => {
        const out = (0, taxEngine_1.computeLineTaxes)({
            qty: 2,
            rate: 1000,
            appliedTaxes: [
                { id: 'c', name: 'CGST 9%', taxKind: 'CGST', rate: 9 },
                { id: 's', name: 'SGST 9%', taxKind: 'SGST', rate: 9 },
            ],
        });
        (0, vitest_1.expect)(out.taxableAmount).toBe(2000);
        (0, vitest_1.expect)(out.taxes).toHaveLength(2);
        (0, vitest_1.expect)(out.taxes[0].amount).toBe(180);
        (0, vitest_1.expect)(out.taxes[1].amount).toBe(180);
        (0, vitest_1.expect)(out.totalTax).toBe(360);
        (0, vitest_1.expect)(out.lineTotal).toBe(2360);
    });
    (0, vitest_1.it)('honors discount before tax', () => {
        const out = (0, taxEngine_1.computeLineTaxes)({
            qty: 1,
            rate: 100,
            discount: 10,
            appliedTaxes: [{ id: 'v', name: 'VAT 20%', taxKind: 'VAT', rate: 20 }],
        });
        (0, vitest_1.expect)(out.taxableAmount).toBe(90);
        (0, vitest_1.expect)(out.totalTax).toBe(18);
        (0, vitest_1.expect)(out.lineTotal).toBe(108);
    });
    (0, vitest_1.it)('returns empty breakdown for tax-exempt lines', () => {
        const out = (0, taxEngine_1.computeLineTaxes)({ qty: 5, rate: 50, appliedTaxes: [] });
        (0, vitest_1.expect)(out.totalTax).toBe(0);
        (0, vitest_1.expect)(out.lineTotal).toBe(250);
    });
});
(0, vitest_1.describe)('suggestTaxesForLine', () => {
    const lib = [
        rate('cgst', 'CGST', 9),
        rate('sgst', 'SGST', 9),
        rate('utgst', 'UTGST', 9),
        rate('igst', 'IGST', 18),
        rate('vat', 'VAT', 20, { regime: 'VAT_GENERIC' }),
        rate('cali', 'SALES_TAX', 7.25, { regime: 'US_SALES_TAX', stateId: 'state-ca' }),
        rate('ny', 'SALES_TAX', 8.875, { regime: 'US_SALES_TAX', stateId: 'state-ny' }),
    ];
    (0, vitest_1.it)('IN intra-state: returns CGST + SGST', () => {
        const out = (0, taxEngine_1.suggestTaxesForLine)({
            regime: 'GST_INDIA',
            companyCountryId: 'in',
            companyStateId: 'tn',
            customerCountryId: 'in',
            customerStateId: 'tn',
            libraryRates: lib,
        });
        (0, vitest_1.expect)(out.map((r) => r.taxKind)).toEqual(['CGST', 'SGST']);
    });
    (0, vitest_1.it)('IN inter-state: returns IGST', () => {
        const out = (0, taxEngine_1.suggestTaxesForLine)({
            regime: 'GST_INDIA',
            companyCountryId: 'in',
            companyStateId: 'tn',
            customerCountryId: 'in',
            customerStateId: 'ka',
            libraryRates: lib,
        });
        (0, vitest_1.expect)(out.map((r) => r.taxKind)).toEqual(['IGST']);
    });
    (0, vitest_1.it)('IN intra-UT: prefers UTGST over SGST', () => {
        const libUT = lib.filter((r) => r.taxKind !== 'SGST');
        const out = (0, taxEngine_1.suggestTaxesForLine)({
            regime: 'GST_INDIA',
            companyCountryId: 'in',
            companyStateId: 'dl',
            customerCountryId: 'in',
            customerStateId: 'dl',
            libraryRates: libUT,
        });
        (0, vitest_1.expect)(out.map((r) => r.taxKind)).toEqual(['CGST', 'UTGST']);
    });
    (0, vitest_1.it)('VAT_GENERIC: returns the VAT rate', () => {
        const out = (0, taxEngine_1.suggestTaxesForLine)({
            regime: 'VAT_GENERIC',
            companyCountryId: 'gb',
            companyStateId: null,
            customerCountryId: 'gb',
            customerStateId: null,
            libraryRates: lib,
        });
        (0, vitest_1.expect)(out.map((r) => r.taxKind)).toEqual(['VAT']);
    });
    (0, vitest_1.it)('US_SALES_TAX: returns the destination-state rate', () => {
        const out = (0, taxEngine_1.suggestTaxesForLine)({
            regime: 'US_SALES_TAX',
            companyCountryId: 'us',
            companyStateId: 'state-ca',
            customerCountryId: 'us',
            customerStateId: 'state-ny',
            libraryRates: lib,
        });
        (0, vitest_1.expect)(out.map((r) => r.id)).toEqual(['ny']);
    });
    (0, vitest_1.it)('US_SALES_TAX: returns empty if no customer state', () => {
        const out = (0, taxEngine_1.suggestTaxesForLine)({
            regime: 'US_SALES_TAX',
            companyCountryId: 'us',
            companyStateId: 'state-ca',
            customerCountryId: 'us',
            customerStateId: null,
            libraryRates: lib,
        });
        (0, vitest_1.expect)(out).toEqual([]);
    });
    (0, vitest_1.it)('NONE regime: always empty', () => {
        const out = (0, taxEngine_1.suggestTaxesForLine)({
            regime: 'NONE',
            companyCountryId: 'in',
            companyStateId: 'tn',
            customerCountryId: 'in',
            customerStateId: 'tn',
            libraryRates: lib,
        });
        (0, vitest_1.expect)(out).toEqual([]);
    });
});
const RATES = [
    { id: 'cgst9', name: 'CGST 9%', taxKind: 'CGST', rate: 9, regime: 'GST_INDIA', stateId: null, isActive: true, isDeleted: false },
    { id: 'sgst9', name: 'SGST 9%', taxKind: 'SGST', rate: 9, regime: 'GST_INDIA', stateId: null, isActive: true, isDeleted: false },
    { id: 'igst18', name: 'IGST 18%', taxKind: 'IGST', rate: 18, regime: 'GST_INDIA', stateId: null, isActive: true, isDeleted: false },
];
(0, vitest_1.describe)('resolveLineTaxes (GST)', () => {
    (0, vitest_1.it)('same state -> CGST + SGST', () => {
        const out = (0, taxEngine_1.resolveLineTaxes)({ taxableAmount: 100, regime: 'GST_INDIA', companyStateId: 's1', partyStateId: 's1', companyCountryId: 'in', partyCountryId: 'in', libraryRates: RATES });
        (0, vitest_1.expect)(out.taxes.map(t => t.kind).sort()).toEqual(['CGST', 'SGST']);
        (0, vitest_1.expect)(out.totalTax).toBe(18);
    });
    (0, vitest_1.it)('different state -> IGST', () => {
        const out = (0, taxEngine_1.resolveLineTaxes)({ taxableAmount: 100, regime: 'GST_INDIA', companyStateId: 's1', partyStateId: 's2', companyCountryId: 'in', partyCountryId: 'in', libraryRates: RATES });
        (0, vitest_1.expect)(out.taxes.map(t => t.kind)).toEqual(['IGST']);
        (0, vitest_1.expect)(out.totalTax).toBe(18);
    });
    (0, vitest_1.it)('missing party state -> IGST fallback', () => {
        const out = (0, taxEngine_1.resolveLineTaxes)({ taxableAmount: 100, regime: 'GST_INDIA', companyStateId: 's1', partyStateId: null, companyCountryId: 'in', partyCountryId: 'in', libraryRates: RATES });
        (0, vitest_1.expect)(out.taxes.map(t => t.kind)).toEqual(['IGST']);
    });
});
//# sourceMappingURL=taxEngine.spec.js.map