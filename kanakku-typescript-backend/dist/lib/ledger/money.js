"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ZERO = void 0;
exports.toDecimal = toDecimal;
exports.sumDecimals = sumDecimals;
exports.decEq = decEq;
exports.toBaseAmount = toBaseAmount;
const client_1 = require("@prisma/client");
exports.ZERO = new client_1.Prisma.Decimal(0);
function toDecimal(value) {
    return value instanceof client_1.Prisma.Decimal ? value : new client_1.Prisma.Decimal(value);
}
function sumDecimals(values) {
    return values.reduce((acc, v) => acc.plus(v), exports.ZERO);
}
function decEq(a, b) {
    return a.equals(b);
}
function toBaseAmount(amount, rate) {
    const base = rate == null ? toDecimal(amount) : toDecimal(amount).times(toDecimal(rate));
    return Number(base.toFixed(2));
}
//# sourceMappingURL=money.js.map