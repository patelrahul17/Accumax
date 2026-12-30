"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const postingEngine_1 = require("./postingEngine");
const buildLines_1 = require("./buildLines");
function fakeTx(opts = {}) {
    const created = [];
    let findFirstCallCount = 0;
    return {
        created,
        ledgerAccountMapping: {
            findMany: vitest_1.vi.fn().mockResolvedValue(opts.mappings ?? [
                { roleKey: 'AR', accountId: 'acc-ar' },
                { roleKey: 'SALES_REVENUE', accountId: 'acc-rev' },
                { roleKey: 'OUTPUT_TAX', accountId: 'acc-tax' },
            ]),
        },
        journalEntry: {
            findFirst: vitest_1.vi.fn().mockImplementation(async () => {
                findFirstCallCount += 1;
                if (findFirstCallCount === 1)
                    return opts.existingEntry ?? null;
                return opts.secondFindFirst ?? null;
            }),
            create: opts.createError
                ? vitest_1.vi.fn().mockRejectedValueOnce(opts.createError).mockImplementation(async ({ data }) => {
                    created.push(data);
                    return { id: 'je-new', ...data };
                })
                : vitest_1.vi.fn().mockImplementation(async ({ data }) => {
                    created.push(data);
                    return { id: 'je-new', ...data };
                }),
        },
        accountingPeriod: {
            findFirst: vitest_1.vi.fn().mockResolvedValue(opts.lockedPeriod ? { id: 'p1', isLocked: true } : null),
        },
    };
}
const input = {
    userId: 'u1', sourceType: 'Invoice', sourceId: 'inv1', event: 'issued',
    date: new Date('2026-06-06'), currencyCode: 'INR',
    instructions: [
        { roleKey: 'AR', side: 'debit', amount: '118' },
        { roleKey: 'SALES_REVENUE', side: 'credit', amount: '100' },
        { roleKey: 'OUTPUT_TAX', side: 'credit', amount: '18', taxRoleKey: 'OUTPUT_TAX' },
    ],
};
(0, vitest_1.describe)('postingEngine.post', () => {
    (0, vitest_1.it)('creates a balanced journal entry with nested lines', async () => {
        const tx = fakeTx();
        const result = await (0, postingEngine_1.post)(tx, input);
        (0, vitest_1.expect)(tx.journalEntry.create).toHaveBeenCalledOnce();
        const data = tx.journalEntry.create.mock.calls[0][0].data;
        (0, vitest_1.expect)(data).toMatchObject({
            userId: 'u1', sourceType: 'Invoice', sourceId: 'inv1', event: 'issued',
            isSystemGenerated: true,
        });
        (0, vitest_1.expect)(data.lines.create).toHaveLength(3);
        (0, vitest_1.expect)(result.id).toBe('je-new');
    });
    (0, vitest_1.it)('is idempotent: returns existing entry, does not create', async () => {
        const tx = fakeTx({ existingEntry: { id: 'je-existing' } });
        const result = await (0, postingEngine_1.post)(tx, input);
        (0, vitest_1.expect)(result.id).toBe('je-existing');
        (0, vitest_1.expect)(tx.journalEntry.create).not.toHaveBeenCalled();
    });
    (0, vitest_1.it)('rejects posting into a locked period', async () => {
        const tx = fakeTx({ lockedPeriod: true });
        await (0, vitest_1.expect)((0, postingEngine_1.post)(tx, input)).rejects.toThrow(buildLines_1.LedgerError);
        (0, vitest_1.expect)(tx.journalEntry.create).not.toHaveBeenCalled();
    });
    (0, vitest_1.it)('rejects posting into a locked period with PeriodLockedError', async () => {
        const tx = fakeTx({ lockedPeriod: true });
        await (0, vitest_1.expect)((0, postingEngine_1.post)(tx, input)).rejects.toThrow(buildLines_1.PeriodLockedError);
    });
    (0, vitest_1.it)('propagates LedgerError when an unbalanced instruction set is given', async () => {
        const tx = fakeTx();
        await (0, vitest_1.expect)((0, postingEngine_1.post)(tx, {
            ...input,
            instructions: [
                { roleKey: 'AR', side: 'debit', amount: '100' },
                { roleKey: 'SALES_REVENUE', side: 'credit', amount: '90' },
            ],
        })).rejects.toThrow(buildLines_1.LedgerError);
    });
    (0, vitest_1.it)('handles race condition: P2002 unique violation falls back to existing entry', async () => {
        const tx = fakeTx({
            existingEntry: null,
            createError: { code: 'P2002' },
            secondFindFirst: { id: 'je-raced' },
        });
        const result = await (0, postingEngine_1.post)(tx, input);
        (0, vitest_1.expect)(result.id).toBe('je-raced');
        (0, vitest_1.expect)(tx.journalEntry.create).toHaveBeenCalledOnce();
        (0, vitest_1.expect)(tx.journalEntry.findFirst).toHaveBeenCalledTimes(2);
    });
    (0, vitest_1.it)('stamps costCenterId and projectId onto every created line when provided', async () => {
        const tx = fakeTx();
        await (0, postingEngine_1.post)(tx, {
            ...input,
            costCenterId: 'cc-1',
            projectId: 'proj-1',
        });
        const data = tx.journalEntry.create.mock.calls[0][0].data;
        (0, vitest_1.expect)(data.lines.create).toHaveLength(3);
        for (const line of data.lines.create) {
            (0, vitest_1.expect)(line.costCenterId).toBe('cc-1');
            (0, vitest_1.expect)(line.projectId).toBe('proj-1');
        }
    });
    (0, vitest_1.it)('does not add dimension keys to lines when dims are absent (zero-impact)', async () => {
        const tx = fakeTx();
        await (0, postingEngine_1.post)(tx, input);
        const data = tx.journalEntry.create.mock.calls[0][0].data;
        (0, vitest_1.expect)(data.lines.create).toHaveLength(3);
        for (const line of data.lines.create) {
            (0, vitest_1.expect)(line).not.toHaveProperty('costCenterId');
            (0, vitest_1.expect)(line).not.toHaveProperty('projectId');
        }
    });
    (0, vitest_1.it)('stamps null dimensions onto lines when explicitly nulled', async () => {
        const tx = fakeTx();
        await (0, postingEngine_1.post)(tx, {
            ...input,
            costCenterId: null,
            projectId: null,
        });
        const data = tx.journalEntry.create.mock.calls[0][0].data;
        for (const line of data.lines.create) {
            (0, vitest_1.expect)(line.costCenterId).toBeNull();
            (0, vitest_1.expect)(line.projectId).toBeNull();
        }
    });
});
function fakeTxForReverse(original, opts = {}) {
    const created = [];
    return {
        created,
        journalEntry: {
            findFirst: vitest_1.vi.fn().mockResolvedValue(original),
            create: vitest_1.vi.fn().mockImplementation(async ({ data }) => {
                created.push(data);
                return { id: 'je-rev', ...data };
            }),
        },
        accountingPeriod: {
            findFirst: vitest_1.vi.fn().mockResolvedValue(opts.lockedPeriod ? { id: 'p1', isLocked: true } : null),
        },
    };
}
(0, vitest_1.describe)('postingEngine.reverse', () => {
    const original = {
        id: 'je-1', userId: 'u1', entryDate: new Date('2026-06-06'),
        sourceType: 'Invoice', sourceId: 'inv1', event: 'issued',
        reversedById: null, reversals: [],
        lines: [
            { accountId: 'acc-ar', debit: '118.0000', credit: '0.0000', baseDebit: '118.0000', baseCredit: '0.0000', currencyCode: 'INR', exchangeRate: '1.00000000', taxRoleKey: null, description: null },
            { accountId: 'acc-rev', debit: '0.0000', credit: '100.0000', baseDebit: '0.0000', baseCredit: '100.0000', currencyCode: 'INR', exchangeRate: '1.00000000', taxRoleKey: null, description: null },
            { accountId: 'acc-tax', debit: '0.0000', credit: '18.0000', baseDebit: '0.0000', baseCredit: '18.0000', currencyCode: 'INR', exchangeRate: '1.00000000', taxRoleKey: 'OUTPUT_TAX', description: null },
        ],
    };
    (0, vitest_1.it)('creates a mirror entry with debits and credits swapped', async () => {
        const tx = fakeTxForReverse(original);
        const rev = await (0, postingEngine_1.reverse)(tx, 'je-1');
        (0, vitest_1.expect)(rev.id).toBe('je-rev');
        const data = tx.journalEntry.create.mock.calls[0][0].data;
        (0, vitest_1.expect)(data.event).toBe('issued.reversal');
        (0, vitest_1.expect)(data.reversedById).toBe('je-1');
        const arLine = data.lines.create.find((l) => l.accountId === 'acc-ar');
        (0, vitest_1.expect)(arLine).toMatchObject({ debit: '0.0000', credit: '118.0000', baseCredit: '118.0000' });
        const revLine = data.lines.create.find((l) => l.accountId === 'acc-rev');
        (0, vitest_1.expect)(revLine).toMatchObject({ debit: '100.0000', credit: '0.0000', baseDebit: '100.0000' });
    });
    (0, vitest_1.it)('throws if the entry already has a reversal (reversals back-relation)', async () => {
        const tx = fakeTxForReverse({ ...original, reversedById: null, reversals: [{ id: 'je-prev' }] });
        await (0, vitest_1.expect)((0, postingEngine_1.reverse)(tx, 'je-1')).rejects.toThrow(buildLines_1.LedgerError);
        (0, vitest_1.expect)(tx.journalEntry.create).not.toHaveBeenCalled();
    });
    (0, vitest_1.it)('throws if the entry is itself a reversal (has reversedById)', async () => {
        const tx = fakeTxForReverse({ ...original, reversedById: 'je-orig', reversals: [] });
        await (0, vitest_1.expect)((0, postingEngine_1.reverse)(tx, 'je-1')).rejects.toThrow(buildLines_1.LedgerError);
        (0, vitest_1.expect)(tx.journalEntry.create).not.toHaveBeenCalled();
    });
    (0, vitest_1.it)('throws if the entry does not exist', async () => {
        const tx = fakeTxForReverse(null);
        await (0, vitest_1.expect)((0, postingEngine_1.reverse)(tx, 'missing')).rejects.toThrow(buildLines_1.LedgerError);
    });
    (0, vitest_1.it)('throws if the entry date falls in a locked period', async () => {
        const tx = fakeTxForReverse(original, { lockedPeriod: true });
        await (0, vitest_1.expect)((0, postingEngine_1.reverse)(tx, 'je-1')).rejects.toThrow(buildLines_1.LedgerError);
        (0, vitest_1.expect)(tx.journalEntry.create).not.toHaveBeenCalled();
    });
});
//# sourceMappingURL=postingEngine.spec.js.map