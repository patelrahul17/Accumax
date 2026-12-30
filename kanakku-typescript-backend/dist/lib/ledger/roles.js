"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.LEDGER_ROLES = void 0;
exports.isLedgerRole = isLedgerRole;
exports.LEDGER_ROLES = [
    'AR',
    'AP',
    'SALES_REVENUE',
    'SALES_RETURNS',
    'PURCHASES',
    'COGS',
    'INVENTORY',
    'OUTPUT_TAX',
    'INPUT_TAX',
    'BANK',
    'CASH',
    'ROUNDING',
    'OPENING_BALANCE_EQUITY',
    'RETAINED_EARNINGS',
    'CURRENT_YEAR_EARNINGS',
    'FX_GAIN_LOSS',
    'FIXED_ASSET',
    'ACCUMULATED_DEPRECIATION',
    'DEPRECIATION_EXPENSE',
    'GAIN_ON_DISPOSAL',
    'LOSS_ON_DISPOSAL',
];
const ROLE_SET = new Set(exports.LEDGER_ROLES);
function isLedgerRole(value) {
    return ROLE_SET.has(value);
}
//# sourceMappingURL=roles.js.map