"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const DEBIT_NOTES = [
    { contactId: 'ct1', status: 'issued', totalAmount: '50', contact: { firstName: 'Acme', lastName: null, organisation: null } },
    { contactId: 'ct1', status: 'new', totalAmount: '999', contact: { firstName: 'Acme', lastName: null, organisation: null } },
    { contactId: 'ct1', status: 'cancelled', totalAmount: '777', contact: { firstName: 'Acme', lastName: null, organisation: null } },
];
function applyStatusFilter(rows, where) {
    const s = where?.status;
    return rows.filter((r) => {
        if (s?.notIn)
            return !s.notIn.includes(r.status);
        if (s?.not)
            return r.status !== s.not;
        return true;
    });
}
const debitNoteWhereSpy = vitest_1.vi.fn();
vitest_1.vi.mock('../lib/prisma', () => ({
    prisma: {
        purchase: {
            findMany: vitest_1.vi.fn().mockResolvedValue([
                { contactId: 'ct1', totalAmount: '100', contact: { firstName: 'Acme', lastName: null, organisation: null } },
            ]),
        },
        supplierPayment: { findMany: vitest_1.vi.fn().mockResolvedValue([]) },
        debitNote: {
            findMany: vitest_1.vi.fn().mockImplementation(async (args) => {
                debitNoteWhereSpy(args.where);
                return applyStatusFilter(DEBIT_NOTES, args.where);
            }),
        },
    },
}));
vitest_1.vi.mock('../lib/contacts/contactIdentity', () => ({
    resolveDisplayName: (b) => b.firstName ?? 'Unknown',
}));
const supplierBalancesController_1 = require("./supplierBalancesController");
function fakeRes() {
    return {
        statusCode: 0,
        body: undefined,
        status(code) { this.statusCode = code; return this; },
        json(payload) { this.body = payload; return this; },
        setHeader() { },
        send() { },
    };
}
const req = { query: {}, path: '/reports/supplier-balances', originalUrl: '/reports/supplier-balances', user: 'u1' };
(0, vitest_1.beforeEach)(() => vitest_1.vi.clearAllMocks());
(0, vitest_1.describe)('supplierBalances — finding 3: draft debit notes must not reduce payable', () => {
    (0, vitest_1.it)('excludes a draft (new) DN and a cancelled DN; only the posted DN reduces the balance', async () => {
        const res = fakeRes();
        await (0, supplierBalancesController_1.supplierBalances)(req, res);
        (0, vitest_1.expect)(debitNoteWhereSpy).toHaveBeenCalledWith(vitest_1.expect.objectContaining({ status: { notIn: ['new', 'cancelled'] } }));
        const row = res.body.data.rows.find((r) => r.contactId === 'ct1');
        (0, vitest_1.expect)(row).toBeTruthy();
        (0, vitest_1.expect)(row.paymentsAndReturns).toBe('50');
        (0, vitest_1.expect)(row.balance).toBe('50');
    });
});
//# sourceMappingURL=supplierBalancesController.spec.js.map