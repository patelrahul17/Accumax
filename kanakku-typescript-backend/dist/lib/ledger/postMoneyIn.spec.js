"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const postMoneyIn_1 = require("./postMoneyIn");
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
                { roleKey: 'BANK', accountId: 'a-bank' },
                { roleKey: 'CASH', accountId: 'a-cash' },
                { roleKey: 'OUTPUT_TAX', accountId: 'a-otax' },
            ]),
        },
        accountingPeriod: { findFirst: vitest_1.vi.fn().mockResolvedValue(null) },
        journalEntry: {
            findFirst: vitest_1.vi.fn().mockResolvedValue(null),
            create: vitest_1.vi.fn().mockImplementation(async ({ data }) => {
                createCalls.push(data);
                return { id: 'je1', ...data };
            }),
        },
    };
}
(0, vitest_1.describe)('postMoneyIn', () => {
    (0, vitest_1.it)('posts Dr Bank total, Cr income net, Cr output tax when tax > 0', async () => {
        const tx = fakeTx();
        await (0, postMoneyIn_1.postMoneyIn)(tx, {
            userId: 'u1',
            sourceType: 'BankTxnExplain',
            sourceId: 'b1',
            event: 'explained',
            date: new Date('2026-06-21'),
            total: '118',
            tax: '18',
            incomeAccountId: 'acc-income',
            currencyCode: 'INR',
        });
        (0, vitest_1.expect)(tx.createCalls).toHaveLength(1);
        const data = tx.createCalls[0];
        (0, vitest_1.expect)(data).toMatchObject({ sourceType: 'BankTxnExplain', sourceId: 'b1', event: 'explained' });
        const byAcc = Object.fromEntries(data.lines.create.map((l) => [l.accountId, l]));
        (0, vitest_1.expect)(byAcc['a-bank']).toMatchObject({ debit: '118.0000' });
        (0, vitest_1.expect)(byAcc['acc-income']).toMatchObject({ credit: '100.0000' });
        (0, vitest_1.expect)(byAcc['a-otax']).toMatchObject({ credit: '18.0000', taxRoleKey: 'OUTPUT_TAX' });
    });
    (0, vitest_1.it)('omits the OUTPUT_TAX leg when tax is 0', async () => {
        const tx = fakeTx();
        await (0, postMoneyIn_1.postMoneyIn)(tx, {
            userId: 'u1',
            sourceType: 'BankTxnExplain',
            sourceId: 'b2',
            event: 'explained',
            date: new Date('2026-06-21'),
            total: '500',
            tax: '0',
            incomeAccountId: 'acc-income',
        });
        (0, vitest_1.expect)(tx.createCalls).toHaveLength(1);
        const data = tx.createCalls[0];
        const byAcc = Object.fromEntries(data.lines.create.map((l) => [l.accountId, l]));
        (0, vitest_1.expect)(byAcc['a-bank']).toMatchObject({ debit: '500.0000' });
        (0, vitest_1.expect)(byAcc['acc-income']).toMatchObject({ credit: '500.0000' });
        (0, vitest_1.expect)(byAcc['a-otax']).toBeUndefined();
    });
    (0, vitest_1.it)('uses CASH role when paymentModeSlug contains "cash"', async () => {
        const tx = fakeTx();
        await (0, postMoneyIn_1.postMoneyIn)(tx, {
            userId: 'u1',
            sourceType: 'BankTxnExplain',
            sourceId: 'b3',
            event: 'explained',
            date: new Date('2026-06-21'),
            total: '200',
            tax: '0',
            incomeAccountId: 'acc-income',
            paymentModeSlug: 'cash',
        });
        const data = tx.createCalls[0];
        const byAcc = Object.fromEntries(data.lines.create.map((l) => [l.accountId, l]));
        (0, vitest_1.expect)(byAcc['a-cash']).toMatchObject({ debit: '200.0000' });
        (0, vitest_1.expect)(byAcc['acc-income']).toMatchObject({ credit: '200.0000' });
    });
    (0, vitest_1.it)('no-ops when ledger not initialized', async () => {
        const tx = fakeTx({ initialized: false });
        await (0, postMoneyIn_1.postMoneyIn)(tx, {
            userId: 'u1',
            sourceType: 'BankTxnExplain',
            sourceId: 'b4',
            event: 'explained',
            date: new Date('2026-06-21'),
            total: '100',
            tax: '0',
            incomeAccountId: 'acc-income',
        });
        (0, vitest_1.expect)(tx.journalEntry.create).not.toHaveBeenCalled();
    });
});
//# sourceMappingURL=postMoneyIn.spec.js.map