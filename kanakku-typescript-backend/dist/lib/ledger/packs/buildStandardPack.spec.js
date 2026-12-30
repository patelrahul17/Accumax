"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const buildStandardPack_1 = require("./buildStandardPack");
const roles_1 = require("../roles");
(0, vitest_1.describe)('buildStandardPack', () => {
    const pack = (0, buildStandardPack_1.buildStandardPack)({
        countryCode: 'IN', name: 'India', defaultFunctionalCurrency: 'INR',
        fiscalYearStartMonth: 4, taxRegime: 'GST_INDIA',
        outputTaxName: 'GST Payable (Output)', inputTaxName: 'GST Receivable (Input)',
    });
    (0, vitest_1.it)('maps every ledger role to an account code that exists in the CoA', () => {
        const codes = new Set(pack.accounts.map((a) => a.code));
        for (const role of roles_1.LEDGER_ROLES) {
            const code = pack.roleMap[role];
            (0, vitest_1.expect)(code, `role ${role} must be mapped`).toBeTruthy();
            (0, vitest_1.expect)(codes.has(code), `role ${role} -> ${code} must exist in CoA`).toBe(true);
        }
    });
    (0, vitest_1.it)('has unique account codes', () => {
        const codes = pack.accounts.map((a) => a.code);
        (0, vitest_1.expect)(new Set(codes).size).toBe(codes.length);
    });
    (0, vitest_1.it)('every non-root account references an existing parent', () => {
        const codes = new Set(pack.accounts.map((a) => a.code));
        for (const a of pack.accounts) {
            if (a.parentCode)
                (0, vitest_1.expect)(codes.has(a.parentCode)).toBe(true);
        }
    });
    (0, vitest_1.it)('carries country metadata', () => {
        (0, vitest_1.expect)(pack.defaultFunctionalCurrency).toBe('INR');
        (0, vitest_1.expect)(pack.fiscalYearStartMonth).toBe(4);
        (0, vitest_1.expect)(pack.taxRegime).toBe('GST_INDIA');
    });
    (0, vitest_1.it)('labels tax accounts per the country', () => {
        const out = pack.accounts.find((a) => a.role === 'OUTPUT_TAX');
        const inp = pack.accounts.find((a) => a.role === 'INPUT_TAX');
        (0, vitest_1.expect)(out?.name).toBe('GST Payable (Output)');
        (0, vitest_1.expect)(inp?.name).toBe('GST Receivable (Input)');
    });
});
//# sourceMappingURL=buildStandardPack.spec.js.map