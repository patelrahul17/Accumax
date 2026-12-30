"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const buildLines_1 = require("../lib/ledger/buildLines");
const companySettingsFindFirst = vitest_1.vi.fn(async (_a) => ({ bankAutoPostEnabled: true }));
let claimedIds = new Set();
const bankTransactionUpdateMany = vitest_1.vi.fn(async (args) => {
    const { where, data } = args;
    if (data.explainStatus === 'EXPLAINED') {
        if (where.explainStatus === 'FOR_APPROVAL' && !claimedIds.has(where.id)) {
            claimedIds.add(where.id);
            return { count: 1 };
        }
        return { count: 0 };
    }
    claimedIds.delete(where.id);
    return { count: 1 };
});
const bankTransactionFindFirst = vitest_1.vi.fn(async (_a) => ({
    id: 'txn-1',
    type: 'WITHDRAWAL',
    amount: 75,
    transactionDate: new Date('2026-06-20T00:00:00.000Z'),
    referenceNo: '',
    remarks: 'BRITISH GAS',
    relatedType: 'MANUAL',
    explainStatus: 'FOR_APPROVAL',
    proposedTransactionTypeKey: 'payment',
    proposedCategoryId: 'cat-utilities',
    proposedRelatedType: null,
    proposedRelatedId: null,
    transactionTypeKey: null,
    categoryId: null,
    payToUserId: null,
    userPaymentReason: null,
    explainedDescription: null,
}));
vitest_1.vi.mock('../lib/prisma', () => ({
    prisma: {
        bankTransaction: {
            findFirst: (a) => bankTransactionFindFirst(a),
            updateMany: (a) => bankTransactionUpdateMany(a),
        },
        companySettings: { findFirst: (a) => companySettingsFindFirst(a) },
    },
}));
const applyAutoMatchMock = vitest_1.vi.fn(async () => ({
    status: 'FOR_APPROVAL',
    candidates: [],
    best: { transactionTypeKey: 'payment', confidence: 'AUTO', autoPostEligible: true },
    autoPostEligible: true,
}));
vitest_1.vi.mock('../lib/moneyFlow/applyProposal', () => ({
    applyAutoMatch: (...args) => applyAutoMatchMock(...args),
}));
const explainAndPostMock = vitest_1.vi.fn(async (_input) => ({ bankTxnId: 'txn-1' }));
vitest_1.vi.mock('../lib/moneyFlow/explainPosting', () => ({
    explainAndPost: (input) => explainAndPostMock(input),
    ExplainError: class ExplainError extends Error {
    },
}));
const bankTransactionController_1 = require("./bankTransactionController");
function fakeReq() {
    return { params: { id: 'txn-1' }, body: {}, tenantId: 'tenant-1', user: 'tenant-1' };
}
function fakeRes() {
    const res = {
        statusCode: 200,
        body: undefined,
        status(code) { this.statusCode = code; return this; },
        json(payload) { this.body = payload; return this; },
    };
    return res;
}
(0, vitest_1.beforeEach)(() => {
    claimedIds = new Set();
    bankTransactionUpdateMany.mockClear();
    companySettingsFindFirst.mockReset();
    companySettingsFindFirst.mockResolvedValue({ bankAutoPostEnabled: true });
    bankTransactionFindFirst.mockClear();
    applyAutoMatchMock.mockReset();
    applyAutoMatchMock.mockResolvedValue({
        status: 'FOR_APPROVAL',
        candidates: [],
        best: { transactionTypeKey: 'payment', confidence: 'AUTO', autoPostEligible: true },
        autoPostEligible: true,
    });
    explainAndPostMock.mockReset();
    explainAndPostMock.mockResolvedValue({ bankTxnId: 'txn-1' });
});
(0, vitest_1.describe)('auto-post pass — toggle gating', () => {
    (0, vitest_1.it)('(a) toggle OFF → AUTO stays queued, explainAndPost NOT called', async () => {
        companySettingsFindFirst.mockResolvedValue({ bankAutoPostEnabled: false });
        const res = fakeRes();
        await (0, bankTransactionController_1.analyse)(fakeReq(), res);
        (0, vitest_1.expect)(res.statusCode).toBe(200);
        (0, vitest_1.expect)(explainAndPostMock).not.toHaveBeenCalled();
    });
    (0, vitest_1.it)('(b) toggle ON + eligible → auto-posts via explainAndPost with the proposal type', async () => {
        const res = fakeRes();
        await (0, bankTransactionController_1.analyse)(fakeReq(), res);
        (0, vitest_1.expect)(explainAndPostMock).toHaveBeenCalledTimes(1);
        const input = explainAndPostMock.mock.calls[0][0];
        (0, vitest_1.expect)(input.transactionTypeKey).toBe('payment');
        (0, vitest_1.expect)(input.bankTxnId).toBe('txn-1');
    });
    (0, vitest_1.it)('(d) toggle ON but NOT eligible → not posted (pass never invoked)', async () => {
        applyAutoMatchMock.mockResolvedValue({
            status: 'FOR_APPROVAL',
            candidates: [],
            best: { transactionTypeKey: 'payment', confidence: 'AUTO', autoPostEligible: false },
            autoPostEligible: false,
        });
        const res = fakeRes();
        await (0, bankTransactionController_1.analyse)(fakeReq(), res);
        (0, vitest_1.expect)(explainAndPostMock).not.toHaveBeenCalled();
        (0, vitest_1.expect)(companySettingsFindFirst).not.toHaveBeenCalled();
    });
});
(0, vitest_1.describe)('auto-post pass — safe fallback (never throws, leaves FOR_APPROVAL)', () => {
    (0, vitest_1.it)('(c) PeriodLockedError → falls back to queue, no throw, 200', async () => {
        explainAndPostMock.mockRejectedValue(new buildLines_1.PeriodLockedError('Accounting period is locked for 2026-06-20'));
        const res = fakeRes();
        await (0, vitest_1.expect)((0, bankTransactionController_1.analyse)(fakeReq(), res)).resolves.toBeUndefined();
        (0, vitest_1.expect)(res.statusCode).toBe(200);
        (0, vitest_1.expect)(explainAndPostMock).toHaveBeenCalledTimes(1);
    });
    (0, vitest_1.it)('(f) any posting error → falls back to queue, no throw, 200', async () => {
        explainAndPostMock.mockRejectedValue(new Error('boom'));
        const res = fakeRes();
        await (0, vitest_1.expect)((0, bankTransactionController_1.analyse)(fakeReq(), res)).resolves.toBeUndefined();
        (0, vitest_1.expect)(res.statusCode).toBe(200);
        (0, vitest_1.expect)(explainAndPostMock).toHaveBeenCalledTimes(1);
    });
    (0, vitest_1.it)('pass-level failure (settings read throws) never 500s — analyse still 200', async () => {
        companySettingsFindFirst.mockRejectedValue(new Error('db down'));
        const res = fakeRes();
        await (0, vitest_1.expect)((0, bankTransactionController_1.analyse)(fakeReq(), res)).resolves.toBeUndefined();
        (0, vitest_1.expect)(res.statusCode).toBe(200);
        (0, vitest_1.expect)(explainAndPostMock).not.toHaveBeenCalled();
    });
});
(0, vitest_1.describe)('auto-post pass — atomic claim (double-post TOCTOU)', () => {
    (0, vitest_1.it)('two passes on the same row → exactly one posts, the other no-ops', async () => {
        const res1 = fakeRes();
        const res2 = fakeRes();
        await (0, bankTransactionController_1.analyse)(fakeReq(), res1);
        await (0, bankTransactionController_1.analyse)(fakeReq(), res2);
        (0, vitest_1.expect)(explainAndPostMock).toHaveBeenCalledTimes(1);
        const claimCalls = bankTransactionUpdateMany.mock.calls.filter((c) => c[0].data.explainStatus === 'EXPLAINED');
        (0, vitest_1.expect)(claimCalls.length).toBe(2);
    });
});
//# sourceMappingURL=bankAutoPost.spec.js.map