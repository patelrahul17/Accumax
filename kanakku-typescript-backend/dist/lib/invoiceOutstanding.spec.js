"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const client_1 = require("@prisma/client");
const invoiceOutstanding_1 = require("./invoiceOutstanding");
const D = (v) => new client_1.Prisma.Decimal(v);
(0, vitest_1.describe)('deriveInvoiceStatus (pure)', () => {
    (0, vitest_1.it)('full credit note settles the invoice → PAID, outstanding 0', () => {
        const r = (0, invoiceOutstanding_1.deriveInvoiceStatus)(1000, 0, 1000, 'UNPAID');
        (0, vitest_1.expect)(r.status).toBe('PAID');
        (0, vitest_1.expect)(r.outstanding.toString()).toBe('0');
    });
    (0, vitest_1.it)('partial credit note leaves a balance → PARTIALLY_PAID', () => {
        const r = (0, invoiceOutstanding_1.deriveInvoiceStatus)(1000, 0, 400, 'UNPAID');
        (0, vitest_1.expect)(r.status).toBe('PARTIALLY_PAID');
        (0, vitest_1.expect)(r.outstanding.toString()).toBe('600');
    });
    (0, vitest_1.it)('payment + credit note together settle the invoice → PAID', () => {
        const r = (0, invoiceOutstanding_1.deriveInvoiceStatus)(1000, 600, 400, 'PARTIALLY_PAID');
        (0, vitest_1.expect)(r.status).toBe('PAID');
        (0, vitest_1.expect)(r.outstanding.toString()).toBe('0');
    });
    (0, vitest_1.it)('nothing settled preserves the prior OVERDUE status', () => {
        const r = (0, invoiceOutstanding_1.deriveInvoiceStatus)(1000, 0, 0, 'OVERDUE');
        (0, vitest_1.expect)(r.status).toBe('OVERDUE');
        (0, vitest_1.expect)(r.outstanding.toString()).toBe('1000');
    });
    (0, vitest_1.it)('nothing settled defaults to UNPAID when no prior display status', () => {
        (0, vitest_1.expect)((0, invoiceOutstanding_1.deriveInvoiceStatus)(1000, 0, 0).status).toBe('UNPAID');
    });
    (0, vitest_1.it)('removing the only credit note un-sticks a stale PARTIALLY_PAID → UNPAID', () => {
        const r = (0, invoiceOutstanding_1.deriveInvoiceStatus)(1000, 0, 0, 'PARTIALLY_PAID');
        (0, vitest_1.expect)(r.status).toBe('UNPAID');
    });
    (0, vitest_1.it)('treats a sub-tolerance residue as fully PAID', () => {
        const r = (0, invoiceOutstanding_1.deriveInvoiceStatus)(1000, 0, 999.997, 'UNPAID');
        (0, vitest_1.expect)(r.status).toBe('PAID');
        (0, vitest_1.expect)(r.outstanding.lte(invoiceOutstanding_1.OUTSTANDING_TOLERANCE)).toBe(true);
    });
});
function makeDb(invoice, payments, creditNotes) {
    return {
        invoicePayment: {
            aggregate: async (args) => {
                const sum = payments
                    .filter((p) => p.invoiceId === args.where.invoiceId && p.isVoided === args.where.isVoided)
                    .reduce((acc, p) => acc.plus(p.amount), new client_1.Prisma.Decimal(0));
                return { _sum: { amount: payments.length ? sum : null } };
            },
        },
        creditNote: {
            findMany: async (args) => creditNotes
                .filter((c) => c.invoiceId === args.where.invoiceId &&
                c.userId === args.where.userId &&
                c.isDeleted === args.where.isDeleted)
                .map((c) => ({ invoiceId: c.invoiceId, totalAmount: c.totalAmount })),
        },
        invoice: {
            findFirst: async (args) => invoice.id === args.where.id && invoice.userId === args.where.userId ? { ...invoice } : null,
            update: async (args) => {
                invoice.status = args.data.status;
                return { ...invoice };
            },
        },
    };
}
(0, vitest_1.describe)('getInvoiceSettlement (db)', () => {
    (0, vitest_1.it)('sums non-voided payments and non-deleted credit notes; ignores voided/deleted', async () => {
        const inv = { id: 'inv1', userId: 'u1', TotalAmount: D(1000), status: 'UNPAID' };
        const db = makeDb(inv, [
            { invoiceId: 'inv1', amount: D(200), isVoided: false },
            { invoiceId: 'inv1', amount: D(50), isVoided: true },
        ], [
            { invoiceId: 'inv1', userId: 'u1', totalAmount: D(300), isDeleted: false },
            { invoiceId: 'inv1', userId: 'u1', totalAmount: D(99), isDeleted: true },
        ]);
        const { totalPaid, creditNoted } = await (0, invoiceOutstanding_1.getInvoiceSettlement)(db, 'inv1', 'u1');
        (0, vitest_1.expect)(totalPaid.toString()).toBe('200');
        (0, vitest_1.expect)(creditNoted.toString()).toBe('300');
    });
});
function paymentRejected(amount, outstanding) {
    return new client_1.Prisma.Decimal(amount).gt(outstanding.add(invoiceOutstanding_1.OUTSTANDING_TOLERANCE));
}
(0, vitest_1.describe)('overpayment guard traces (brief scenarios)', () => {
    (0, vitest_1.it)('invoice 1000 + full CN 1000 → PAID, remaining 0, a 1000 payment is rejected', () => {
        const { outstanding, status } = (0, invoiceOutstanding_1.deriveInvoiceStatus)(1000, 0, 1000, 'UNPAID');
        (0, vitest_1.expect)(status).toBe('PAID');
        (0, vitest_1.expect)(outstanding.toString()).toBe('0');
        (0, vitest_1.expect)(paymentRejected(1000, outstanding)).toBe(true);
    });
    (0, vitest_1.it)('invoice 1000 + partial CN 400 → remaining 600, 600 accepted, 601 rejected', () => {
        const { outstanding, status } = (0, invoiceOutstanding_1.deriveInvoiceStatus)(1000, 0, 400, 'UNPAID');
        (0, vitest_1.expect)(status).toBe('PARTIALLY_PAID');
        (0, vitest_1.expect)(outstanding.toString()).toBe('600');
        (0, vitest_1.expect)(paymentRejected(600, outstanding)).toBe(false);
        (0, vitest_1.expect)(paymentRejected(601, outstanding)).toBe(true);
    });
    (0, vitest_1.it)('invoice remainingBalance equals aging outstanding for identical inputs', () => {
        const invoiceRemaining = (0, invoiceOutstanding_1.deriveInvoiceStatus)(1000, 250, 400).outstanding;
        const agingOutstanding = new client_1.Prisma.Decimal(1000).sub(250).sub(400);
        (0, vitest_1.expect)(invoiceRemaining.toString()).toBe(agingOutstanding.toString());
    });
});
(0, vitest_1.describe)('recomputeInvoiceStatus (db)', () => {
    (0, vitest_1.it)('full credit note flips the invoice to PAID and persists it', async () => {
        const inv = { id: 'inv1', userId: 'u1', TotalAmount: D(1000), status: 'UNPAID' };
        const db = makeDb(inv, [], [{ invoiceId: 'inv1', userId: 'u1', totalAmount: D(1000), isDeleted: false }]);
        const r = await (0, invoiceOutstanding_1.recomputeInvoiceStatus)(db, 'inv1', 'u1');
        (0, vitest_1.expect)(r?.status).toBe('PAID');
        (0, vitest_1.expect)(inv.status).toBe('PAID');
    });
    (0, vitest_1.it)('does not resurrect a CANCELLED invoice', async () => {
        const inv = { id: 'inv1', userId: 'u1', TotalAmount: D(1000), status: 'CANCELLED' };
        const db = makeDb(inv, [], [{ invoiceId: 'inv1', userId: 'u1', totalAmount: D(400), isDeleted: false }]);
        await (0, invoiceOutstanding_1.recomputeInvoiceStatus)(db, 'inv1', 'u1');
        (0, vitest_1.expect)(inv.status).toBe('CANCELLED');
    });
});
//# sourceMappingURL=invoiceOutstanding.spec.js.map