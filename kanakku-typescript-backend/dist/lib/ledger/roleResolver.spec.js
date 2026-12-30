"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const roleResolver_1 = require("./roleResolver");
const buildLines_1 = require("./buildLines");
(0, vitest_1.describe)('makeResolver', () => {
    const rows = [
        { roleKey: 'AR', accountId: 'acc-ar' },
        { roleKey: 'SALES_REVENUE', accountId: 'acc-rev' },
    ];
    (0, vitest_1.it)('resolves a known role', () => {
        const r = (0, roleResolver_1.makeResolver)(rows);
        (0, vitest_1.expect)(r('AR')).toBe('acc-ar');
    });
    (0, vitest_1.it)('passes through an explicit accountId without consulting the map', () => {
        const r = (0, roleResolver_1.makeResolver)(rows);
        (0, vitest_1.expect)(r(undefined, 'acc-direct')).toBe('acc-direct');
    });
    (0, vitest_1.it)('throws LedgerError for an unmapped role', () => {
        const r = (0, roleResolver_1.makeResolver)(rows);
        (0, vitest_1.expect)(() => r('COGS')).toThrow(buildLines_1.LedgerError);
    });
});
//# sourceMappingURL=roleResolver.spec.js.map