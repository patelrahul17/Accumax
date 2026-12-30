"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
vitest_1.vi.mock('./autoMatch', () => ({ autoMatch: vitest_1.vi.fn() }));
const applyProposal_1 = require("./applyProposal");
const autoMatch_1 = require("./autoMatch");
const autoMatchMock = autoMatch_1.autoMatch;
function makeTx() {
    return {
        invoice: { findMany: vitest_1.vi.fn() },
        purchase: { findMany: vitest_1.vi.fn() },
        expense: { findMany: vitest_1.vi.fn() },
        bankTransaction: { update: vitest_1.vi.fn().mockResolvedValue({}) },
    };
}
const MANUAL_UNEXPLAINED = {
    id: 'btx-1',
    type: 'DEPOSIT',
    amount: 100,
    relatedType: 'MANUAL',
    explainStatus: 'UNEXPLAINED',
};
(0, vitest_1.beforeEach)(() => autoMatchMock.mockReset());
(0, vitest_1.describe)('applyAutoMatch — durable write + auto-post signal', () => {
    (0, vitest_1.it)('AUTO + eligible → FOR_APPROVAL durable write AND autoPostEligible=true', async () => {
        autoMatchMock.mockResolvedValue({
            candidates: [],
            best: { transactionTypeKey: 'invoice_receipt', relatedType: 'INVOICE', relatedId: 'inv-1', score: 120, confidence: 'AUTO', autoPostEligible: true },
        });
        const tx = makeTx();
        const res = await (0, applyProposal_1.applyAutoMatch)(tx, MANUAL_UNEXPLAINED, 'user-1');
        (0, vitest_1.expect)(tx.bankTransaction.update).toHaveBeenCalledTimes(1);
        (0, vitest_1.expect)(tx.bankTransaction.update).toHaveBeenCalledWith(vitest_1.expect.objectContaining({ data: vitest_1.expect.objectContaining({ explainStatus: 'FOR_APPROVAL' }) }));
        (0, vitest_1.expect)(res.status).toBe('FOR_APPROVAL');
        (0, vitest_1.expect)(res.autoPostEligible).toBe(true);
    });
    (0, vitest_1.it)('AUTO but NOT eligible (weak single signal) → FOR_APPROVAL, autoPostEligible=false', async () => {
        autoMatchMock.mockResolvedValue({
            candidates: [],
            best: { transactionTypeKey: 'invoice_receipt', relatedType: 'INVOICE', relatedId: 'inv-2', score: 90, confidence: 'AUTO', autoPostEligible: false },
        });
        const tx = makeTx();
        const res = await (0, applyProposal_1.applyAutoMatch)(tx, MANUAL_UNEXPLAINED, 'user-1');
        (0, vitest_1.expect)(res.status).toBe('FOR_APPROVAL');
        (0, vitest_1.expect)(res.autoPostEligible).toBe(false);
    });
    (0, vitest_1.it)('SUGGEST/no AUTO best → UNEXPLAINED, no write, autoPostEligible=false', async () => {
        autoMatchMock.mockResolvedValue({
            candidates: [],
            best: { transactionTypeKey: 'invoice_receipt', relatedId: 'inv-3', score: 60, confidence: 'SUGGEST', autoPostEligible: false },
        });
        const tx = makeTx();
        const res = await (0, applyProposal_1.applyAutoMatch)(tx, MANUAL_UNEXPLAINED, 'user-1');
        (0, vitest_1.expect)(tx.bankTransaction.update).not.toHaveBeenCalled();
        (0, vitest_1.expect)(res.status).toBe('UNEXPLAINED');
        (0, vitest_1.expect)(res.autoPostEligible).toBe(false);
    });
    (0, vitest_1.it)('guard: non-MANUAL / already-explained → untouched, autoPostEligible=false', async () => {
        const tx = makeTx();
        const res = await (0, applyProposal_1.applyAutoMatch)(tx, { ...MANUAL_UNEXPLAINED, explainStatus: 'EXPLAINED' }, 'user-1');
        (0, vitest_1.expect)(autoMatchMock).not.toHaveBeenCalled();
        (0, vitest_1.expect)(tx.bankTransaction.update).not.toHaveBeenCalled();
        (0, vitest_1.expect)(res.autoPostEligible).toBe(false);
    });
});
//# sourceMappingURL=applyProposal.spec.js.map