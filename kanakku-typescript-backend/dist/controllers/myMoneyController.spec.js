"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const myMoneyController_1 = require("./myMoneyController");
(0, vitest_1.describe)('buildExpensesOwed', () => {
    (0, vitest_1.it)('sums owed from reimbursable expenses and reimbursed from settlements; outstanding = owed - reimbursed', () => {
        const res = (0, myMoneyController_1.buildExpensesOwed)([
            { date: new Date('2026-05-01'), description: 'Taxi', amount: 100 },
            { date: new Date('2026-05-10'), description: 'Hotel', amount: 250 },
        ], [{ date: new Date('2026-05-20'), description: 'Reimbursement', amount: 100 }]);
        (0, vitest_1.expect)(res.owed).toBe(350);
        (0, vitest_1.expect)(res.reimbursed).toBe(100);
        (0, vitest_1.expect)(res.outstanding).toBe(250);
        (0, vitest_1.expect)(res.entries).toHaveLength(3);
        (0, vitest_1.expect)(res.entries[0].description).toBe('Taxi');
        (0, vitest_1.expect)(res.entries[2].reimbursed).toBe(100);
    });
    (0, vitest_1.it)('nets to zero when fully reimbursed', () => {
        const res = (0, myMoneyController_1.buildExpensesOwed)([{ date: new Date('2026-05-01'), description: 'Taxi', amount: 100 }], [{ date: new Date('2026-06-01'), description: 'Reimbursement', amount: 100 }]);
        (0, vitest_1.expect)(res.outstanding).toBe(0);
    });
    (0, vitest_1.it)('returns zeros for no activity', () => {
        const res = (0, myMoneyController_1.buildExpensesOwed)([], []);
        (0, vitest_1.expect)(res).toEqual({ entries: [], owed: 0, reimbursed: 0, outstanding: 0 });
    });
});
//# sourceMappingURL=myMoneyController.spec.js.map