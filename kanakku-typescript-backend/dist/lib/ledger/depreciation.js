"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.monthlyDepreciation = monthlyDepreciation;
exports.depreciationDue = depreciationDue;
const client_1 = require("@prisma/client");
function monthlyDepreciation(cost, salvageValue, usefulLifeMonths) {
    if (usefulLifeMonths <= 0)
        return new client_1.Prisma.Decimal(0);
    return cost.minus(salvageValue).dividedBy(usefulLifeMonths);
}
function wholeMonthsElapsed(from, to) {
    const yearDiff = to.getFullYear() - from.getFullYear();
    const monthDiff = to.getMonth() - from.getMonth();
    return Math.max(0, yearDiff * 12 + monthDiff);
}
function depreciationDue(asset, asOf) {
    const depreciableBase = asset.cost.minus(asset.salvageValue);
    if (asset.accumulatedDepreciation.greaterThanOrEqualTo(depreciableBase)) {
        return { months: 0, amount: '0' };
    }
    const from = asset.lastDepreciatedOn ?? asset.acquisitionDate;
    const months = wholeMonthsElapsed(from, asOf);
    if (months <= 0) {
        return { months: 0, amount: '0' };
    }
    const monthly = monthlyDepreciation(asset.cost, asset.salvageValue, asset.usefulLifeMonths);
    const gross = monthly.times(months);
    const remaining = depreciableBase.minus(asset.accumulatedDepreciation);
    const amount = gross.greaterThan(remaining) ? remaining : gross;
    if (amount.lessThanOrEqualTo(0)) {
        return { months: 0, amount: '0' };
    }
    return { months, amount: amount.toString() };
}
//# sourceMappingURL=depreciation.js.map