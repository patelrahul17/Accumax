"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const client_1 = require("@prisma/client");
const money_1 = require("./money");
(0, vitest_1.describe)('money helpers', () => {
    (0, vitest_1.it)('toDecimal accepts number, string, Decimal', () => {
        (0, vitest_1.expect)((0, money_1.toDecimal)(1.1).equals(new client_1.Prisma.Decimal('1.1'))).toBe(true);
        (0, vitest_1.expect)((0, money_1.toDecimal)('2.25').equals(new client_1.Prisma.Decimal('2.25'))).toBe(true);
        (0, vitest_1.expect)((0, money_1.toDecimal)(new client_1.Prisma.Decimal('3')).equals(new client_1.Prisma.Decimal('3'))).toBe(true);
    });
    (0, vitest_1.it)('sumDecimals adds without float drift', () => {
        (0, vitest_1.expect)((0, money_1.sumDecimals)([(0, money_1.toDecimal)('0.1'), (0, money_1.toDecimal)('0.2')]).equals((0, money_1.toDecimal)('0.3'))).toBe(true);
        (0, vitest_1.expect)((0, money_1.sumDecimals)([]).equals(money_1.ZERO)).toBe(true);
    });
    (0, vitest_1.it)('decEq compares by value', () => {
        (0, vitest_1.expect)((0, money_1.decEq)((0, money_1.toDecimal)('1.50'), (0, money_1.toDecimal)('1.5'))).toBe(true);
        (0, vitest_1.expect)((0, money_1.decEq)((0, money_1.toDecimal)('1'), (0, money_1.toDecimal)('2'))).toBe(false);
    });
    (0, vitest_1.it)('toBaseAmount converts foreign → base (multiply) and rounds to 2dp', () => {
        (0, vitest_1.expect)((0, money_1.toBaseAmount)(100, 83)).toBe(8300);
        (0, vitest_1.expect)((0, money_1.toBaseAmount)('10.01', '1.115')).toBe(11.16);
        (0, vitest_1.expect)((0, money_1.toBaseAmount)(250.5, null)).toBe(250.5);
        (0, vitest_1.expect)((0, money_1.toBaseAmount)(250.5)).toBe(250.5);
    });
});
//# sourceMappingURL=money.spec.js.map