"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const client_1 = require("@prisma/client");
const cashFlowForecast_1 = require("./cashFlowForecast");
function monthDate(year, month, day = 15) {
    return new Date(Date.UTC(year, month - 1, day));
}
(0, vitest_1.describe)('forecastCashFlow', () => {
    const openingCash = '1000';
    const fromMonthIndex = new Date(Date.UTC(2024, 5, 1));
    (0, vitest_1.it)('produces exactly `months` buckets', () => {
        const result = (0, cashFlowForecast_1.forecastCashFlow)({
            openingCash,
            inflows: [],
            outflows: [],
            months: 3,
            fromMonthIndex,
        });
        (0, vitest_1.expect)(result.buckets).toHaveLength(3);
    });
    (0, vitest_1.it)('bucket monthStart values are first-of-month in UTC, starting fromMonthIndex', () => {
        const result = (0, cashFlowForecast_1.forecastCashFlow)({
            openingCash,
            inflows: [],
            outflows: [],
            months: 3,
            fromMonthIndex,
        });
        (0, vitest_1.expect)(result.buckets[0].monthStart.toISOString()).toBe('2024-06-01T00:00:00.000Z');
        (0, vitest_1.expect)(result.buckets[1].monthStart.toISOString()).toBe('2024-07-01T00:00:00.000Z');
        (0, vitest_1.expect)(result.buckets[2].monthStart.toISOString()).toBe('2024-08-01T00:00:00.000Z');
    });
    (0, vitest_1.it)('all-zero with no inflows/outflows; running cash stays at openingCash each month', () => {
        const result = (0, cashFlowForecast_1.forecastCashFlow)({
            openingCash: '500',
            inflows: [],
            outflows: [],
            months: 2,
            fromMonthIndex,
        });
        (0, vitest_1.expect)(result.buckets[0].inflow).toBe('0.0000');
        (0, vitest_1.expect)(result.buckets[0].outflow).toBe('0.0000');
        (0, vitest_1.expect)(result.buckets[0].net).toBe('0.0000');
        (0, vitest_1.expect)(result.buckets[0].runningCash).toBe('500.0000');
        (0, vitest_1.expect)(result.buckets[1].runningCash).toBe('500.0000');
    });
    (0, vitest_1.it)('inflow in month 2 adds to runningCash correctly', () => {
        const result = (0, cashFlowForecast_1.forecastCashFlow)({
            openingCash: '1000',
            inflows: [{ date: monthDate(2024, 7), amount: '300' }],
            outflows: [],
            months: 3,
            fromMonthIndex,
        });
        (0, vitest_1.expect)(result.buckets[0].runningCash).toBe('1000.0000');
        (0, vitest_1.expect)(result.buckets[1].inflow).toBe('300.0000');
        (0, vitest_1.expect)(result.buckets[1].net).toBe('300.0000');
        (0, vitest_1.expect)(result.buckets[1].runningCash).toBe('1300.0000');
        (0, vitest_1.expect)(result.buckets[2].runningCash).toBe('1300.0000');
    });
    (0, vitest_1.it)('outflow in month 1 reduces runningCash', () => {
        const result = (0, cashFlowForecast_1.forecastCashFlow)({
            openingCash: '1000',
            inflows: [],
            outflows: [{ date: monthDate(2024, 6), amount: '200' }],
            months: 2,
            fromMonthIndex,
        });
        (0, vitest_1.expect)(result.buckets[0].outflow).toBe('200.0000');
        (0, vitest_1.expect)(result.buckets[0].net).toBe('-200.0000');
        (0, vitest_1.expect)(result.buckets[0].runningCash).toBe('800.0000');
        (0, vitest_1.expect)(result.buckets[1].runningCash).toBe('800.0000');
    });
    (0, vitest_1.it)('3-month projection with one inflow + one outflow; running cash accumulates', () => {
        const result = (0, cashFlowForecast_1.forecastCashFlow)({
            openingCash: '1000',
            inflows: [{ date: monthDate(2024, 7), amount: '500' }],
            outflows: [{ date: monthDate(2024, 8), amount: '200' }],
            months: 3,
            fromMonthIndex,
        });
        (0, vitest_1.expect)(result.buckets[0].runningCash).toBe('1000.0000');
        (0, vitest_1.expect)(result.buckets[1].runningCash).toBe('1500.0000');
        (0, vitest_1.expect)(result.buckets[2].runningCash).toBe('1300.0000');
        (0, vitest_1.expect)(result.droppedBeyondHorizon).toBe(0);
    });
    (0, vitest_1.it)('items before first bucket fold into month 1 (pre-window folding)', () => {
        const result = (0, cashFlowForecast_1.forecastCashFlow)({
            openingCash: '0',
            inflows: [{ date: monthDate(2024, 4), amount: '800' }],
            outflows: [],
            months: 3,
            fromMonthIndex,
        });
        (0, vitest_1.expect)(result.buckets[0].inflow).toBe('800.0000');
        (0, vitest_1.expect)(result.buckets[0].runningCash).toBe('800.0000');
    });
    (0, vitest_1.it)('items beyond horizon are dropped and counted', () => {
        const result = (0, cashFlowForecast_1.forecastCashFlow)({
            openingCash: '0',
            inflows: [{ date: monthDate(2024, 9), amount: '999' }],
            outflows: [],
            months: 3,
            fromMonthIndex,
        });
        (0, vitest_1.expect)(result.droppedBeyondHorizon).toBe(1);
        for (const b of result.buckets) {
            (0, vitest_1.expect)(b.inflow).toBe('0.0000');
        }
    });
    (0, vitest_1.it)('multiple items in same month are summed', () => {
        const result = (0, cashFlowForecast_1.forecastCashFlow)({
            openingCash: '0',
            inflows: [
                { date: monthDate(2024, 6, 5), amount: '100' },
                { date: monthDate(2024, 6, 20), amount: '200' },
            ],
            outflows: [],
            months: 1,
            fromMonthIndex,
        });
        (0, vitest_1.expect)(result.buckets[0].inflow).toBe('300.0000');
    });
    (0, vitest_1.it)('returns droppedBeyondHorizon=0 when all items are within horizon', () => {
        const result = (0, cashFlowForecast_1.forecastCashFlow)({
            openingCash: '0',
            inflows: [{ date: monthDate(2024, 6), amount: '50' }],
            outflows: [],
            months: 3,
            fromMonthIndex,
        });
        (0, vitest_1.expect)(result.droppedBeyondHorizon).toBe(0);
    });
    (0, vitest_1.it)('uses Prisma.Decimal for precise arithmetic', () => {
        const result = (0, cashFlowForecast_1.forecastCashFlow)({
            openingCash: '333.3333',
            inflows: [{ date: monthDate(2024, 6), amount: '666.6667' }],
            outflows: [],
            months: 1,
            fromMonthIndex,
        });
        (0, vitest_1.expect)(new client_1.Prisma.Decimal(result.buckets[0].runningCash).equals(new client_1.Prisma.Decimal('1000.0000'))).toBe(true);
    });
});
//# sourceMappingURL=cashFlowForecast.spec.js.map