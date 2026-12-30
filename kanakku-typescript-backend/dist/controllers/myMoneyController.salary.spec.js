"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const salaryOwed_1 = require("../lib/payroll/salaryOwed");
(0, vitest_1.describe)('My Money salary block contract', () => {
    (0, vitest_1.it)('outstanding reflects owed minus paid', () => {
        const r = (0, salaryOwed_1.buildSalaryOwed)([{ date: new Date('2026-05-05'), description: 'm1', amount: 800 }], [{ date: new Date('2026-05-28'), description: 'pay', amount: 500 }]);
        (0, vitest_1.expect)({ owed: r.owed, paid: r.paid, outstanding: r.outstanding }).toEqual({ owed: 800, paid: 500, outstanding: 300 });
    });
});
//# sourceMappingURL=myMoneyController.salary.spec.js.map