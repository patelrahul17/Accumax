"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const contactRole_1 = require("./contactRole");
(0, vitest_1.describe)('deriveRole', () => {
    (0, vitest_1.it)('both', () => (0, vitest_1.expect)((0, contactRole_1.deriveRole)({ hasClientTxn: true, hasSupplierTxn: true })).toEqual({ isClient: true, isSupplier: true }));
    (0, vitest_1.it)('neither', () => (0, vitest_1.expect)((0, contactRole_1.deriveRole)({ hasClientTxn: false, hasSupplierTxn: false })).toEqual({ isClient: false, isSupplier: false }));
});
(0, vitest_1.describe)('contactViewWhere', () => {
    (0, vitest_1.it)('all-active filters userId + ACTIVE + not deleted', () => {
        const w = (0, contactRole_1.contactViewWhere)('u1', 'all-active');
        (0, vitest_1.expect)(w).toMatchObject({ userId: 'u1', isDeleted: false, status: 'ACTIVE' });
    });
    (0, vitest_1.it)('clients requires a client-side relation', () => {
        const w = JSON.stringify((0, contactRole_1.contactViewWhere)('u1', 'clients'));
        (0, vitest_1.expect)(w).toContain('invoicesAsContact');
    });
    (0, vitest_1.it)('hidden filters status HIDDEN', () => {
        (0, vitest_1.expect)((0, contactRole_1.contactViewWhere)('u1', 'hidden')).toMatchObject({ status: 'HIDDEN' });
    });
});
//# sourceMappingURL=contactRole.spec.js.map