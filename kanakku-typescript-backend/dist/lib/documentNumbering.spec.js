"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const documentNumbering_1 = require("./documentNumbering");
function p2002(field) {
    const err = new Error('Unique constraint failed');
    err.code = 'P2002';
    err.meta = { target: [field] };
    return err;
}
(0, vitest_1.describe)('nextDocumentNumber', () => {
    (0, vitest_1.it)('returns the tenant-scoped candidate when it is free install-wide', async () => {
        const findFirst = vitest_1.vi.fn();
        findFirst
            .mockResolvedValueOnce({ debitNoteId: 'DN-000004' })
            .mockResolvedValueOnce(null);
        const model = { findFirst };
        const result = await (0, documentNumbering_1.nextDocumentNumber)({
            model,
            field: 'debitNoteId',
            prefix: 'DN-',
            tenantWhere: { userId: 'tenant-1' },
        });
        (0, vitest_1.expect)(result).toBe('DN-000005');
        (0, vitest_1.expect)(findFirst).toHaveBeenCalledTimes(2);
        (0, vitest_1.expect)(findFirst).toHaveBeenNthCalledWith(1, {
            where: { debitNoteId: { not: null }, userId: 'tenant-1' },
            orderBy: { createdAt: 'desc' },
            select: { debitNoteId: true },
        });
        (0, vitest_1.expect)(findFirst).toHaveBeenNthCalledWith(2, {
            where: { debitNoteId: 'DN-000005' },
            select: { id: true },
        });
    });
    (0, vitest_1.it)('starts a fresh tenant at 000001 when it has no prior rows', async () => {
        const findFirst = vitest_1.vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce(null);
        const model = { findFirst };
        const result = await (0, documentNumbering_1.nextDocumentNumber)({
            model,
            field: 'paymentId',
            prefix: 'PAY-',
            tenantWhere: { purchase: { userId: 'tenant-1' } },
        });
        (0, vitest_1.expect)(result).toBe('PAY-000001');
    });
    (0, vitest_1.it)('falls back to the install-wide highest + 1 when the tenant candidate clashes', async () => {
        const findFirst = vitest_1.vi.fn();
        findFirst
            .mockResolvedValueOnce(null)
            .mockResolvedValueOnce({ id: 'other-tenant-row' })
            .mockResolvedValueOnce({ purchaseId: 'PUR-000042' });
        const model = { findFirst };
        const result = await (0, documentNumbering_1.nextDocumentNumber)({
            model,
            field: 'purchaseId',
            prefix: 'PUR-',
            tenantWhere: { userId: 'tenant-1' },
        });
        (0, vitest_1.expect)(result).toBe('PUR-000043');
        (0, vitest_1.expect)(findFirst).toHaveBeenNthCalledWith(3, {
            where: { purchaseId: { not: null } },
            orderBy: { purchaseId: 'desc' },
            select: { purchaseId: true },
        });
    });
    (0, vitest_1.it)('respects a custom width and prefix', async () => {
        const findFirst = vitest_1.vi.fn().mockResolvedValueOnce({ creditNoteNumber: 'CN-7' }).mockResolvedValueOnce(null);
        const model = { findFirst };
        const result = await (0, documentNumbering_1.nextDocumentNumber)({
            model,
            field: 'creditNoteNumber',
            prefix: 'CN-',
            width: 3,
            tenantWhere: { userId: 'tenant-1' },
        });
        (0, vitest_1.expect)(result).toBe('CN-008');
    });
});
(0, vitest_1.describe)('isNumberFieldConflict', () => {
    (0, vitest_1.it)('matches a P2002 whose meta.target names the field', () => {
        (0, vitest_1.expect)((0, documentNumbering_1.isNumberFieldConflict)(p2002('debitNoteId'), 'debitNoteId')).toBe(true);
    });
    (0, vitest_1.it)('matches case-insensitively and against a string target', () => {
        const err = { code: 'P2002', meta: { target: 'DebitNote_debitNoteId_key' } };
        (0, vitest_1.expect)((0, documentNumbering_1.isNumberFieldConflict)(err, 'debitNoteId')).toBe(true);
    });
    (0, vitest_1.it)('does not match a P2002 on a different field', () => {
        (0, vitest_1.expect)((0, documentNumbering_1.isNumberFieldConflict)(p2002('email'), 'debitNoteId')).toBe(false);
    });
    (0, vitest_1.it)('does not match a non-P2002 error', () => {
        (0, vitest_1.expect)((0, documentNumbering_1.isNumberFieldConflict)(new Error('boom'), 'debitNoteId')).toBe(false);
    });
    (0, vitest_1.it)('does not match null/undefined/non-object values', () => {
        (0, vitest_1.expect)((0, documentNumbering_1.isNumberFieldConflict)(null, 'debitNoteId')).toBe(false);
        (0, vitest_1.expect)((0, documentNumbering_1.isNumberFieldConflict)(undefined, 'debitNoteId')).toBe(false);
        (0, vitest_1.expect)((0, documentNumbering_1.isNumberFieldConflict)('nope', 'debitNoteId')).toBe(false);
    });
    (0, vitest_1.it)('conservatively matches a P2002 whose target it cannot inspect', () => {
        (0, vitest_1.expect)((0, documentNumbering_1.isNumberFieldConflict)({ code: 'P2002' }, 'debitNoteId')).toBe(true);
    });
});
(0, vitest_1.describe)('withDocumentNumberRetry', () => {
    (0, vitest_1.it)('returns the result on first success without retrying', async () => {
        const attempt = vitest_1.vi.fn().mockResolvedValue('DN-000001');
        const result = await (0, documentNumbering_1.withDocumentNumberRetry)('debitNoteId', attempt);
        (0, vitest_1.expect)(result).toBe('DN-000001');
        (0, vitest_1.expect)(attempt).toHaveBeenCalledTimes(1);
    });
    (0, vitest_1.it)('retries the whole attempt on a matching P2002 and returns the eventual success', async () => {
        const attempt = vitest_1.vi
            .fn()
            .mockRejectedValueOnce(p2002('debitNoteId'))
            .mockResolvedValueOnce('DN-000002');
        const result = await (0, documentNumbering_1.withDocumentNumberRetry)('debitNoteId', attempt);
        (0, vitest_1.expect)(result).toBe('DN-000002');
        (0, vitest_1.expect)(attempt).toHaveBeenCalledTimes(2);
    });
    (0, vitest_1.it)('gives up after MAX_NUMBER_RETRIES attempts and rethrows the last error', async () => {
        const err = p2002('debitNoteId');
        const attempt = vitest_1.vi.fn().mockRejectedValue(err);
        await (0, vitest_1.expect)((0, documentNumbering_1.withDocumentNumberRetry)('debitNoteId', attempt)).rejects.toBe(err);
        (0, vitest_1.expect)(attempt).toHaveBeenCalledTimes(documentNumbering_1.MAX_NUMBER_RETRIES);
    });
    (0, vitest_1.it)('does not retry — and rethrows immediately — on an unrelated error', async () => {
        const err = new Error('Purchase Order not found');
        const attempt = vitest_1.vi.fn().mockRejectedValue(err);
        await (0, vitest_1.expect)((0, documentNumbering_1.withDocumentNumberRetry)('purchaseId', attempt)).rejects.toBe(err);
        (0, vitest_1.expect)(attempt).toHaveBeenCalledTimes(1);
    });
    (0, vitest_1.it)('does not retry — and rethrows immediately — on a P2002 for a different field', async () => {
        const err = p2002('email');
        const attempt = vitest_1.vi.fn().mockRejectedValue(err);
        await (0, vitest_1.expect)((0, documentNumbering_1.withDocumentNumberRetry)('debitNoteId', attempt)).rejects.toBe(err);
        (0, vitest_1.expect)(attempt).toHaveBeenCalledTimes(1);
    });
});
(0, vitest_1.describe)('handleNumberConflict', () => {
    function fakeRes() {
        return {
            status: vitest_1.vi.fn().mockReturnThis(),
            json: vitest_1.vi.fn().mockReturnThis(),
        };
    }
    (0, vitest_1.it)('sends a 409 and returns true for a matching P2002', () => {
        const res = fakeRes();
        const handled = (0, documentNumbering_1.handleNumberConflict)(res, p2002('paymentId'), 'paymentId');
        (0, vitest_1.expect)(handled).toBe(true);
        (0, vitest_1.expect)(res.status).toHaveBeenCalledWith(409);
        (0, vitest_1.expect)(res.json).toHaveBeenCalledWith(vitest_1.expect.objectContaining({ success: false, message: vitest_1.expect.stringContaining('unique document number') }));
    });
    (0, vitest_1.it)('returns false and sends nothing for an unrelated error', () => {
        const res = fakeRes();
        const handled = (0, documentNumbering_1.handleNumberConflict)(res, new Error('boom'), 'paymentId');
        (0, vitest_1.expect)(handled).toBe(false);
        (0, vitest_1.expect)(res.status).not.toHaveBeenCalled();
        (0, vitest_1.expect)(res.json).not.toHaveBeenCalled();
    });
});
//# sourceMappingURL=documentNumbering.spec.js.map