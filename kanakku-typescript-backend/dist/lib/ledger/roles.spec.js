"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const roles_1 = require("./roles");
(0, vitest_1.describe)('ledger roles', () => {
    (0, vitest_1.it)('exposes every required role key', () => {
        const expected = [
            'AR', 'AP', 'SALES_REVENUE', 'SALES_RETURNS', 'PURCHASES', 'COGS',
            'INVENTORY', 'OUTPUT_TAX', 'INPUT_TAX', 'BANK', 'CASH', 'ROUNDING',
            'OPENING_BALANCE_EQUITY', 'RETAINED_EARNINGS', 'CURRENT_YEAR_EARNINGS',
            'FX_GAIN_LOSS', 'FIXED_ASSET', 'ACCUMULATED_DEPRECIATION', 'DEPRECIATION_EXPENSE',
            'GAIN_ON_DISPOSAL', 'LOSS_ON_DISPOSAL',
        ];
        (0, vitest_1.expect)([...roles_1.LEDGER_ROLES].sort()).toEqual([...expected].sort());
    });
    (0, vitest_1.it)('validates known and unknown role strings', () => {
        (0, vitest_1.expect)((0, roles_1.isLedgerRole)('AR')).toBe(true);
        (0, vitest_1.expect)((0, roles_1.isLedgerRole)('NOT_A_ROLE')).toBe(false);
    });
    (0, vitest_1.it)('LedgerRole type is assignable from a valid string literal', () => {
        const r = 'COGS';
        (0, vitest_1.expect)((0, roles_1.isLedgerRole)(r)).toBe(true);
    });
});
//# sourceMappingURL=roles.spec.js.map