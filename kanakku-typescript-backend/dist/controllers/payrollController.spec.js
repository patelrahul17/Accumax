"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const payrollController_1 = require("./payrollController");
(0, vitest_1.describe)('validateProfileInput', () => {
    (0, vitest_1.it)('rejects missing employeeUserId', () => {
        (0, vitest_1.expect)((0, payrollController_1.validateProfileInput)({})).toEqual({ ok: false, errors: { employeeUserId: 'Employee is required.' } });
    });
    (0, vitest_1.it)('rejects negative defaultGross', () => {
        (0, vitest_1.expect)((0, payrollController_1.validateProfileInput)({ employeeUserId: 'e1', defaultGross: -5 })).toEqual({
            ok: false, errors: { defaultGross: 'Default gross must be zero or positive.' },
        });
    });
    (0, vitest_1.it)('accepts valid input', () => {
        (0, vitest_1.expect)((0, payrollController_1.validateProfileInput)({ employeeUserId: 'e1', defaultGross: 1000 })).toEqual({ ok: true });
    });
});
(0, vitest_1.describe)('computeLineTotals', () => {
    (0, vitest_1.it)('sums deduction lines and computes net', () => {
        (0, vitest_1.expect)((0, payrollController_1.computeLineTotals)(1000, [{ label: 'PAYE', amount: 150 }, { label: 'NI', amount: 50 }]))
            .toEqual({ deductions: 200, net: 800 });
    });
    (0, vitest_1.it)('handles no deductions', () => {
        (0, vitest_1.expect)((0, payrollController_1.computeLineTotals)(500, [])).toEqual({ deductions: 0, net: 500 });
    });
    (0, vitest_1.it)('throws when deductions exceed gross', () => {
        (0, vitest_1.expect)(() => (0, payrollController_1.computeLineTotals)(100, [{ label: 'x', amount: 200 }])).toThrow(/exceed/i);
    });
});
//# sourceMappingURL=payrollController.spec.js.map