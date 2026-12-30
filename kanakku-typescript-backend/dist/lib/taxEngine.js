"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.REVERSE_CHARGE_NOTE = void 0;
exports.computeLineTaxes = computeLineTaxes;
exports.suggestTaxesForLine = suggestTaxesForLine;
exports.resolveLineTaxes = resolveLineTaxes;
exports.computeRegimeTax = computeRegimeTax;
const euVat_1 = require("./euVat");
function computeLineTaxes(input) {
    const taxable = round2(input.qty * input.rate - (input.discount ?? 0));
    const taxes = input.appliedTaxes.map((t) => {
        const percent = Number(t.rate);
        const amount = round2((taxable * percent) / 100);
        return {
            taxRateId: t.id,
            name: t.name,
            kind: t.taxKind ?? null,
            percent,
            amount,
        };
    });
    const totalTax = round2(taxes.reduce((sum, x) => sum + x.amount, 0));
    return { taxableAmount: taxable, taxes, totalTax, lineTotal: round2(taxable + totalTax) };
}
function suggestTaxesForLine(input) {
    const lib = input.libraryRates.filter((r) => r.isActive && !r.isDeleted && r.regime === input.regime);
    if (input.regime === 'NONE')
        return [];
    if (input.regime === 'GST_INDIA') {
        const sameCountry = input.companyCountryId !== null &&
            input.customerCountryId !== null &&
            input.companyCountryId === input.customerCountryId;
        const sameState = sameCountry &&
            input.companyStateId !== null &&
            input.customerStateId !== null &&
            input.companyStateId === input.customerStateId;
        if (sameState) {
            const cgst = lib.find((r) => r.taxKind === 'CGST');
            const sgst = lib.find((r) => r.taxKind === 'SGST');
            const utgst = lib.find((r) => r.taxKind === 'UTGST');
            if (cgst && sgst)
                return [cgst, sgst];
            if (cgst && utgst)
                return [cgst, utgst];
            return [];
        }
        const igst = lib.find((r) => r.taxKind === 'IGST');
        return igst ? [igst] : [];
    }
    if (input.regime === 'VAT_GENERIC') {
        const vat = lib.find((r) => r.taxKind === 'VAT' || r.taxKind === null);
        return vat ? [vat] : [];
    }
    if (input.regime === 'US_SALES_TAX') {
        if (input.customerStateId) {
            const matched = lib.filter((r) => r.taxKind === 'SALES_TAX' && r.stateId === input.customerStateId);
            return matched;
        }
        return [];
    }
    return [];
}
function resolveLineTaxes(input) {
    const { taxableAmount, regime, companyCountryId, companyStateId, partyCountryId, partyStateId, libraryRates, groupRateIds, } = input;
    let applicableRates = suggestTaxesForLine({
        regime,
        companyCountryId: companyCountryId ?? null,
        companyStateId: companyStateId ?? null,
        customerCountryId: partyCountryId ?? null,
        customerStateId: partyStateId ?? null,
        libraryRates,
    });
    if (applicableRates.length === 0) {
        if (regime === 'GST_INDIA') {
            const lib = libraryRates.filter((r) => r.isActive && !r.isDeleted && r.regime === regime);
            const igst = lib.find((r) => r.taxKind === 'IGST');
            if (igst)
                applicableRates = [igst];
        }
        else if (groupRateIds && groupRateIds.length > 0) {
            const idSet = new Set(groupRateIds);
            applicableRates = libraryRates.filter((r) => idSet.has(r.id) && r.isActive && !r.isDeleted);
        }
    }
    const { taxes, totalTax } = computeLineTaxes({
        qty: 1,
        rate: taxableAmount,
        appliedTaxes: applicableRates.map((r) => ({
            id: r.id,
            name: r.name,
            taxKind: r.taxKind,
            rate: Number(r.rate),
        })),
    });
    return { taxes, totalTax };
}
function round2(n) {
    return Math.round((n + Number.EPSILON) * 100) / 100;
}
const GST_AU_RATE = 10;
const GST_NZ_RATE = 15;
const VAT_UK_STANDARD_RATE = 20;
exports.REVERSE_CHARGE_NOTE = 'Reverse charge — VAT to be accounted for by the recipient';
function computeRegimeTax(input) {
    const taxable = round2(input.taxableAmount);
    switch (input.regime) {
        case 'GST_AU':
            return flat(GST_AU_RATE, taxable);
        case 'GST_NZ':
            return flat(GST_NZ_RATE, taxable);
        case 'VAT_UK': {
            const rate = input.lineRate === undefined || input.lineRate === null
                ? VAT_UK_STANDARD_RATE
                : input.lineRate;
            return flat(rate, taxable);
        }
        case 'VAT_EU': {
            const supplierCountry = input.supplierCountry ?? '';
            const customerCountry = input.customerCountry ?? '';
            const reverseCharge = (0, euVat_1.isReverseCharge)({
                supplierCountry,
                customerCountry,
                customerVatValid: input.customerVatValid === true,
            });
            if (reverseCharge) {
                return { rate: 0, totalTax: 0, reverseCharge: true, note: exports.REVERSE_CHARGE_NOTE };
            }
            if (input.ossRegistered === true &&
                (0, euVat_1.isEuMember)(customerCountry) &&
                normalizeForCompare(customerCountry) !== normalizeForCompare(supplierCountry)) {
                const destRate = (0, euVat_1.euStandardRate)(customerCountry) ?? 0;
                return { ...flat(destRate, taxable), oss: true };
            }
            const rate = (0, euVat_1.euStandardRate)(supplierCountry) ?? 0;
            return flat(rate, taxable);
        }
        default:
            return { rate: 0, totalTax: 0, reverseCharge: false };
    }
}
function normalizeForCompare(country) {
    return (country ?? '').trim().toUpperCase();
}
function flat(rate, taxable) {
    return {
        rate,
        totalTax: round2((taxable * rate) / 100),
        reverseCharge: false,
    };
}
//# sourceMappingURL=taxEngine.js.map