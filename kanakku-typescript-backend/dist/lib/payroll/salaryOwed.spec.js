"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const salaryOwed_1 = require("./salaryOwed");
(0, vitest_1.describe)('buildSalaryOwed', () => {
    (0, vitest_1.it)('owed = Σ run nets, paid = Σ settlements, outstanding = owed − paid, entries date-sorted', () => {
        const res = (0, salaryOwed_1.buildSalaryOwed)([
            { date: new Date('2026-05-05'), description: 'May pay run', amount: 800 },
            { date: new Date('2026-06-05'), description: 'Jun pay run', amount: 800 },
        ], [{ date: new Date('2026-05-28'), description: 'Salary payment', amount: 800 }]);
        (0, vitest_1.expect)(res.owed).toBe(1600);
        (0, vitest_1.expect)(res.paid).toBe(800);
        (0, vitest_1.expect)(res.outstanding).toBe(800);
        (0, vitest_1.expect)(res.entries).toHaveLength(3);
        (0, vitest_1.expect)(res.entries[0].description).toBe('May pay run');
        (0, vitest_1.expect)(res.entries[1].paid).toBe(800);
    });
    (0, vitest_1.it)('nets to zero when fully paid', () => {
        const res = (0, salaryOwed_1.buildSalaryOwed)([{ date: new Date('2026-05-05'), description: 'May', amount: 800 }], [{ date: new Date('2026-05-28'), description: 'Pay', amount: 800 }]);
        (0, vitest_1.expect)(res.outstanding).toBe(0);
    });
    (0, vitest_1.it)('returns zeros for no activity', () => {
        (0, vitest_1.expect)((0, salaryOwed_1.buildSalaryOwed)([], [])).toEqual({ entries: [], owed: 0, paid: 0, outstanding: 0 });
    });
});
//# sourceMappingURL=salaryOwed.spec.js.map