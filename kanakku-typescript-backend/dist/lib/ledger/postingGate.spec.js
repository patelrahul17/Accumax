"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const postingGate_1 = require("./postingGate");
const on = { ledgerInitialized: true, goLiveDate: new Date('2026-04-01') };
(0, vitest_1.describe)('shouldPost', () => {
    (0, vitest_1.it)('false when ledger not initialized', () => {
        (0, vitest_1.expect)((0, postingGate_1.shouldPost)({ ledgerInitialized: false, goLiveDate: new Date('2026-04-01') }, new Date('2026-06-01'))).toBe(false);
    });
    (0, vitest_1.it)('false when settings missing', () => {
        (0, vitest_1.expect)((0, postingGate_1.shouldPost)(null, new Date('2026-06-01'))).toBe(false);
    });
    (0, vitest_1.it)('false when goLiveDate missing', () => {
        (0, vitest_1.expect)((0, postingGate_1.shouldPost)({ ledgerInitialized: true, goLiveDate: null }, new Date('2026-06-01'))).toBe(false);
    });
    (0, vitest_1.it)('false when date is before goLiveDate', () => {
        (0, vitest_1.expect)((0, postingGate_1.shouldPost)(on, new Date('2026-03-31'))).toBe(false);
    });
    (0, vitest_1.it)('true when initialized and date on/after goLiveDate', () => {
        (0, vitest_1.expect)((0, postingGate_1.shouldPost)(on, new Date('2026-04-01'))).toBe(true);
        (0, vitest_1.expect)((0, postingGate_1.shouldPost)(on, new Date('2026-06-01'))).toBe(true);
    });
    (0, vitest_1.it)('true when txn is at midnight on the same calendar day as a daytime goLiveDate', () => {
        const goLive = new Date('2026-06-23T09:59:48Z');
        const txnDate = new Date('2026-06-23T00:00:00Z');
        const settings = { ledgerInitialized: true, goLiveDate: goLive };
        (0, vitest_1.expect)((0, postingGate_1.shouldPost)(settings, txnDate)).toBe(true);
    });
    (0, vitest_1.it)('false when txn is at midnight the day BEFORE a daytime goLiveDate', () => {
        const goLive = new Date('2026-06-23T09:59:48Z');
        const txnDate = new Date('2026-06-22T00:00:00Z');
        const settings = { ledgerInitialized: true, goLiveDate: goLive };
        (0, vitest_1.expect)((0, postingGate_1.shouldPost)(settings, txnDate)).toBe(false);
    });
});
//# sourceMappingURL=postingGate.spec.js.map