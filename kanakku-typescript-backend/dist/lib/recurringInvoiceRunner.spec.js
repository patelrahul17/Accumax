"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const recurringInvoiceRunner_1 = require("./recurringInvoiceRunner");
(0, vitest_1.describe)('getNextRecurringDate', () => {
    const base = new Date('2026-01-01T00:00:00Z');
    (0, vitest_1.it)('day +1', () => {
        const out = (0, recurringInvoiceRunner_1.getNextRecurringDate)(base, {
            repeatEvery: 'day',
            customIntervalNumber: null,
            customIntervalType: null,
        });
        (0, vitest_1.expect)(out.toISOString().slice(0, 10)).toBe('2026-01-02');
    });
    (0, vitest_1.it)('week +1', () => {
        const out = (0, recurringInvoiceRunner_1.getNextRecurringDate)(base, {
            repeatEvery: 'week',
            customIntervalNumber: null,
            customIntervalType: null,
        });
        (0, vitest_1.expect)(out.toISOString().slice(0, 10)).toBe('2026-01-08');
    });
    (0, vitest_1.it)('month +1', () => {
        const out = (0, recurringInvoiceRunner_1.getNextRecurringDate)(base, {
            repeatEvery: 'month',
            customIntervalNumber: null,
            customIntervalType: null,
        });
        (0, vitest_1.expect)(out.toISOString().slice(0, 10)).toBe('2026-02-01');
    });
    (0, vitest_1.it)('year +1', () => {
        const out = (0, recurringInvoiceRunner_1.getNextRecurringDate)(base, {
            repeatEvery: 'year',
            customIntervalNumber: null,
            customIntervalType: null,
        });
        (0, vitest_1.expect)(out.toISOString().slice(0, 10)).toBe('2027-01-01');
    });
    (0, vitest_1.it)('custom every 3 weeks', () => {
        const out = (0, recurringInvoiceRunner_1.getNextRecurringDate)(base, {
            repeatEvery: 'custom',
            customIntervalNumber: 3,
            customIntervalType: 'week',
        });
        (0, vitest_1.expect)(out.toISOString().slice(0, 10)).toBe('2026-01-22');
    });
    (0, vitest_1.it)('custom every 6 months', () => {
        const out = (0, recurringInvoiceRunner_1.getNextRecurringDate)(base, {
            repeatEvery: 'custom',
            customIntervalNumber: 6,
            customIntervalType: 'month',
        });
        (0, vitest_1.expect)(out.toISOString().slice(0, 10)).toBe('2026-07-01');
    });
    (0, vitest_1.it)('falls back to month when repeatEvery is null', () => {
        const out = (0, recurringInvoiceRunner_1.getNextRecurringDate)(base, {
            repeatEvery: null,
            customIntervalNumber: null,
            customIntervalType: null,
        });
        (0, vitest_1.expect)(out.toISOString().slice(0, 10)).toBe('2026-02-01');
    });
});
//# sourceMappingURL=recurringInvoiceRunner.spec.js.map