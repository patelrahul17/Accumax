"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.packRegimeToPrisma = packRegimeToPrisma;
exports.seedPackTaxRates = seedPackTaxRates;
const euVat_1 = require("../../euVat");
const DEFAULT_TAX_GROUP_NAME = 'No Tax';
const NO_TAX_RATE_NAME = 'No Tax 0%';
function packRegimeToPrisma(regime) {
    switch (regime) {
        case 'GST_INDIA':
            return 'GST_INDIA';
        case 'VAT_UK':
            return 'VAT_UK';
        case 'VAT_EU':
            return 'VAT_EU';
        case 'GST_AU':
            return 'GST_AU';
        case 'GST_NZ':
            return 'GST_NZ';
        case 'SALES_TAX_US':
            return 'US_SALES_TAX';
        default:
            return 'NONE';
    }
}
const EU_GENERIC_STANDARD_RATE = 21;
function ratesForPack(countryCode, prismaRegime) {
    const noTax = { name: NO_TAX_RATE_NAME, rate: '0', regime: 'NONE' };
    switch (prismaRegime) {
        case 'VAT_UK':
            return [
                { name: 'VAT Standard 20%', rate: '20', regime: 'VAT_UK', taxKind: 'VAT' },
                { name: 'VAT Reduced 5%', rate: '5', regime: 'VAT_UK', taxKind: 'VAT' },
                { name: 'VAT Zero 0%', rate: '0', regime: 'VAT_UK', taxKind: 'VAT' },
                noTax,
            ];
        case 'GST_AU':
            return [
                { name: 'GST 10%', rate: '10', regime: 'GST_AU', taxKind: 'VAT' },
                noTax,
            ];
        case 'GST_NZ':
            return [
                { name: 'GST 15%', rate: '15', regime: 'GST_NZ', taxKind: 'VAT' },
                noTax,
            ];
        case 'VAT_EU': {
            const rate = (0, euVat_1.euStandardRate)(countryCode) ?? EU_GENERIC_STANDARD_RATE;
            return [
                { name: `VAT ${rate}%`, rate: String(rate), regime: 'VAT_EU', taxKind: 'VAT' },
                { name: 'VAT 0% (Reverse charge / Exempt)', rate: '0', regime: 'VAT_EU', taxKind: 'VAT' },
                noTax,
            ];
        }
        default:
            return [noTax];
    }
}
async function seedPackTaxRates(tx, userId, countryCode, packRegime) {
    const prismaRegime = packRegimeToPrisma(packRegime);
    const specs = ratesForPack(countryCode, prismaRegime);
    let group = await tx.taxGroup.findFirst({ where: { tax_name: DEFAULT_TAX_GROUP_NAME } });
    if (!group) {
        group = await tx.taxGroup.create({ data: { tax_name: DEFAULT_TAX_GROUP_NAME, status: true } });
    }
    for (const spec of specs) {
        const existing = await tx.taxRate.findFirst({
            where: { userId, name: spec.name, isDeleted: false },
        });
        if (existing)
            continue;
        await tx.taxRate.create({
            data: {
                userId,
                regime: spec.regime,
                ...(spec.taxKind ? { taxKind: spec.taxKind } : {}),
                name: spec.name,
                rate: spec.rate,
                isActive: true,
                tax_groups: { connect: { id: group.id } },
            },
        });
    }
}
//# sourceMappingURL=seedPackTaxRates.js.map