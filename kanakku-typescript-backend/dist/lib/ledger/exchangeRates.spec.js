"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const client_1 = require("@prisma/client");
const exchangeRates_1 = require("./exchangeRates");
function row(from, to, rate, dateStr) {
    return {
        fromCurrency: from,
        toCurrency: to,
        rate: new client_1.Prisma.Decimal(rate),
        asOfDate: new Date(dateStr),
    };
}
(0, vitest_1.describe)('resolveRate (pure)', () => {
    (0, vitest_1.it)('returns Decimal(1) when from === to', () => {
        const result = (0, exchangeRates_1.resolveRate)([], 'USD', 'USD', new Date('2026-06-01'));
        (0, vitest_1.expect)(result?.equals(new client_1.Prisma.Decimal(1))).toBe(true);
    });
    (0, vitest_1.it)('returns null when no rows match the pair', () => {
        const rows = [row('EUR', 'INR', '90', '2026-05-01')];
        (0, vitest_1.expect)((0, exchangeRates_1.resolveRate)(rows, 'USD', 'INR', new Date('2026-06-01'))).toBeNull();
    });
    (0, vitest_1.it)('returns null when all rows are after asOf', () => {
        const rows = [row('USD', 'INR', '83', '2026-07-01')];
        (0, vitest_1.expect)((0, exchangeRates_1.resolveRate)(rows, 'USD', 'INR', new Date('2026-06-01'))).toBeNull();
    });
    (0, vitest_1.it)('returns the rate from the latest row at or before asOf', () => {
        const rows = [
            row('USD', 'INR', '80', '2026-04-01'),
            row('USD', 'INR', '83', '2026-06-01'),
            row('USD', 'INR', '85', '2026-07-01'),
        ];
        const result = (0, exchangeRates_1.resolveRate)(rows, 'USD', 'INR', new Date('2026-06-01'));
        (0, vitest_1.expect)(result?.toString()).toBe('83');
    });
    (0, vitest_1.it)('picks the latest row when multiple qualify', () => {
        const rows = [
            row('USD', 'INR', '80', '2026-03-15'),
            row('USD', 'INR', '82', '2026-05-20'),
            row('USD', 'INR', '83.5', '2026-05-31'),
        ];
        const result = (0, exchangeRates_1.resolveRate)(rows, 'USD', 'INR', new Date('2026-06-01'));
        (0, vitest_1.expect)(result?.toString()).toBe('83.5');
    });
    (0, vitest_1.it)('ignores rows for different pairs', () => {
        const rows = [
            row('EUR', 'INR', '90', '2026-05-01'),
            row('USD', 'INR', '83', '2026-05-01'),
        ];
        const result = (0, exchangeRates_1.resolveRate)(rows, 'EUR', 'INR', new Date('2026-06-01'));
        (0, vitest_1.expect)(result?.toString()).toBe('90');
    });
    (0, vitest_1.it)('returns exact asOfDate match when it equals asOf', () => {
        const asOf = new Date('2026-06-07T00:00:00.000Z');
        const rows = [row('GBP', 'USD', '1.27', '2026-06-07T00:00:00.000Z')];
        const result = (0, exchangeRates_1.resolveRate)(rows, 'GBP', 'USD', asOf);
        (0, vitest_1.expect)(result?.toString()).toBe('1.27');
    });
});
(0, vitest_1.describe)('loadRate (DB-backed)', () => {
    function fakeTx(returnedRows) {
        return {
            exchangeRate: {
                findMany: vitest_1.vi.fn().mockResolvedValue(returnedRows),
            },
        };
    }
    (0, vitest_1.it)('returns Decimal(1) for same-currency without querying DB', async () => {
        const tx = fakeTx([]);
        const result = await (0, exchangeRates_1.loadRate)(tx, 'u1', 'USD', 'USD', new Date('2026-06-01'));
        (0, vitest_1.expect)(result?.equals(new client_1.Prisma.Decimal(1))).toBe(true);
        (0, vitest_1.expect)(tx.exchangeRate.findMany).not.toHaveBeenCalled();
    });
    (0, vitest_1.it)('returns null when DB returns no rows', async () => {
        const tx = fakeTx([]);
        const result = await (0, exchangeRates_1.loadRate)(tx, 'u1', 'USD', 'INR', new Date('2026-06-01'));
        (0, vitest_1.expect)(result).toBeNull();
    });
    (0, vitest_1.it)('returns rate from DB row', async () => {
        const tx = fakeTx([row('USD', 'INR', '83.25', '2026-06-01')]);
        const result = await (0, exchangeRates_1.loadRate)(tx, 'u1', 'USD', 'INR', new Date('2026-06-01'));
        (0, vitest_1.expect)(result?.toString()).toBe('83.25');
    });
    (0, vitest_1.it)('passes correct query args (userId, pair, lte asOf, take 1)', async () => {
        const tx = fakeTx([row('USD', 'INR', '83', '2026-06-01')]);
        const asOf = new Date('2026-06-07');
        await (0, exchangeRates_1.loadRate)(tx, 'user-42', 'USD', 'INR', asOf);
        const spy = tx.exchangeRate.findMany;
        (0, vitest_1.expect)(spy).toHaveBeenCalledWith({
            where: {
                userId: 'user-42',
                fromCurrency: 'USD',
                toCurrency: 'INR',
                asOfDate: { lte: asOf },
            },
            orderBy: { asOfDate: 'desc' },
            take: 1,
        });
    });
});
//# sourceMappingURL=exchangeRates.spec.js.map