"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.allocateLandedCost = allocateLandedCost;
const client_1 = require("@prisma/client");
const money_1 = require("./money");
function allocateLandedCost(lines, landedTotal) {
    const total = (0, money_1.toDecimal)(landedTotal);
    const n = lines.length;
    if (n === 0 || total.equals(money_1.ZERO)) {
        return lines.map(() => money_1.ZERO.toFixed(4));
    }
    const lineValues = lines.map((l) => (0, money_1.toDecimal)(l.value));
    const sumValues = lineValues.reduce((acc, v) => acc.plus(v), money_1.ZERO);
    if (sumValues.equals(money_1.ZERO)) {
        return lines.map(() => money_1.ZERO.toFixed(4));
    }
    const SCALE = new client_1.Prisma.Decimal(10000);
    const totalScaled = total.times(SCALE);
    const exactShares = lineValues.map((v) => totalScaled.times(v).dividedBy(sumValues));
    const floors = exactShares.map((s) => s.floor());
    const remainders = exactShares.map((s, i) => s.minus(floors[i]));
    const floorSum = floors.reduce((acc, f) => acc.plus(f), money_1.ZERO);
    let deficit = totalScaled.minus(floorSum).floor();
    const sortedIndices = Array.from({ length: n }, (_, i) => i).sort((a, b) => {
        const diff = remainders[b].minus(remainders[a]);
        if (!diff.equals(money_1.ZERO))
            return diff.greaterThan(0) ? 1 : -1;
        return a - b;
    });
    const result = floors.map((f) => f);
    for (const idx of sortedIndices) {
        if (deficit.lessThanOrEqualTo(0))
            break;
        result[idx] = result[idx].plus(1);
        deficit = deficit.minus(1);
    }
    return result.map((r) => r.dividedBy(SCALE).toFixed(4));
}
//# sourceMappingURL=landedCost.js.map