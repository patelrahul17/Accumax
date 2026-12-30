"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const index_1 = require("./index");
const roles_1 = require("../roles");
(0, vitest_1.describe)('country packs', () => {
    (0, vitest_1.it)('exposes all six jurisdictions', () => {
        (0, vitest_1.expect)([...index_1.COUNTRY_CODES].sort()).toEqual(['AU', 'EU', 'GB', 'IN', 'NZ', 'US']);
    });
    (0, vitest_1.it)('each pack maps every role and uses the right currency + fiscal start', () => {
        const expected = {
            IN: { ccy: 'INR', fy: 4 }, GB: { ccy: 'GBP', fy: 4 }, EU: { ccy: 'EUR', fy: 1 },
            US: { ccy: 'USD', fy: 1 }, AU: { ccy: 'AUD', fy: 7 }, NZ: { ccy: 'NZD', fy: 4 },
        };
        for (const code of index_1.COUNTRY_CODES) {
            const p = (0, index_1.getPack)(code);
            (0, vitest_1.expect)(p.defaultFunctionalCurrency).toBe(expected[code].ccy);
            (0, vitest_1.expect)(p.fiscalYearStartMonth).toBe(expected[code].fy);
            for (const role of roles_1.LEDGER_ROLES)
                (0, vitest_1.expect)(p.roleMap[role]).toBeTruthy();
        }
    });
    (0, vitest_1.it)('US treats input sales tax as an expense (not a reclaimable asset)', () => {
        const us = (0, index_1.getPack)('US');
        const inp = us.accounts.find((a) => a.role === 'INPUT_TAX');
        (0, vitest_1.expect)(inp.accountType).toBe('EXPENSE');
    });
    (0, vitest_1.it)('getPack returns null for an unknown country', () => {
        (0, vitest_1.expect)((0, index_1.getPack)('ZZ')).toBeNull();
    });
});
//# sourceMappingURL=index.spec.js.map