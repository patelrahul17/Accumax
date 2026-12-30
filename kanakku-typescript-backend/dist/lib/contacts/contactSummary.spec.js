"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const contactSummary_1 = require("./contactSummary");
(0, vitest_1.describe)('buildContactSummary', () => {
    (0, vitest_1.it)('buckets 12 trailing months and computes balances', () => {
        const now = new Date('2026-06-15T00:00:00Z');
        const res = (0, contactSummary_1.buildContactSummary)([
            { date: new Date('2026-06-01'), received: 1000, paid: 0 },
            { date: new Date('2026-05-01'), received: 0, paid: 300 },
            { date: new Date('2025-01-01'), received: 999, paid: 0 },
        ], now);
        (0, vitest_1.expect)(res.months).toHaveLength(12);
        (0, vitest_1.expect)(res.months[11]).toMatchObject({ label: '2026-06', received: 1000, paid: 0 });
        (0, vitest_1.expect)(res.months[10]).toMatchObject({ label: '2026-05', received: 0, paid: 300 });
        (0, vitest_1.expect)(res.totalReceived).toBe(1000);
        (0, vitest_1.expect)(res.totalPaid).toBe(300);
        (0, vitest_1.expect)(res.balance).toBe(700);
        (0, vitest_1.expect)(res.theyOwe).toBe(700);
        (0, vitest_1.expect)(res.youOwe).toBe(0);
    });
    (0, vitest_1.it)('youOwe when paid exceeds received', () => {
        const now = new Date('2026-06-15T00:00:00Z');
        const res = (0, contactSummary_1.buildContactSummary)([{ date: new Date('2026-06-01'), received: 0, paid: 500 }], now);
        (0, vitest_1.expect)(res.balance).toBe(-500);
        (0, vitest_1.expect)(res.theyOwe).toBe(0);
        (0, vitest_1.expect)(res.youOwe).toBe(500);
    });
});
//# sourceMappingURL=contactSummary.spec.js.map