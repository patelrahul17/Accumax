"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const gatedPost = vitest_1.vi.fn();
vitest_1.vi.mock('../ledger/ledgerPosting', () => ({ gatedPost: (...a) => gatedPost(...a) }));
vitest_1.vi.mock('../ledger/postingEngine', () => ({ reverse: vitest_1.vi.fn() }));
const payRunPosting_1 = require("./payRunPosting");
(0, vitest_1.describe)('postPayRunLineAccrual', () => {
    (0, vitest_1.it)('posts Dr wages(gross) / Cr net payable / Cr deductions payable', async () => {
        gatedPost.mockClear();
        await (0, payRunPosting_1.postPayRunLineAccrual)({}, {
            userId: 'u1', lineId: 'l1', date: new Date('2026-05-05'),
            gross: '1000', net: '800', deductions: '200',
            wagesAccountId: 'a-9230', netPayableAccountId: 'a-9260', deductionsPayableAccountId: 'a-9270',
        });
        const [, userId, , sourceType, sourceId, event, lines] = gatedPost.mock.calls[0];
        (0, vitest_1.expect)(userId).toBe('u1');
        (0, vitest_1.expect)(sourceType).toBe('PayRunLine');
        (0, vitest_1.expect)(sourceId).toBe('l1');
        (0, vitest_1.expect)(event).toBe('accrued');
        const byAcc = Object.fromEntries(lines.map((l) => [l.accountId, l]));
        (0, vitest_1.expect)(byAcc['a-9230']).toMatchObject({ side: 'debit', amount: '1000' });
        (0, vitest_1.expect)(byAcc['a-9260']).toMatchObject({ side: 'credit', amount: '800' });
        (0, vitest_1.expect)(byAcc['a-9270']).toMatchObject({ side: 'credit', amount: '200' });
    });
    (0, vitest_1.it)('omits the deductions leg when deductions are zero', async () => {
        gatedPost.mockClear();
        await (0, payRunPosting_1.postPayRunLineAccrual)({}, {
            userId: 'u1', lineId: 'l2', date: new Date('2026-05-05'),
            gross: '500', net: '500', deductions: '0',
            wagesAccountId: 'a-9230', netPayableAccountId: 'a-9260', deductionsPayableAccountId: 'a-9270',
        });
        const lines = gatedPost.mock.calls[0][6];
        (0, vitest_1.expect)(lines.map((l) => l.accountId)).toEqual(['a-9230', 'a-9260']);
    });
});
//# sourceMappingURL=payRunPosting.spec.js.map