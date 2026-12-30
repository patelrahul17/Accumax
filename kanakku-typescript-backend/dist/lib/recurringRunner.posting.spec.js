"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const client_1 = require("@prisma/client");
const ledgerPosting_1 = require("./ledger/ledgerPosting");
function fakeTx(opts = {}) {
    const createCalls = [];
    return {
        createCalls,
        companySettings: {
            findFirst: vitest_1.vi.fn().mockResolvedValue({
                ledgerInitialized: opts.initialized ?? true,
                goLiveDate: opts.goLive ? new Date(opts.goLive) : new Date('2026-01-01'),
            }),
        },
        ledgerAccountMapping: {
            findMany: vitest_1.vi.fn().mockResolvedValue([
                { roleKey: 'AR', accountId: 'a-ar' },
                { roleKey: 'SALES_REVENUE', accountId: 'a-rev' },
                { roleKey: 'OUTPUT_TAX', accountId: 'a-otax' },
                { roleKey: 'INPUT_TAX', accountId: 'a-itax' },
                { roleKey: 'COGS', accountId: 'a-cogs' },
                { roleKey: 'INVENTORY', accountId: 'a-inv' },
                { roleKey: 'BANK', accountId: 'a-bank' },
                { roleKey: 'CASH', accountId: 'a-cash' },
            ]),
        },
        accountingPeriod: { findFirst: vitest_1.vi.fn().mockResolvedValue(null) },
        journalEntry: {
            findFirst: vitest_1.vi.fn().mockResolvedValue(opts.existing ? { id: 'pre-existing' } : null),
            create: vitest_1.vi.fn().mockImplementation(async ({ data }) => {
                createCalls.push(data);
                return { id: 'je1', ...data };
            }),
        },
    };
}
function sumBase(lines) {
    const dr = lines.reduce((s, l) => s.add(new client_1.Prisma.Decimal(l.baseDebit)), new client_1.Prisma.Decimal(0));
    const cr = lines.reduce((s, l) => s.add(new client_1.Prisma.Decimal(l.baseCredit)), new client_1.Prisma.Decimal(0));
    return { dr, cr };
}
(0, vitest_1.describe)('recurring invoice runner GL posting (FIX 3)', () => {
    (0, vitest_1.it)('posts a balanced invoice.issued entry for the cloned invoice', async () => {
        const tx = fakeTx();
        await (0, ledgerPosting_1.postInvoiceIssued)(tx, {
            userId: 'u1',
            invoiceId: 'clone-1',
            date: new Date('2026-06-01'),
            total: '118',
            tax: '18',
        });
        const data = tx.createCalls[0];
        (0, vitest_1.expect)(data).toMatchObject({ sourceType: 'Invoice', sourceId: 'clone-1', event: 'issued' });
        const { dr, cr } = sumBase(data.lines.create);
        (0, vitest_1.expect)(dr.toFixed(4)).toBe('118.0000');
        (0, vitest_1.expect)(dr.equals(cr)).toBe(true);
    });
    (0, vitest_1.it)('posts a balanced COGS entry when the clone carries stocked items', async () => {
        const tx = fakeTx();
        await (0, ledgerPosting_1.postSaleCogs)(tx, {
            userId: 'u1',
            invoiceId: 'clone-1',
            date: new Date('2026-06-01'),
            cost: '40',
        });
        const data = tx.createCalls[0];
        (0, vitest_1.expect)(data).toMatchObject({ event: 'cogs' });
        const { dr, cr } = sumBase(data.lines.create);
        (0, vitest_1.expect)(dr.equals(cr)).toBe(true);
        (0, vitest_1.expect)(dr.toFixed(4)).toBe('40.0000');
    });
    (0, vitest_1.it)('does NOT post when ledger is not live (gated)', async () => {
        const tx = fakeTx({ initialized: false });
        await (0, ledgerPosting_1.postInvoiceIssued)(tx, {
            userId: 'u1',
            invoiceId: 'clone-1',
            date: new Date('2026-06-01'),
            total: '118',
            tax: '18',
        });
        (0, vitest_1.expect)(tx.journalEntry.create).not.toHaveBeenCalled();
    });
    (0, vitest_1.it)('is idempotent: a re-run with an existing entry does not double-post', async () => {
        const tx = fakeTx({ existing: true });
        await (0, ledgerPosting_1.postInvoiceIssued)(tx, {
            userId: 'u1',
            invoiceId: 'clone-1',
            date: new Date('2026-06-01'),
            total: '118',
            tax: '18',
        });
        (0, vitest_1.expect)(tx.journalEntry.create).not.toHaveBeenCalled();
    });
});
(0, vitest_1.describe)('recurring expense runner GL posting (FIX 3)', () => {
    (0, vitest_1.it)('posts a balanced expense entry for the cloned expense (BANK source)', async () => {
        const tx = fakeTx();
        await (0, ledgerPosting_1.postExpense)(tx, {
            userId: 'u1',
            expenseId: 'exp-clone-1',
            date: new Date('2026-06-01'),
            total: '110',
            tax: '10',
            expenseAccountId: 'a-pur',
            sourceType: 'BANK',
            paymentModeSlug: 'bank-transfer',
        });
        const data = tx.createCalls[0];
        (0, vitest_1.expect)(data).toMatchObject({ sourceType: 'Expense', sourceId: 'exp-clone-1', event: 'recorded' });
        const { dr, cr } = sumBase(data.lines.create);
        (0, vitest_1.expect)(dr.equals(cr)).toBe(true);
        (0, vitest_1.expect)(dr.toFixed(4)).toBe('110.0000');
    });
    (0, vitest_1.it)('is idempotent on the expense path too', async () => {
        const tx = fakeTx({ existing: true });
        await (0, ledgerPosting_1.postExpense)(tx, {
            userId: 'u1',
            expenseId: 'exp-clone-1',
            date: new Date('2026-06-01'),
            total: '110',
            tax: '10',
            expenseAccountId: 'a-pur',
            sourceType: 'BANK',
            paymentModeSlug: 'bank-transfer',
        });
        (0, vitest_1.expect)(tx.journalEntry.create).not.toHaveBeenCalled();
    });
});
//# sourceMappingURL=recurringRunner.posting.spec.js.map