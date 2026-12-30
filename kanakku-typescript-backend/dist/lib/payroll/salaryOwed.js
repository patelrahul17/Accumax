"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.buildSalaryOwed = buildSalaryOwed;
function buildSalaryOwed(runLines, settlements) {
    const entries = [
        ...runLines.map((r) => ({ date: r.date, description: r.description, owed: r.amount, paid: 0 })),
        ...settlements.map((s) => ({ date: s.date, description: s.description, owed: 0, paid: s.amount })),
    ].sort((a, b) => a.date.getTime() - b.date.getTime());
    const owed = runLines.reduce((s, r) => s + r.amount, 0);
    const paid = settlements.reduce((s, r) => s + r.amount, 0);
    return { entries, owed, paid, outstanding: owed - paid };
}
//# sourceMappingURL=salaryOwed.js.map