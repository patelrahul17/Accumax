"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const client_1 = require("@prisma/client");
const expenseFxGuard_1 = require("./expenseFxGuard");
const DATE = new Date('2026-06-01');
const USER = 'u-test';
function makeDb(opts) {
    const findManySpy = vitest_1.vi.fn().mockResolvedValue((opts.rateRows ?? []).map((r) => ({
        fromCurrency: r.fromCurrency,
        toCurrency: r.toCurrency,
        rate: new client_1.Prisma.Decimal(r.rate.toString()),
        asOfDate: r.asOfDate,
    })));
    const baseCurrencyCode = opts.baseCurrencyCode;
    return {
        currency: {
            findFirst: vitest_1.vi.fn().mockResolvedValue(baseCurrencyCode != null ? { code: baseCurrencyCode } : null),
        },
        exchangeRate: { findMany: findManySpy },
        findManySpy,
    };
}
function rateRow(from, to, rate, dateStr) {
    return {
        fromCurrency: from,
        toCurrency: to,
        rate: new client_1.Prisma.Decimal(rate),
        asOfDate: new Date(dateStr),
    };
}
(0, vitest_1.describe)('resolveExpenseFxRate — base-currency path', () => {
    (0, vitest_1.it)('returns rate:undefined when currencyCode is undefined', async () => {
        const db = makeDb({ baseCurrencyCode: 'INR' });
        const result = await (0, expenseFxGuard_1.resolveExpenseFxRate)(db, USER, undefined, undefined, DATE);
        (0, vitest_1.expect)(result).toEqual({ rate: undefined });
        (0, vitest_1.expect)(db.findManySpy).not.toHaveBeenCalled();
    });
    (0, vitest_1.it)('returns rate:undefined when currencyCode is empty string', async () => {
        const db = makeDb({ baseCurrencyCode: 'INR' });
        const result = await (0, expenseFxGuard_1.resolveExpenseFxRate)(db, USER, '', undefined, DATE);
        (0, vitest_1.expect)(result).toEqual({ rate: undefined });
        (0, vitest_1.expect)(db.findManySpy).not.toHaveBeenCalled();
    });
    (0, vitest_1.it)('returns rate:undefined when currencyCode equals the base currency', async () => {
        const db = makeDb({ baseCurrencyCode: 'INR' });
        const result = await (0, expenseFxGuard_1.resolveExpenseFxRate)(db, USER, 'INR', undefined, DATE);
        (0, vitest_1.expect)(result).toEqual({ rate: undefined });
        (0, vitest_1.expect)(db.findManySpy).not.toHaveBeenCalled();
    });
});
(0, vitest_1.describe)('resolveExpenseFxRate — explicit rate supplied', () => {
    (0, vitest_1.it)('returns the supplied rate without querying ExchangeRate table', async () => {
        const db = makeDb({ baseCurrencyCode: 'INR' });
        const supplied = new client_1.Prisma.Decimal('83.5');
        const result = await (0, expenseFxGuard_1.resolveExpenseFxRate)(db, USER, 'USD', supplied, DATE);
        (0, vitest_1.expect)(result.rate?.equals(supplied)).toBe(true);
        (0, vitest_1.expect)(result.error).toBeUndefined();
        (0, vitest_1.expect)(db.findManySpy).not.toHaveBeenCalled();
    });
    (0, vitest_1.it)('works when base currency row is missing (unconfigured tenant)', async () => {
        const db = makeDb({ baseCurrencyCode: null });
        const supplied = new client_1.Prisma.Decimal('90');
        const result = await (0, expenseFxGuard_1.resolveExpenseFxRate)(db, USER, 'EUR', supplied, DATE);
        (0, vitest_1.expect)(result.rate?.equals(supplied)).toBe(true);
        (0, vitest_1.expect)(db.findManySpy).not.toHaveBeenCalled();
    });
});
(0, vitest_1.describe)('resolveExpenseFxRate — loadRate hit', () => {
    (0, vitest_1.it)('returns the DB rate when no explicit rate is supplied', async () => {
        const db = makeDb({
            baseCurrencyCode: 'INR',
            rateRows: [rateRow('EUR', 'INR', '90.25', '2026-05-15')],
        });
        const result = await (0, expenseFxGuard_1.resolveExpenseFxRate)(db, USER, 'EUR', undefined, DATE);
        (0, vitest_1.expect)(result.error).toBeUndefined();
        (0, vitest_1.expect)(result.rate?.toString()).toBe('90.25');
        (0, vitest_1.expect)(db.findManySpy).toHaveBeenCalledWith(vitest_1.expect.objectContaining({
            where: vitest_1.expect.objectContaining({
                userId: USER,
                fromCurrency: 'EUR',
                toCurrency: 'INR',
            }),
        }));
    });
    (0, vitest_1.it)('uses "BASE" as toCurrency when no base currency is configured', async () => {
        const db = makeDb({
            baseCurrencyCode: null,
            rateRows: [rateRow('USD', 'BASE', '83', '2026-06-01')],
        });
        const result = await (0, expenseFxGuard_1.resolveExpenseFxRate)(db, USER, 'USD', undefined, DATE);
        (0, vitest_1.expect)(result.error).toBeUndefined();
        (0, vitest_1.expect)(result.rate?.toString()).toBe('83');
        (0, vitest_1.expect)(db.findManySpy).toHaveBeenCalledWith(vitest_1.expect.objectContaining({
            where: vitest_1.expect.objectContaining({ toCurrency: 'BASE' }),
        }));
    });
});
(0, vitest_1.describe)('resolveExpenseFxRate — loadRate miss (422)', () => {
    (0, vitest_1.it)('returns an error string when no rate row exists for the currency', async () => {
        const db = makeDb({ baseCurrencyCode: 'INR', rateRows: [] });
        const result = await (0, expenseFxGuard_1.resolveExpenseFxRate)(db, USER, 'GBP', undefined, DATE);
        (0, vitest_1.expect)(result.rate).toBeUndefined();
        (0, vitest_1.expect)(result.error).toMatch(/GBP/);
        (0, vitest_1.expect)(result.error).toMatch(/Exchange Rates/);
    });
    (0, vitest_1.it)('returns an error string when all DB rows are after the expense date', async () => {
        const db = makeDb({
            baseCurrencyCode: 'INR',
            rateRows: [rateRow('GBP', 'INR', '105', '2026-07-01')],
        });
        const result = await (0, expenseFxGuard_1.resolveExpenseFxRate)(db, USER, 'GBP', undefined, DATE);
        (0, vitest_1.expect)(result.rate).toBeUndefined();
        (0, vitest_1.expect)(result.error).toMatch(/GBP/);
    });
});
//# sourceMappingURL=expenseFxGuard.spec.js.map