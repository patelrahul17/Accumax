"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const cutover_1 = require("./cutover");
const money_1 = require("./money");
const balanced = (lines) => {
    const d = (0, money_1.sumDecimals)(lines.filter((l) => l.side === 'debit').map((l) => (0, money_1.toDecimal)(l.amount)));
    const c = (0, money_1.sumDecimals)(lines.filter((l) => l.side === 'credit').map((l) => (0, money_1.toDecimal)(l.amount)));
    return d.equals(c);
};
(0, vitest_1.describe)('buildOpeningInstructions', () => {
    (0, vitest_1.it)('assets debit, liabilities credit, residual to OBE (positive equity → credit)', () => {
        const s = { bank: '1000', cash: '100', ar: '500', inventory: '400', ap: '300' };
        const lines = (0, cutover_1.buildOpeningInstructions)(s);
        const byRole = Object.fromEntries(lines.map((l) => [l.roleKey, l]));
        (0, vitest_1.expect)(byRole['BANK']).toMatchObject({ side: 'debit', amount: '1000' });
        (0, vitest_1.expect)(byRole['CASH']).toMatchObject({ side: 'debit', amount: '100' });
        (0, vitest_1.expect)(byRole['AR']).toMatchObject({ side: 'debit', amount: '500' });
        (0, vitest_1.expect)(byRole['INVENTORY']).toMatchObject({ side: 'debit', amount: '400' });
        (0, vitest_1.expect)(byRole['AP']).toMatchObject({ side: 'credit', amount: '300' });
        (0, vitest_1.expect)(byRole['OPENING_BALANCE_EQUITY']).toMatchObject({ side: 'credit', amount: '1700' });
        (0, vitest_1.expect)(balanced(lines)).toBe(true);
    });
    (0, vitest_1.it)('negative net equity → OBE on the debit side', () => {
        const s = { bank: '0', cash: '0', ar: '0', inventory: '0', ap: '500' };
        const lines = (0, cutover_1.buildOpeningInstructions)(s);
        const obe = lines.find((l) => l.roleKey === 'OPENING_BALANCE_EQUITY');
        (0, vitest_1.expect)(obe).toMatchObject({ side: 'debit', amount: '500' });
        (0, vitest_1.expect)(balanced(lines)).toBe(true);
    });
    (0, vitest_1.it)('omits zero-amount asset/liability lines', () => {
        const s = { bank: '100', cash: '0', ar: '0', inventory: '0', ap: '0' };
        const lines = (0, cutover_1.buildOpeningInstructions)(s);
        (0, vitest_1.expect)(lines.find((l) => l.roleKey === 'CASH')).toBeUndefined();
        (0, vitest_1.expect)(lines.find((l) => l.roleKey === 'AR')).toBeUndefined();
        (0, vitest_1.expect)(balanced(lines)).toBe(true);
    });
    (0, vitest_1.it)('all-zero summary yields no lines', () => {
        const lines = (0, cutover_1.buildOpeningInstructions)({ bank: '0', cash: '0', ar: '0', inventory: '0', ap: '0' });
        (0, vitest_1.expect)(lines).toHaveLength(0);
    });
});
const vitest_2 = require("vitest");
const cutover_2 = require("./cutover");
function fakeTx(opts = {}) {
    const createCalls = [];
    return {
        createCalls,
        companySettings: {
            findFirst: vitest_2.vi.fn().mockResolvedValue({
                id: 'cs1', ledgerInitialized: opts.initialized ?? false,
                functionalCurrency: 'INR', goLiveDate: new Date(opts.goLive ?? '2026-04-01'),
            }),
            update: vitest_2.vi.fn().mockResolvedValue({}),
        },
        bankDetail: { findMany: vitest_2.vi.fn().mockResolvedValue([{ id: 'b1', openingBalance: '1000', currentBalance: '1000', accountType: 'current' }]) },
        bankTransaction: { findFirst: vitest_2.vi.fn().mockResolvedValue(null) },
        pettyCash: { findFirst: vitest_2.vi.fn().mockResolvedValue({ id: 'pc1', openingBalance: '100', currentBalance: '100' }) },
        pettyCashTransaction: { findFirst: vitest_2.vi.fn().mockResolvedValue(null) },
        invoice: { findMany: vitest_2.vi.fn().mockResolvedValue([{ TotalAmount: '500', payments: [] }]) },
        purchase: { findMany: vitest_2.vi.fn().mockResolvedValue([{ totalAmount: '300', supplierPayments: [] }]) },
        creditNote: { findMany: vitest_2.vi.fn().mockResolvedValue([]) },
        inventory: { findMany: vitest_2.vi.fn().mockResolvedValue([{ quantityOnHand: '10', avgCost: '40' }]) },
        ledgerAccountMapping: { findMany: vitest_2.vi.fn().mockResolvedValue([
                { roleKey: 'BANK', accountId: 'a-bank' }, { roleKey: 'CASH', accountId: 'a-cash' },
                { roleKey: 'AR', accountId: 'a-ar' }, { roleKey: 'INVENTORY', accountId: 'a-inv' },
                { roleKey: 'AP', accountId: 'a-ap' }, { roleKey: 'OPENING_BALANCE_EQUITY', accountId: 'a-obe' },
            ]) },
        accountingPeriod: { findFirst: vitest_2.vi.fn().mockResolvedValue(null) },
        journalEntry: {
            findFirst: vitest_2.vi.fn().mockResolvedValue(opts.existingOpening ? { id: 'je-open' } : null),
            create: vitest_2.vi.fn().mockImplementation(async ({ data }) => { createCalls.push(data); return { id: 'je-open', ...data }; }),
        },
    };
}
(0, vitest_1.describe)('computeOpeningSummary', () => {
    (0, vitest_1.it)('aggregates bank, cash, AR, AP, inventory', async () => {
        const tx = fakeTx();
        const s = await (0, cutover_2.computeOpeningSummary)(tx, 'u1', new Date('2026-03-31'));
        (0, vitest_1.expect)(s.bank).toBe('1000');
        (0, vitest_1.expect)(s.cash).toBe('100');
        (0, vitest_1.expect)(s.ar).toBe('500');
        (0, vitest_1.expect)(s.ap).toBe('300');
        (0, vitest_1.expect)(s.inventory).toBe('400');
    });
});
(0, vitest_1.describe)('computeOpeningSummary — point-in-time as-of', () => {
    const asOf = new Date('2026-03-31T23:59:59.999Z');
    const le = (d, cutoff) => d.getTime() <= cutoff.getTime();
    (0, vitest_1.it)('a payment dated AFTER asOf is excluded → opening AR keeps the still-open invoice and opening bank excludes the post-asOf receipt', async () => {
        const tx = {
            bankDetail: { findMany: async () => [{ id: 'b1', openingBalance: '0', currentBalance: '500' }] },
            bankTransaction: {
                findFirst: async ({ where }) => {
                    const cutoff = where.transactionDate.lte;
                    const txns = [{ transactionDate: new Date('2026-04-05'), balanceAfter: '500' }];
                    const kept = txns.filter((t) => le(t.transactionDate, cutoff));
                    return kept.length ? { balanceAfter: kept[kept.length - 1].balanceAfter } : null;
                },
            },
            pettyCash: { findFirst: async () => null },
            pettyCashTransaction: { findFirst: async () => null },
            invoice: {
                findMany: async ({ select }) => {
                    const cutoff = select.payments.where.received_on.lte;
                    const all = [{ amount: '500', received_on: new Date('2026-04-05'), isVoided: false }];
                    const kept = all.filter((p) => !p.isVoided && le(p.received_on, cutoff));
                    return [{ TotalAmount: '500', payments: kept.map((p) => ({ amount: p.amount })) }];
                },
            },
            purchase: { findMany: async () => [] },
            creditNote: { findMany: async () => [] },
            inventory: { findMany: async () => [] },
        };
        const s = await (0, cutover_2.computeOpeningSummary)(tx, 'u1', asOf);
        (0, vitest_1.expect)(s.ar).toBe('500');
        (0, vitest_1.expect)(s.bank).toBe('0');
    });
    (0, vitest_1.it)('open (PENDING) credit notes dated ≤ asOf net against opening AR; cancelled and post-asOf CNs do not', async () => {
        const tx = {
            bankDetail: { findMany: async () => [] },
            bankTransaction: { findFirst: async () => null },
            pettyCash: { findFirst: async () => null },
            pettyCashTransaction: { findFirst: async () => null },
            invoice: { findMany: async () => [{ TotalAmount: '1000', payments: [] }] },
            purchase: { findMany: async () => [] },
            creditNote: {
                findMany: async ({ where }) => {
                    const cutoff = where.creditNoteDate.lte;
                    const all = [
                        { totalAmount: '300', status: 'PENDING', creditNoteDate: new Date('2026-03-01') },
                        { totalAmount: '100', status: 'PENDING', creditNoteDate: new Date('2026-04-10') },
                        { totalAmount: '50', status: 'CANCELLED', creditNoteDate: new Date('2026-03-01') },
                    ];
                    return all
                        .filter((c) => c.status === where.status && le(c.creditNoteDate, cutoff))
                        .map((c) => ({ totalAmount: c.totalAmount }));
                },
            },
            inventory: { findMany: async () => [] },
        };
        const s = await (0, cutover_2.computeOpeningSummary)(tx, 'u1', asOf);
        (0, vitest_1.expect)(s.ar).toBe('700');
    });
    (0, vitest_1.it)('AP uses supplier payments dated ≤ asOf only (a payment after asOf keeps the bill open)', async () => {
        const tx = {
            bankDetail: { findMany: async () => [] },
            bankTransaction: { findFirst: async () => null },
            pettyCash: { findFirst: async () => null },
            pettyCashTransaction: { findFirst: async () => null },
            invoice: { findMany: async () => [] },
            purchase: {
                findMany: async ({ select }) => {
                    const cutoff = select.supplierPayments.where.paymentDate.lte;
                    const all = [{ amount: '800', paymentDate: new Date('2026-04-09'), isVoided: false, isDeleted: false }];
                    const kept = all.filter((p) => !p.isVoided && !p.isDeleted && le(p.paymentDate, cutoff));
                    return [{ totalAmount: '800', supplierPayments: kept.map((p) => ({ amount: p.amount })) }];
                },
            },
            creditNote: { findMany: async () => [] },
            inventory: { findMany: async () => [] },
        };
        const s = await (0, cutover_2.computeOpeningSummary)(tx, 'u1', asOf);
        (0, vitest_1.expect)(s.ap).toBe('800');
    });
    (0, vitest_1.it)('bank as-of uses the latest running balance at/before asOf, not the current balance', async () => {
        const tx = {
            bankDetail: { findMany: async () => [{ id: 'b1', openingBalance: '0', currentBalance: '9999' }] },
            bankTransaction: {
                findFirst: async ({ where }) => {
                    const cutoff = where.transactionDate.lte;
                    const txns = [
                        { transactionDate: new Date('2026-02-10'), balanceAfter: '200' },
                        { transactionDate: new Date('2026-03-20'), balanceAfter: '350' },
                        { transactionDate: new Date('2026-04-15'), balanceAfter: '9999' },
                    ].filter((t) => le(t.transactionDate, cutoff));
                    return txns.length ? { balanceAfter: txns[txns.length - 1].balanceAfter } : null;
                },
            },
            pettyCash: { findFirst: async () => null },
            pettyCashTransaction: { findFirst: async () => null },
            invoice: { findMany: async () => [] },
            purchase: { findMany: async () => [] },
            creditNote: { findMany: async () => [] },
            inventory: { findMany: async () => [] },
        };
        const s = await (0, cutover_2.computeOpeningSummary)(tx, 'u1', asOf);
        (0, vitest_1.expect)(s.bank).toBe('350');
    });
});
(0, vitest_1.describe)('previewCutover', () => {
    (0, vitest_1.it)('returns the summary + draft lines + balanced flag, writes nothing', async () => {
        const tx = fakeTx();
        const r = await (0, cutover_2.previewCutover)(tx, 'u1');
        (0, vitest_1.expect)(r.balanced).toBe(true);
        (0, vitest_1.expect)(r.lines.length).toBeGreaterThan(0);
        (0, vitest_1.expect)(tx.journalEntry.create).not.toHaveBeenCalled();
    });
});
(0, vitest_1.describe)('commitCutover', () => {
    (0, vitest_1.it)('posts one opening entry dated goLive-1 and sets ledgerInitialized', async () => {
        const tx = fakeTx();
        await (0, cutover_2.commitCutover)(tx, 'u1');
        (0, vitest_1.expect)(tx.journalEntry.create).toHaveBeenCalledOnce();
        const data = tx.createCalls[0];
        (0, vitest_1.expect)(data).toMatchObject({ isOpeningBalance: true, sourceType: 'Cutover', event: 'opening' });
        (0, vitest_1.expect)(tx.companySettings.update).toHaveBeenCalledWith(vitest_1.expect.objectContaining({ data: vitest_1.expect.objectContaining({ ledgerInitialized: true }) }));
    });
    (0, vitest_1.it)('is idempotent: no new entry, but still ensures ledgerInitialized is true', async () => {
        const tx = fakeTx({ existingOpening: true });
        await (0, cutover_2.commitCutover)(tx, 'u1');
        (0, vitest_1.expect)(tx.journalEntry.create).not.toHaveBeenCalled();
        (0, vitest_1.expect)(tx.companySettings.update).toHaveBeenCalledWith(vitest_1.expect.objectContaining({ data: vitest_1.expect.objectContaining({ ledgerInitialized: true }) }));
    });
});
//# sourceMappingURL=cutover.spec.js.map