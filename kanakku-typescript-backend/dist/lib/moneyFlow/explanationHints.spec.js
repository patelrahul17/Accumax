"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const explanationHints_1 = require("./explanationHints");
function makeTx(overrides) {
    return {
        explanationHint: {
            upsert: overrides?.upsert ?? vitest_1.vi.fn().mockResolvedValue(undefined),
            findUnique: overrides?.findUnique ?? vitest_1.vi.fn().mockResolvedValue(null),
        },
    };
}
(0, vitest_1.describe)('normalisePayeeKey', () => {
    (0, vitest_1.it)('lowercases and trims', () => {
        (0, vitest_1.expect)((0, explanationHints_1.normalisePayeeKey)('  AMAZON  ')).toBe('amazon');
    });
    (0, vitest_1.it)('strips leading/trailing punctuation', () => {
        (0, vitest_1.expect)((0, explanationHints_1.normalisePayeeKey)('!! Amazon !!')).toBe('amazon');
    });
    (0, vitest_1.it)('strips internal punctuation', () => {
        (0, vitest_1.expect)((0, explanationHints_1.normalisePayeeKey)('Amazon.com, Inc.')).toBe('amazoncom inc');
    });
    (0, vitest_1.it)('collapses multiple internal spaces to one', () => {
        (0, vitest_1.expect)((0, explanationHints_1.normalisePayeeKey)('Acme   Corp')).toBe('acme corp');
    });
    (0, vitest_1.it)('handles mixed punctuation + whitespace', () => {
        (0, vitest_1.expect)((0, explanationHints_1.normalisePayeeKey)('  BP   Fuel  --  London  ')).toBe('bp fuel london');
    });
    (0, vitest_1.it)('returns empty string for null', () => {
        (0, vitest_1.expect)((0, explanationHints_1.normalisePayeeKey)(null)).toBe('');
    });
    (0, vitest_1.it)('returns empty string for undefined', () => {
        (0, vitest_1.expect)((0, explanationHints_1.normalisePayeeKey)(undefined)).toBe('');
    });
    (0, vitest_1.it)('returns empty string for blank string', () => {
        (0, vitest_1.expect)((0, explanationHints_1.normalisePayeeKey)('   ')).toBe('');
    });
    (0, vitest_1.it)('returns empty string for punctuation-only string', () => {
        (0, vitest_1.expect)((0, explanationHints_1.normalisePayeeKey)('...')).toBe('');
    });
    (0, vitest_1.it)('handles alphanumeric payees with numbers', () => {
        (0, vitest_1.expect)((0, explanationHints_1.normalisePayeeKey)('Shell 7-Eleven #42')).toBe('shell 7eleven 42');
    });
});
(0, vitest_1.describe)('recordHint', () => {
    (0, vitest_1.it)('is a no-op when payee normalises to empty string', async () => {
        const tx = makeTx();
        await (0, explanationHints_1.recordHint)(tx, {
            userId: 'u1',
            payee: '   ',
            transactionTypeKey: 'EXPENSE',
        });
        (0, vitest_1.expect)(tx.explanationHint.upsert).not.toHaveBeenCalled();
    });
    (0, vitest_1.it)('is a no-op when payee is null', async () => {
        const tx = makeTx();
        await (0, explanationHints_1.recordHint)(tx, {
            userId: 'u1',
            payee: null,
            transactionTypeKey: 'EXPENSE',
        });
        (0, vitest_1.expect)(tx.explanationHint.upsert).not.toHaveBeenCalled();
    });
    (0, vitest_1.it)('calls upsert with the normalised payeeKey', async () => {
        const tx = makeTx();
        await (0, explanationHints_1.recordHint)(tx, {
            userId: 'u1',
            payee: '  Amazon.com  ',
            transactionTypeKey: 'EXPENSE',
            categoryId: 'cat-1',
        });
        (0, vitest_1.expect)(tx.explanationHint.upsert).toHaveBeenCalledOnce();
        const call = tx.explanationHint.upsert.mock.calls[0][0];
        (0, vitest_1.expect)(call.where).toEqual({ userId_payeeKey: { userId: 'u1', payeeKey: 'amazoncom' } });
    });
    (0, vitest_1.it)('sets hitCount to 1 and records correct fields on insert', async () => {
        const tx = makeTx();
        await (0, explanationHints_1.recordHint)(tx, {
            userId: 'u1',
            payee: 'Shell',
            transactionTypeKey: 'EXPENSE',
            categoryId: 'cat-fuel',
            payToUserId: null,
        });
        const call = tx.explanationHint.upsert.mock.calls[0][0];
        (0, vitest_1.expect)(call.create).toMatchObject({
            userId: 'u1',
            payeeKey: 'shell',
            transactionTypeKey: 'EXPENSE',
            categoryId: 'cat-fuel',
            payToUserId: null,
            hitCount: 1,
        });
        (0, vitest_1.expect)(call.create.lastUsedAt).toBeInstanceOf(Date);
    });
    (0, vitest_1.it)('increments hitCount and bumps lastUsedAt on conflict', async () => {
        const tx = makeTx();
        await (0, explanationHints_1.recordHint)(tx, {
            userId: 'u1',
            payee: 'Shell',
            transactionTypeKey: 'EXPENSE',
            categoryId: 'cat-fuel',
        });
        const call = tx.explanationHint.upsert.mock.calls[0][0];
        (0, vitest_1.expect)(call.update).toMatchObject({
            transactionTypeKey: 'EXPENSE',
            categoryId: 'cat-fuel',
        });
        (0, vitest_1.expect)(call.update.hitCount).toEqual({ increment: 1 });
        (0, vitest_1.expect)(call.update.lastUsedAt).toBeInstanceOf(Date);
    });
    (0, vitest_1.it)('passes payToUserId correctly', async () => {
        const tx = makeTx();
        await (0, explanationHints_1.recordHint)(tx, {
            userId: 'u1',
            payee: 'Owner',
            transactionTypeKey: 'OWNER_IN',
            payToUserId: 'user-99',
        });
        const call = tx.explanationHint.upsert.mock.calls[0][0];
        (0, vitest_1.expect)(call.create.payToUserId).toBe('user-99');
        (0, vitest_1.expect)(call.update.payToUserId).toBe('user-99');
    });
    (0, vitest_1.it)('defaults missing categoryId and payToUserId to null', async () => {
        const tx = makeTx();
        await (0, explanationHints_1.recordHint)(tx, {
            userId: 'u1',
            payee: 'Tesco',
            transactionTypeKey: 'EXPENSE',
        });
        const call = tx.explanationHint.upsert.mock.calls[0][0];
        (0, vitest_1.expect)(call.create.categoryId).toBeNull();
        (0, vitest_1.expect)(call.create.payToUserId).toBeNull();
        (0, vitest_1.expect)(call.update.categoryId).toBeNull();
        (0, vitest_1.expect)(call.update.payToUserId).toBeNull();
    });
});
(0, vitest_1.describe)('lookupHint', () => {
    (0, vitest_1.it)('returns null when payee normalises to empty string', async () => {
        const tx = makeTx();
        const result = await (0, explanationHints_1.lookupHint)(tx, 'u1', '   ');
        (0, vitest_1.expect)(result).toBeNull();
        (0, vitest_1.expect)(tx.explanationHint.findUnique).not.toHaveBeenCalled();
    });
    (0, vitest_1.it)('returns null when payee is null', async () => {
        const tx = makeTx();
        const result = await (0, explanationHints_1.lookupHint)(tx, 'u1', null);
        (0, vitest_1.expect)(result).toBeNull();
    });
    (0, vitest_1.it)('returns null when no hint found in DB', async () => {
        const tx = makeTx({ findUnique: vitest_1.vi.fn().mockResolvedValue(null) });
        const result = await (0, explanationHints_1.lookupHint)(tx, 'u1', 'Amazon');
        (0, vitest_1.expect)(result).toBeNull();
    });
    (0, vitest_1.it)('calls findUnique with normalised payeeKey', async () => {
        const tx = makeTx({ findUnique: vitest_1.vi.fn().mockResolvedValue(null) });
        await (0, explanationHints_1.lookupHint)(tx, 'u1', '  AMAZON  ');
        (0, vitest_1.expect)(tx.explanationHint.findUnique).toHaveBeenCalledWith({
            where: { userId_payeeKey: { userId: 'u1', payeeKey: 'amazon' } },
        });
    });
    (0, vitest_1.it)('returns the mapping fields when a hint is found', async () => {
        const stored = {
            id: 'h-1',
            userId: 'u1',
            payeeKey: 'amazon',
            transactionTypeKey: 'EXPENSE',
            categoryId: 'cat-1',
            payToUserId: null,
            hitCount: 3,
            lastUsedAt: new Date(),
            createdAt: new Date(),
            updatedAt: new Date(),
        };
        const tx = makeTx({ findUnique: vitest_1.vi.fn().mockResolvedValue(stored) });
        const result = await (0, explanationHints_1.lookupHint)(tx, 'u1', 'amazon');
        (0, vitest_1.expect)(result).toEqual({
            transactionTypeKey: 'EXPENSE',
            categoryId: 'cat-1',
            payToUserId: null,
        });
    });
    (0, vitest_1.it)('returns payToUserId when set', async () => {
        const stored = {
            id: 'h-2',
            userId: 'u1',
            payeeKey: 'owner',
            transactionTypeKey: 'OWNER_IN',
            categoryId: null,
            payToUserId: 'user-99',
            hitCount: 1,
            lastUsedAt: new Date(),
            createdAt: new Date(),
            updatedAt: new Date(),
        };
        const tx = makeTx({ findUnique: vitest_1.vi.fn().mockResolvedValue(stored) });
        const result = await (0, explanationHints_1.lookupHint)(tx, 'u1', 'Owner');
        (0, vitest_1.expect)(result).toEqual({
            transactionTypeKey: 'OWNER_IN',
            categoryId: null,
            payToUserId: 'user-99',
        });
    });
});
//# sourceMappingURL=explanationHints.spec.js.map