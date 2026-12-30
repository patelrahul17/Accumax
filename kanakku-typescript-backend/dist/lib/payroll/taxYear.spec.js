"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const taxYear_1 = require("./taxYear");
function utc(iso) {
    return new Date(iso);
}
(0, vitest_1.describe)('taxYearFor', () => {
    (0, vitest_1.it)('2026-04-05 → 2025/26 (one day before the flip)', () => {
        const ty = (0, taxYear_1.taxYearFor)(utc('2026-04-05T00:00:00Z'));
        (0, vitest_1.expect)(ty.label).toBe('2025/26');
        (0, vitest_1.expect)(ty.start).toEqual(utc('2025-04-06T00:00:00.000Z'));
        (0, vitest_1.expect)(ty.end).toEqual(utc('2026-04-05T23:59:59.999Z'));
    });
    (0, vitest_1.it)('2026-04-06T00:00:00Z → 2026/27 (exact flip point)', () => {
        const ty = (0, taxYear_1.taxYearFor)(utc('2026-04-06T00:00:00Z'));
        (0, vitest_1.expect)(ty.label).toBe('2026/27');
        (0, vitest_1.expect)(ty.start).toEqual(utc('2026-04-06T00:00:00.000Z'));
        (0, vitest_1.expect)(ty.end).toEqual(utc('2027-04-05T23:59:59.999Z'));
    });
    (0, vitest_1.it)('2026-12-31 → 2026/27 (mid-year)', () => {
        const ty = (0, taxYear_1.taxYearFor)(utc('2026-12-31T12:00:00Z'));
        (0, vitest_1.expect)(ty.label).toBe('2026/27');
    });
    (0, vitest_1.it)('2027-04-05T23:59:59.999Z → 2026/27 (last millisecond)', () => {
        const ty = (0, taxYear_1.taxYearFor)(utc('2027-04-05T23:59:59.999Z'));
        (0, vitest_1.expect)(ty.label).toBe('2026/27');
    });
    (0, vitest_1.it)('2027-04-06T00:00:00Z → 2027/28 (next year flip)', () => {
        const ty = (0, taxYear_1.taxYearFor)(utc('2027-04-06T00:00:00Z'));
        (0, vitest_1.expect)(ty.label).toBe('2027/28');
    });
});
(0, vitest_1.describe)('currentTaxYear', () => {
    (0, vitest_1.it)('returns the same result as taxYearFor for the same date', () => {
        const now = utc('2026-06-22T10:00:00Z');
        (0, vitest_1.expect)((0, taxYear_1.currentTaxYear)(now)).toEqual((0, taxYear_1.taxYearFor)(now));
    });
});
(0, vitest_1.describe)('taxYearByLabel', () => {
    (0, vitest_1.it)('2026/27 → start=2026-04-06, end=2027-04-05', () => {
        const ty = (0, taxYear_1.taxYearByLabel)('2026/27');
        (0, vitest_1.expect)(ty.label).toBe('2026/27');
        (0, vitest_1.expect)(ty.start).toEqual(utc('2026-04-06T00:00:00.000Z'));
        (0, vitest_1.expect)(ty.end).toEqual(utc('2027-04-05T23:59:59.999Z'));
    });
    (0, vitest_1.it)('2009/10 — century wrap short-year', () => {
        const ty = (0, taxYear_1.taxYearByLabel)('2009/10');
        (0, vitest_1.expect)(ty.label).toBe('2009/10');
        (0, vitest_1.expect)(ty.start.getUTCFullYear()).toBe(2009);
        (0, vitest_1.expect)(ty.end.getUTCFullYear()).toBe(2010);
    });
    (0, vitest_1.it)('1999/00 — millennium wrap short-year', () => {
        const ty = (0, taxYear_1.taxYearByLabel)('1999/00');
        (0, vitest_1.expect)(ty.label).toBe('1999/00');
        (0, vitest_1.expect)(ty.start.getUTCFullYear()).toBe(1999);
        (0, vitest_1.expect)(ty.end.getUTCFullYear()).toBe(2000);
    });
    (0, vitest_1.it)('throws on bad format "2026-27"', () => {
        (0, vitest_1.expect)(() => (0, taxYear_1.taxYearByLabel)('2026-27')).toThrow('Invalid tax year label');
    });
    (0, vitest_1.it)('throws on empty string', () => {
        (0, vitest_1.expect)(() => (0, taxYear_1.taxYearByLabel)('')).toThrow('Invalid tax year label');
    });
    (0, vitest_1.it)('throws on inconsistent short year "2026/28"', () => {
        (0, vitest_1.expect)(() => (0, taxYear_1.taxYearByLabel)('2026/28')).toThrow('Invalid tax year label');
    });
    (0, vitest_1.it)('throws on wrong digit count "26/27"', () => {
        (0, vitest_1.expect)(() => (0, taxYear_1.taxYearByLabel)('26/27')).toThrow('Invalid tax year label');
    });
});
(0, vitest_1.describe)('taxMonthOf', () => {
    (0, vitest_1.it)('2026-04-06 → month 1 (first day of tax year)', () => {
        (0, vitest_1.expect)((0, taxYear_1.taxMonthOf)(utc('2026-04-06T00:00:00Z'))).toBe(1);
    });
    (0, vitest_1.it)('2026-05-05T23:59:59.999Z → month 1 (last ms of month 1)', () => {
        (0, vitest_1.expect)((0, taxYear_1.taxMonthOf)(utc('2026-05-05T23:59:59.999Z'))).toBe(1);
    });
    (0, vitest_1.it)('2026-05-06T00:00:00Z → month 2 (first ms of month 2)', () => {
        (0, vitest_1.expect)((0, taxYear_1.taxMonthOf)(utc('2026-05-06T00:00:00Z'))).toBe(2);
    });
    (0, vitest_1.it)('2026-06-06 → month 3', () => {
        (0, vitest_1.expect)((0, taxYear_1.taxMonthOf)(utc('2026-06-06T00:00:00Z'))).toBe(3);
    });
    (0, vitest_1.it)('2027-03-06 → month 12 (first day of last tax month)', () => {
        (0, vitest_1.expect)((0, taxYear_1.taxMonthOf)(utc('2027-03-06T00:00:00Z'))).toBe(12);
    });
    (0, vitest_1.it)('2027-04-05T23:59:59.999Z → month 12 (last ms of tax year)', () => {
        (0, vitest_1.expect)((0, taxYear_1.taxMonthOf)(utc('2027-04-05T23:59:59.999Z'))).toBe(12);
    });
    (0, vitest_1.it)('2027-03-05T23:59:59Z → month 11 (last ms before month 12)', () => {
        (0, vitest_1.expect)((0, taxYear_1.taxMonthOf)(utc('2027-03-05T23:59:59.999Z'))).toBe(11);
    });
    (0, vitest_1.it)('2026-12-31 → month 9 (Dec = 6Dec-5Jan = month 9)', () => {
        (0, vitest_1.expect)((0, taxYear_1.taxMonthOf)(utc('2026-12-31T00:00:00Z'))).toBe(9);
    });
    (0, vitest_1.it)('2027-01-05T23:59:59Z → month 9 (still in Dec window, before 6 Jan)', () => {
        (0, vitest_1.expect)((0, taxYear_1.taxMonthOf)(utc('2027-01-05T23:59:59Z'))).toBe(9);
    });
    (0, vitest_1.it)('2027-01-06 → month 10', () => {
        (0, vitest_1.expect)((0, taxYear_1.taxMonthOf)(utc('2027-01-06T00:00:00Z'))).toBe(10);
    });
    (0, vitest_1.it)('accepts optional pre-computed TaxYear', () => {
        const ty = (0, taxYear_1.taxYearByLabel)('2026/27');
        (0, vitest_1.expect)((0, taxYear_1.taxMonthOf)(utc('2026-04-06T00:00:00Z'), ty)).toBe(1);
        (0, vitest_1.expect)((0, taxYear_1.taxMonthOf)(utc('2027-04-05T23:59:59.999Z'), ty)).toBe(12);
    });
});
(0, vitest_1.describe)('listTaxYears', () => {
    (0, vitest_1.it)('returns 3 years most-recent-first', () => {
        const ty = (0, taxYear_1.taxYearByLabel)('2026/27');
        const result = (0, taxYear_1.listTaxYears)(ty, 3);
        (0, vitest_1.expect)(result).toHaveLength(3);
        (0, vitest_1.expect)(result.map((r) => r.label)).toEqual(['2026/27', '2025/26', '2024/25']);
    });
    (0, vitest_1.it)('returns 1 year correctly', () => {
        const ty = (0, taxYear_1.taxYearByLabel)('2025/26');
        const result = (0, taxYear_1.listTaxYears)(ty, 1);
        (0, vitest_1.expect)(result).toHaveLength(1);
        (0, vitest_1.expect)(result[0].label).toBe('2025/26');
    });
    (0, vitest_1.it)('returns 5 years ending at 2026/27', () => {
        const ty = (0, taxYear_1.taxYearByLabel)('2026/27');
        const result = (0, taxYear_1.listTaxYears)(ty, 5);
        (0, vitest_1.expect)(result.map((r) => r.label)).toEqual([
            '2026/27', '2025/26', '2024/25', '2023/24', '2022/23',
        ]);
    });
    (0, vitest_1.it)('each returned TaxYear has correct start/end dates', () => {
        const ty = (0, taxYear_1.taxYearByLabel)('2026/27');
        const result = (0, taxYear_1.listTaxYears)(ty, 2);
        (0, vitest_1.expect)(result[0].start).toEqual(utc('2026-04-06T00:00:00.000Z'));
        (0, vitest_1.expect)(result[0].end).toEqual(utc('2027-04-05T23:59:59.999Z'));
        (0, vitest_1.expect)(result[1].start).toEqual(utc('2025-04-06T00:00:00.000Z'));
        (0, vitest_1.expect)(result[1].end).toEqual(utc('2026-04-05T23:59:59.999Z'));
    });
});
//# sourceMappingURL=taxYear.spec.js.map