"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const client_1 = require("@prisma/client");
const landedCost_1 = require("./landedCost");
const D = (v) => new client_1.Prisma.Decimal(v);
function sumAllocations(allocs) {
    return allocs.reduce((acc, a) => acc.plus(D(a)), D('0'));
}
(0, vitest_1.describe)('allocateLandedCost — zero landed cost', () => {
    (0, vitest_1.it)('returns all zeros when landedTotal is 0', () => {
        const lines = [{ value: '100' }, { value: '200' }];
        const result = (0, landedCost_1.allocateLandedCost)(lines, '0');
        (0, vitest_1.expect)(result).toHaveLength(2);
        result.forEach((r) => (0, vitest_1.expect)(r).toBe('0.0000'));
    });
    (0, vitest_1.it)('returns empty array for empty lines', () => {
        const result = (0, landedCost_1.allocateLandedCost)([], '50');
        (0, vitest_1.expect)(result).toHaveLength(0);
    });
    (0, vitest_1.it)('returns all zeros when all line values are zero', () => {
        const lines = [{ value: '0' }, { value: '0' }];
        const result = (0, landedCost_1.allocateLandedCost)(lines, '100');
        result.forEach((r) => (0, vitest_1.expect)(r).toBe('0.0000'));
    });
});
(0, vitest_1.describe)('allocateLandedCost — even split', () => {
    (0, vitest_1.it)('splits equally when lines have equal value', () => {
        const lines = [{ value: '100' }, { value: '100' }];
        const result = (0, landedCost_1.allocateLandedCost)(lines, '50');
        (0, vitest_1.expect)(result).toHaveLength(2);
        result.forEach((r) => (0, vitest_1.expect)(r).toBe('25.0000'));
        (0, vitest_1.expect)(sumAllocations(result).equals(D('50'))).toBe(true);
    });
    (0, vitest_1.it)('four equal lines', () => {
        const lines = [{ value: '250' }, { value: '250' }, { value: '250' }, { value: '250' }];
        const result = (0, landedCost_1.allocateLandedCost)(lines, '40');
        result.forEach((r) => (0, vitest_1.expect)(r).toBe('10.0000'));
        (0, vitest_1.expect)(sumAllocations(result).equals(D('40'))).toBe(true);
    });
});
(0, vitest_1.describe)('allocateLandedCost — proportional split', () => {
    (0, vitest_1.it)('allocates 2:1 ratio correctly', () => {
        const lines = [{ value: '200' }, { value: '100' }];
        const result = (0, landedCost_1.allocateLandedCost)(lines, '30');
        (0, vitest_1.expect)(result[0]).toBe('20.0000');
        (0, vitest_1.expect)(result[1]).toBe('10.0000');
        (0, vitest_1.expect)(sumAllocations(result).equals(D('30'))).toBe(true);
    });
    (0, vitest_1.it)('allocates 3:1:1 ratio correctly', () => {
        const lines = [{ value: '300' }, { value: '100' }, { value: '100' }];
        const result = (0, landedCost_1.allocateLandedCost)(lines, '10');
        (0, vitest_1.expect)(result[0]).toBe('6.0000');
        (0, vitest_1.expect)(result[1]).toBe('2.0000');
        (0, vitest_1.expect)(result[2]).toBe('2.0000');
        (0, vitest_1.expect)(sumAllocations(result).equals(D('10'))).toBe(true);
    });
});
(0, vitest_1.describe)('allocateLandedCost — rounding exact sum', () => {
    (0, vitest_1.it)('three equal lines with indivisible total sum to exact total', () => {
        const lines = [{ value: '1' }, { value: '1' }, { value: '1' }];
        const result = (0, landedCost_1.allocateLandedCost)(lines, '10.0001');
        const sum = sumAllocations(result);
        (0, vitest_1.expect)(sum.equals(D('10.0001'))).toBe(true);
    });
    (0, vitest_1.it)('three lines with 1/3 weight, total=1 → sums to exactly 1', () => {
        const lines = [{ value: '1' }, { value: '1' }, { value: '1' }];
        const result = (0, landedCost_1.allocateLandedCost)(lines, '1');
        const sum = sumAllocations(result);
        (0, vitest_1.expect)(sum.equals(D('1'))).toBe(true);
    });
    (0, vitest_1.it)('seven equal lines with non-divisible total sums exactly', () => {
        const lines = Array.from({ length: 7 }, () => ({ value: '1' }));
        const total = '100';
        const result = (0, landedCost_1.allocateLandedCost)(lines, total);
        const sum = sumAllocations(result);
        (0, vitest_1.expect)(sum.equals(D(total))).toBe(true);
    });
    (0, vitest_1.it)('two lines with irrational split (100 and 99.99) sum to total', () => {
        const lines = [{ value: '100' }, { value: '99.99' }];
        const total = '0.0001';
        const result = (0, landedCost_1.allocateLandedCost)(lines, total);
        const sum = sumAllocations(result);
        (0, vitest_1.expect)(sum.equals(D(total))).toBe(true);
    });
    (0, vitest_1.it)('large real-world case: 3 lines, total=123.45', () => {
        const lines = [{ value: '500' }, { value: '300' }, { value: '200' }];
        const total = '123.45';
        const result = (0, landedCost_1.allocateLandedCost)(lines, total);
        const sum = sumAllocations(result);
        (0, vitest_1.expect)(sum.equals(D(total))).toBe(true);
        (0, vitest_1.expect)(D(result[0]).greaterThan(D(result[1]))).toBe(true);
        (0, vitest_1.expect)(D(result[1]).greaterThan(D(result[2]))).toBe(true);
    });
});
(0, vitest_1.describe)('allocateLandedCost — single line', () => {
    (0, vitest_1.it)('single line receives entire landed cost', () => {
        const result = (0, landedCost_1.allocateLandedCost)([{ value: '999' }], '75.1234');
        (0, vitest_1.expect)(result).toHaveLength(1);
        (0, vitest_1.expect)(result[0]).toBe('75.1234');
    });
});
//# sourceMappingURL=landedCost.spec.js.map