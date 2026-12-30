"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.computeVariance = computeVariance;
const client_1 = require("@prisma/client");
const ZERO = new client_1.Prisma.Decimal(0);
function computeVariance(rows) {
    let totalBudget = ZERO;
    let totalActual = ZERO;
    let totalVariance = ZERO;
    const enriched = rows.map((row) => {
        const budget = new client_1.Prisma.Decimal(row.budget);
        const actual = new client_1.Prisma.Decimal(row.actual);
        const variance = actual.minus(budget);
        let variancePct = null;
        if (!budget.isZero()) {
            variancePct = variance.div(budget.abs()).mul(100).toFixed(4);
        }
        const isIncome = row.accountType === 'INCOME';
        const favorable = isIncome ? variance.gte(0) : variance.lte(0);
        totalBudget = totalBudget.plus(budget);
        totalActual = totalActual.plus(actual);
        totalVariance = totalVariance.plus(variance);
        return {
            ...row,
            variance: variance.toFixed(4),
            variancePct,
            favorable,
        };
    });
    return {
        rows: enriched,
        totals: {
            totalBudget: totalBudget.toFixed(4),
            totalActual: totalActual.toFixed(4),
            totalVariance: totalVariance.toFixed(4),
        },
    };
}
//# sourceMappingURL=budgetVariance.js.map