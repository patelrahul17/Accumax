"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
vitest_1.vi.mock('../lib/prisma', () => ({
    prisma: {
        contact: {
            findFirst: vitest_1.vi.fn().mockResolvedValue({
                id: 'c1',
                userId: 'u1',
                isDeleted: false,
                currencyCode: 'USD',
                firstName: null,
                lastName: null,
                organisation: 'Acme Supplies',
            }),
        },
        currency: { findFirst: vitest_1.vi.fn().mockResolvedValue({ code: 'USD' }) },
        invoice: { findMany: vitest_1.vi.fn().mockResolvedValue([]) },
        invoicePayment: { findMany: vitest_1.vi.fn().mockResolvedValue([]) },
        purchase: {
            findMany: vitest_1.vi.fn().mockResolvedValue([
                {
                    id: 'p1',
                    purchaseId: 'PUR-0001',
                    purchaseDate: new Date('2026-06-01'),
                    totalAmount: '1000',
                    status: 'completed',
                    currencyCode: 'USD',
                },
            ]),
        },
        supplierPayment: {
            findMany: vitest_1.vi.fn().mockResolvedValue([
                {
                    id: 'sp1',
                    purchaseId: 'p1',
                    paidAmount: '400',
                    paymentDate: new Date('2026-06-15'),
                    notes: null,
                    referenceNumber: null,
                    purchase: { purchaseId: 'PUR-0001', currencyCode: 'USD' },
                },
            ]),
        },
        debitNote: { findMany: vitest_1.vi.fn().mockResolvedValue([]) },
    },
}));
vitest_1.vi.mock('../lib/contacts/contactIdentity', () => ({
    resolveDisplayName: (c) => c.organisation ?? 'Unknown',
    validateContactIdentity: () => ({ ok: true }),
}));
const contactController_1 = require("./contactController");
function fakeRes() {
    return {
        statusCode: 0,
        body: undefined,
        status(code) { this.statusCode = code; return this; },
        json(payload) { this.body = payload; return this; },
    };
}
const req = {
    params: { id: 'c1' },
    query: { from: '2026-01-01', to: '2026-12-31' },
    user: 'u1',
};
(0, vitest_1.beforeEach)(() => vitest_1.vi.clearAllMocks());
(0, vitest_1.describe)('getContactStatement — supplier (AP) side', () => {
    (0, vitest_1.it)('includes a bill as a CREDIT and a supplier payment as a DEBIT, with a nonzero closing balance', async () => {
        const res = fakeRes();
        await (0, contactController_1.getContactStatement)(req, res);
        (0, vitest_1.expect)(res.statusCode).toBe(0);
        (0, vitest_1.expect)(res.body.success).toBe(true);
        const bucket = res.body.data.byCurrency.find((b) => b.currencyCode === 'USD');
        (0, vitest_1.expect)(bucket).toBeTruthy();
        const bill = bucket.lines.find((l) => l.kind === 'BILL');
        (0, vitest_1.expect)(bill).toBeTruthy();
        (0, vitest_1.expect)(bill.credit).toBe(1000);
        (0, vitest_1.expect)(bill.debit).toBe(0);
        (0, vitest_1.expect)(bill.reference).toBe('PUR-0001');
        const payment = bucket.lines.find((l) => l.kind === 'SUPPLIER_PAYMENT');
        (0, vitest_1.expect)(payment).toBeTruthy();
        (0, vitest_1.expect)(payment.debit).toBe(400);
        (0, vitest_1.expect)(payment.credit).toBe(0);
        (0, vitest_1.expect)(payment.reference).toBe('PUR-0001');
        (0, vitest_1.expect)(bucket.closingBalance).toBe(-600);
        (0, vitest_1.expect)(bucket.totals.debit).toBe(400);
        (0, vitest_1.expect)(bucket.totals.credit).toBe(1000);
    });
});
//# sourceMappingURL=contactController.statement.spec.js.map