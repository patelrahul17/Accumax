"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const ledgerPosting_1 = require("./ledgerPosting");
const buildLines_1 = require("./buildLines");
function statefulFakeTx() {
    const entries = [];
    let seq = 0;
    return {
        entries,
        companySettings: {
            findFirst: vitest_1.vi.fn().mockResolvedValue({
                ledgerInitialized: true,
                goLiveDate: new Date('2026-01-01'),
            }),
        },
        ledgerAccountMapping: {
            findMany: vitest_1.vi.fn().mockResolvedValue([
                { roleKey: 'BANK', accountId: 'a-bank' },
                { roleKey: 'CASH', accountId: 'a-cash' },
                { roleKey: 'INPUT_TAX', accountId: 'a-itax' },
            ]),
        },
        accountingPeriod: { findFirst: vitest_1.vi.fn().mockResolvedValue(null) },
        journalEntry: {
            findFirst: vitest_1.vi.fn().mockImplementation(async ({ where }) => {
                return (entries.find((e) => e.userId === where.userId &&
                    e.sourceType === where.sourceType &&
                    e.sourceId === where.sourceId &&
                    e.event === where.event &&
                    e.isDeleted === where.isDeleted) ?? null);
            }),
            create: vitest_1.vi.fn().mockImplementation(async ({ data }) => {
                seq += 1;
                const entry = { id: `je${seq}`, isDeleted: false, ...data };
                entries.push(entry);
                return entry;
            }),
            update: vitest_1.vi.fn().mockImplementation(async ({ where, data }) => {
                const entry = entries.find((e) => e.id === where.id);
                if (!entry)
                    throw new Error(`journal entry ${where.id} not found`);
                Object.assign(entry, data);
                return entry;
            }),
        },
    };
}
const expenseKey = { userId: 'u1', sourceType: 'Expense', sourceId: 'exp1', event: 'recorded' };
(0, vitest_1.describe)('editRepost: void -> post cycle (P0-1 regression)', () => {
    (0, vitest_1.it)('posting, then voidDocument, then post again creates a NEW live JE with the edited amounts; the old one is soft-deleted with a mangled event', async () => {
        const tx = statefulFakeTx();
        await (0, ledgerPosting_1.postExpense)(tx, {
            userId: 'u1', expenseId: 'exp1', date: new Date('2026-06-01'),
            total: '100', tax: '0', expenseAccountId: 'a-rent', sourceType: 'BANK',
        });
        (0, vitest_1.expect)(tx.entries).toHaveLength(1);
        const original = tx.entries[0];
        (0, vitest_1.expect)(original.isDeleted).toBe(false);
        await (0, ledgerPosting_1.voidDocument)(tx, expenseKey);
        (0, vitest_1.expect)(original.isDeleted).toBe(true);
        (0, vitest_1.expect)(original.event).toBe(`recorded.voided.${original.id}`);
        await (0, ledgerPosting_1.postExpense)(tx, {
            userId: 'u1', expenseId: 'exp1', date: new Date('2026-06-02'),
            total: '250', tax: '0', expenseAccountId: 'a-rent', sourceType: 'BANK',
        });
        const live = tx.entries.filter((e) => e.isDeleted === false);
        (0, vitest_1.expect)(live).toHaveLength(1);
        (0, vitest_1.expect)(live[0].id).not.toBe(original.id);
        const byAcc = Object.fromEntries(live[0].lines.create.map((l) => [l.accountId, l]));
        (0, vitest_1.expect)(byAcc['a-rent']).toMatchObject({ debit: '250.0000' });
        (0, vitest_1.expect)(byAcc['a-bank']).toMatchObject({ credit: '250.0000' });
    });
    (0, vitest_1.it)('two successive void+post cycles succeed (regression for the "already reversed" brick)', async () => {
        const tx = statefulFakeTx();
        await (0, ledgerPosting_1.postExpense)(tx, {
            userId: 'u1', expenseId: 'exp1', date: new Date('2026-06-01'),
            total: '100', tax: '0', expenseAccountId: 'a-rent', sourceType: 'BANK',
        });
        await (0, ledgerPosting_1.voidDocument)(tx, expenseKey);
        await (0, ledgerPosting_1.postExpense)(tx, {
            userId: 'u1', expenseId: 'exp1', date: new Date('2026-06-02'),
            total: '150', tax: '0', expenseAccountId: 'a-rent', sourceType: 'BANK',
        });
        await (0, ledgerPosting_1.voidDocument)(tx, expenseKey);
        await (0, ledgerPosting_1.postExpense)(tx, {
            userId: 'u1', expenseId: 'exp1', date: new Date('2026-06-03'),
            total: '175', tax: '0', expenseAccountId: 'a-rent', sourceType: 'BANK',
        });
        const live = tx.entries.filter((e) => e.isDeleted === false);
        (0, vitest_1.expect)(live).toHaveLength(1);
        const byAcc = Object.fromEntries(live[0].lines.create.map((l) => [l.accountId, l]));
        (0, vitest_1.expect)(byAcc['a-rent']).toMatchObject({ debit: '175.0000' });
        const voided = tx.entries.filter((e) => e.isDeleted === true);
        (0, vitest_1.expect)(voided).toHaveLength(2);
        for (const v of voided) {
            (0, vitest_1.expect)(v.event).toBe(`recorded.voided.${v.id}`);
        }
    });
});
(0, vitest_1.describe)('voidDocument: period-lock enforcement', () => {
    (0, vitest_1.it)('throws PeriodLockedError and does NOT soft-delete when the entry date is in a locked period', async () => {
        const tx = statefulFakeTx();
        await (0, ledgerPosting_1.postExpense)(tx, {
            userId: 'u1', expenseId: 'exp1', date: new Date('2026-03-15'),
            total: '100', tax: '0', expenseAccountId: 'a-rent', sourceType: 'BANK',
        });
        const je = tx.entries[0];
        (0, vitest_1.expect)(je.isDeleted).toBe(false);
        tx.accountingPeriod.findFirst.mockResolvedValue({ id: 'p1', isLocked: true });
        await (0, vitest_1.expect)((0, ledgerPosting_1.voidDocument)(tx, expenseKey)).rejects.toBeInstanceOf(buildLines_1.PeriodLockedError);
        (0, vitest_1.expect)(je.isDeleted).toBe(false);
        (0, vitest_1.expect)(je.event).toBe('recorded');
    });
    (0, vitest_1.it)('proceeds normally when the entry date is NOT in any locked period', async () => {
        const tx = statefulFakeTx();
        await (0, ledgerPosting_1.postExpense)(tx, {
            userId: 'u1', expenseId: 'exp1', date: new Date('2026-03-15'),
            total: '100', tax: '0', expenseAccountId: 'a-rent', sourceType: 'BANK',
        });
        await (0, ledgerPosting_1.voidDocument)(tx, expenseKey);
        (0, vitest_1.expect)(tx.entries[0].isDeleted).toBe(true);
        (0, vitest_1.expect)(tx.entries[0].event).toBe(`recorded.voided.${tx.entries[0].id}`);
    });
});
//# sourceMappingURL=editRepost.spec.js.map