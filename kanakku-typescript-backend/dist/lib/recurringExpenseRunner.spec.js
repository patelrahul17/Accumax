"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const recurringInvoiceRunner_1 = require("./recurringInvoiceRunner");
(0, vitest_1.describe)('recurringExpenseRunner', () => {
    (0, vitest_1.it)('uses shared getNextRecurringDate for monthly cadence', () => {
        const base = new Date('2026-01-15T00:00:00Z');
        const next = (0, recurringInvoiceRunner_1.getNextRecurringDate)(base, { repeatEvery: 'month', customIntervalNumber: null, customIntervalType: null });
        (0, vitest_1.expect)(next.toISOString().slice(0, 10)).toBe('2026-02-15');
    });
});
//# sourceMappingURL=recurringExpenseRunner.spec.js.map