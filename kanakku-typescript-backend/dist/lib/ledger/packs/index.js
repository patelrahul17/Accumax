"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.COUNTRY_CODES = exports.COUNTRY_PACKS = void 0;
exports.getPack = getPack;
const buildStandardPack_1 = require("./buildStandardPack");
exports.COUNTRY_PACKS = {
    IN: (0, buildStandardPack_1.buildStandardPack)({
        countryCode: 'IN', name: 'India', defaultFunctionalCurrency: 'INR', fiscalYearStartMonth: 4,
        taxRegime: 'GST_INDIA', outputTaxName: 'GST Payable (Output)', inputTaxName: 'GST Receivable (Input)',
    }),
    GB: (0, buildStandardPack_1.buildStandardPack)({
        countryCode: 'GB', name: 'United Kingdom', defaultFunctionalCurrency: 'GBP', fiscalYearStartMonth: 4,
        taxRegime: 'VAT_UK', outputTaxName: 'VAT Payable (Output)', inputTaxName: 'VAT Reclaimable (Input)',
    }),
    EU: (0, buildStandardPack_1.buildStandardPack)({
        countryCode: 'EU', name: 'European Union', defaultFunctionalCurrency: 'EUR', fiscalYearStartMonth: 1,
        taxRegime: 'VAT_EU', outputTaxName: 'VAT Payable', inputTaxName: 'VAT Deductible',
    }),
    US: (0, buildStandardPack_1.buildStandardPack)({
        countryCode: 'US', name: 'United States', defaultFunctionalCurrency: 'USD', fiscalYearStartMonth: 1,
        taxRegime: 'SALES_TAX_US', outputTaxName: 'Sales Tax Payable', inputTaxName: 'Sales Tax Paid', inputTaxIsExpense: true,
    }),
    AU: (0, buildStandardPack_1.buildStandardPack)({
        countryCode: 'AU', name: 'Australia', defaultFunctionalCurrency: 'AUD', fiscalYearStartMonth: 7,
        taxRegime: 'GST_AU', outputTaxName: 'GST Collected', inputTaxName: 'GST Paid',
    }),
    NZ: (0, buildStandardPack_1.buildStandardPack)({
        countryCode: 'NZ', name: 'New Zealand', defaultFunctionalCurrency: 'NZD', fiscalYearStartMonth: 4,
        taxRegime: 'GST_NZ', outputTaxName: 'GST Payable', inputTaxName: 'GST Receivable',
    }),
};
exports.COUNTRY_CODES = Object.keys(exports.COUNTRY_PACKS);
function getPack(countryCode) {
    return exports.COUNTRY_PACKS[countryCode] ?? null;
}
//# sourceMappingURL=index.js.map