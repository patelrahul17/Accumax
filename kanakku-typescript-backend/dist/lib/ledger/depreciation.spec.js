"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const client_1 = require("@prisma/client");
const depreciation_1 = require("./depreciation");
function makeAsset(o) {
    return {
        cost: new client_1.Prisma.Decimal(o.cost),
        salvageValue: new client_1.Prisma.Decimal(o.salvageValue),
        usefulLifeMonths: o.usefulLifeMonths,
        acquisitionDate: o.acquisitionDate,
        accumulatedDepreciation: new client_1.Prisma.Decimal(o.accumulatedDepreciation ?? '0'),
        lastDepreciatedOn: o.lastDepreciatedOn ?? null,
    };
}
(0, vitest_1.describe)('monthlyDepreciation', () => {
    (0, vitest_1.it)('computes (cost - salvage) / months', () => {
        const result = (0, depreciation_1.monthlyDepreciation)(new client_1.Prisma.Decimal('12000'), new client_1.Prisma.Decimal('0'), 12);
        (0, vitest_1.expect)(result.toFixed(4)).toBe('1000.0000');
    });
    (0, vitest_1.it)('factors in salvage value', () => {
        const result = (0, depreciation_1.monthlyDepreciation)(new client_1.Prisma.Decimal('12000'), new client_1.Prisma.Decimal('2000'), 60);
        (0, vitest_1.expect)(result.toFixed(4)).toBe('166.6667');
    });
    (0, vitest_1.it)('returns 0 when usefulLifeMonths is 0 (guard)', () => {
        const result = (0, depreciation_1.monthlyDepreciation)(new client_1.Prisma.Decimal('10000'), new client_1.Prisma.Decimal('0'), 0);
        (0, vitest_1.expect)(result.toFixed(4)).toBe('0.0000');
    });
});
(0, vitest_1.describe)('depreciationDue', () => {
    (0, vitest_1.it)('first-month: 1 month elapsed → monthly amount', () => {
        const asset = makeAsset({
            cost: '12000',
            salvageValue: '0',
            usefulLifeMonths: 12,
            acquisitionDate: new Date('2026-01-01'),
            accumulatedDepreciation: '0',
        });
        const result = (0, depreciation_1.depreciationDue)(asset, new Date('2026-02-01'));
        (0, vitest_1.expect)(result.months).toBe(1);
        (0, vitest_1.expect)(new client_1.Prisma.Decimal(result.amount).toFixed(4)).toBe('1000.0000');
    });
    (0, vitest_1.it)('mid-life: several months elapsed → multiple months × monthly', () => {
        const asset = makeAsset({
            cost: '12000',
            salvageValue: '0',
            usefulLifeMonths: 12,
            acquisitionDate: new Date('2026-01-01'),
            accumulatedDepreciation: '0',
        });
        const result = (0, depreciation_1.depreciationDue)(asset, new Date('2026-04-01'));
        (0, vitest_1.expect)(result.months).toBe(3);
        (0, vitest_1.expect)(new client_1.Prisma.Decimal(result.amount).toFixed(4)).toBe('3000.0000');
    });
    (0, vitest_1.it)('uses lastDepreciatedOn instead of acquisitionDate when set', () => {
        const asset = makeAsset({
            cost: '12000',
            salvageValue: '0',
            usefulLifeMonths: 12,
            acquisitionDate: new Date('2026-01-01'),
            accumulatedDepreciation: '1000',
            lastDepreciatedOn: new Date('2026-02-01'),
        });
        const result = (0, depreciation_1.depreciationDue)(asset, new Date('2026-04-01'));
        (0, vitest_1.expect)(result.months).toBe(2);
        (0, vitest_1.expect)(new client_1.Prisma.Decimal(result.amount).toFixed(4)).toBe('2000.0000');
    });
    (0, vitest_1.it)('final cap: does not exceed depreciable base (cost - salvage)', () => {
        const asset = makeAsset({
            cost: '12000',
            salvageValue: '0',
            usefulLifeMonths: 12,
            acquisitionDate: new Date('2026-01-01'),
            accumulatedDepreciation: '11500',
            lastDepreciatedOn: new Date('2026-11-01'),
        });
        const result = (0, depreciation_1.depreciationDue)(asset, new Date('2026-12-01'));
        (0, vitest_1.expect)(result.months).toBe(1);
        (0, vitest_1.expect)(new client_1.Prisma.Decimal(result.amount).toFixed(4)).toBe('500.0000');
    });
    (0, vitest_1.it)('zero when up-to-date (no months elapsed)', () => {
        const asset = makeAsset({
            cost: '12000',
            salvageValue: '0',
            usefulLifeMonths: 12,
            acquisitionDate: new Date('2026-01-01'),
            accumulatedDepreciation: '1000',
            lastDepreciatedOn: new Date('2026-02-01'),
        });
        const result = (0, depreciation_1.depreciationDue)(asset, new Date('2026-02-01'));
        (0, vitest_1.expect)(result.months).toBe(0);
        (0, vitest_1.expect)(result.amount).toBe('0');
    });
    (0, vitest_1.it)('zero when fully depreciated (accumulated >= depreciable base)', () => {
        const asset = makeAsset({
            cost: '12000',
            salvageValue: '2000',
            usefulLifeMonths: 60,
            acquisitionDate: new Date('2026-01-01'),
            accumulatedDepreciation: '10000',
            lastDepreciatedOn: new Date('2026-06-01'),
        });
        const result = (0, depreciation_1.depreciationDue)(asset, new Date('2026-12-01'));
        (0, vitest_1.expect)(result.months).toBe(0);
        (0, vitest_1.expect)(result.amount).toBe('0');
    });
});
//# sourceMappingURL=depreciation.spec.js.map