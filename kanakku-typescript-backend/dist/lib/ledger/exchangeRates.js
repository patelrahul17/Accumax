"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.resolveRate = resolveRate;
exports.loadRate = loadRate;
const client_1 = require("@prisma/client");
const money_1 = require("./money");
function resolveRate(rows, from, to, asOf) {
    if (from === to)
        return new client_1.Prisma.Decimal(1);
    const candidates = rows.filter((r) => r.fromCurrency === from &&
        r.toCurrency === to &&
        r.asOfDate <= asOf);
    if (candidates.length === 0)
        return null;
    candidates.sort((a, b) => b.asOfDate.getTime() - a.asOfDate.getTime());
    return (0, money_1.toDecimal)(candidates[0].rate);
}
async function loadRate(tx, userId, from, to, asOf) {
    if (from === to)
        return new client_1.Prisma.Decimal(1);
    const rows = await tx.exchangeRate.findMany({
        where: { userId, fromCurrency: from, toCurrency: to, asOfDate: { lte: asOf } },
        orderBy: { asOfDate: 'desc' },
        take: 1,
    });
    return resolveRate(rows, from, to, asOf);
}
//# sourceMappingURL=exchangeRates.js.map