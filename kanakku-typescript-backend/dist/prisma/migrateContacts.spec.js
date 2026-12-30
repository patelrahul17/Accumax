"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const migrateContacts_1 = require("./migrateContacts");
(0, vitest_1.describe)('normalizeEmail', () => {
    (0, vitest_1.it)('lowercases + trims', () => { (0, vitest_1.expect)((0, migrateContacts_1.normalizeEmail)('  Foo@Bar.COM ')).toBe('foo@bar.com'); });
    (0, vitest_1.it)('empty for null', () => { (0, vitest_1.expect)((0, migrateContacts_1.normalizeEmail)(null)).toBe(''); });
});
(0, vitest_1.describe)('planMerges', () => {
    (0, vitest_1.it)('merges on exact email; flags same-org different-email as near-miss', () => {
        const customers = [
            { id: 'c1', email: 'ACME@x.com', name: 'Acme Ltd' },
            { id: 'c2', email: 'beta@x.com', name: 'Beta' },
        ];
        const suppliers = [
            { id: 's1', email: 'acme@x.com', name: 'Acme Limited' },
            { id: 's2', email: 'beta-supplier@x.com', name: 'Beta' },
        ];
        const res = (0, migrateContacts_1.planMerges)(customers, suppliers);
        (0, vitest_1.expect)(res.merges).toEqual([{ customerId: 'c1', supplierId: 's1' }]);
        (0, vitest_1.expect)(res.nearMisses).toEqual([{ customerId: 'c2', supplierId: 's2', organisation: 'Beta' }]);
    });
    (0, vitest_1.it)('no email never merges (empty email is not a match key)', () => {
        const res = (0, migrateContacts_1.planMerges)([{ id: 'c', email: '', name: 'X' }], [{ id: 's', email: '', name: 'X' }]);
        (0, vitest_1.expect)(res.merges).toEqual([]);
        (0, vitest_1.expect)(res.nearMisses).toEqual([{ customerId: 'c', supplierId: 's', organisation: 'X' }]);
    });
});
//# sourceMappingURL=migrateContacts.spec.js.map