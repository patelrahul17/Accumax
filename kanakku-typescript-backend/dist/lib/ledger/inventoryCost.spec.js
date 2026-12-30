"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const inventoryCost_1 = require("./inventoryCost");
const money_1 = require("./money");
const S = (qty, avg) => ({ quantityOnHand: (0, money_1.toDecimal)(qty), avgCost: (0, money_1.toDecimal)(avg) });
const eq = (d, v) => d.equals((0, money_1.toDecimal)(v));
(0, vitest_1.describe)('applyReceipt (WAC)', () => {
    (0, vitest_1.it)('first receipt sets average to unit cost', () => {
        const r = (0, inventoryCost_1.applyReceipt)(S('0', '0'), '10', '5');
        (0, vitest_1.expect)(eq(r.quantityOnHand, '10')).toBe(true);
        (0, vitest_1.expect)(eq(r.avgCost, '5')).toBe(true);
    });
    (0, vitest_1.it)('blends average across receipts', () => {
        const r = (0, inventoryCost_1.applyReceipt)(S('10', '5'), '10', '7');
        (0, vitest_1.expect)(eq(r.quantityOnHand, '20')).toBe(true);
        (0, vitest_1.expect)(eq(r.avgCost, '6')).toBe(true);
    });
    (0, vitest_1.it)('zero qtyIn leaves state unchanged', () => {
        const r = (0, inventoryCost_1.applyReceipt)(S('10', '5'), '0', '99');
        (0, vitest_1.expect)(eq(r.quantityOnHand, '10')).toBe(true);
        (0, vitest_1.expect)(eq(r.avgCost, '5')).toBe(true);
    });
    (0, vitest_1.it)('receipt after oversell (qoh<0, newQty>0) resets avg to incoming cost', () => {
        const r = (0, inventoryCost_1.applyReceipt)(S('-3', '6'), '10', '5');
        (0, vitest_1.expect)(eq(r.quantityOnHand, '7')).toBe(true);
        (0, vitest_1.expect)(eq(r.avgCost, '5')).toBe(true);
    });
    (0, vitest_1.it)('receipt when qoh is exactly zero resets avg to incoming cost', () => {
        const r = (0, inventoryCost_1.applyReceipt)(S('0', '99'), '4', '5');
        (0, vitest_1.expect)(eq(r.quantityOnHand, '4')).toBe(true);
        (0, vitest_1.expect)(eq(r.avgCost, '5')).toBe(true);
    });
    (0, vitest_1.it)('never yields a negative average even for a large oversell base', () => {
        const r = (0, inventoryCost_1.applyReceipt)(S('-10', '6'), '11', '5');
        (0, vitest_1.expect)(eq(r.quantityOnHand, '1')).toBe(true);
        (0, vitest_1.expect)(r.avgCost.greaterThanOrEqualTo((0, money_1.toDecimal)('0'))).toBe(true);
        (0, vitest_1.expect)(eq(r.avgCost, '5')).toBe(true);
    });
    (0, vitest_1.it)('receipt that leaves newQty still <= 0 keeps prior avg (unchanged behaviour)', () => {
        const r = (0, inventoryCost_1.applyReceipt)(S('-5', '6'), '3', '5');
        (0, vitest_1.expect)(eq(r.quantityOnHand, '-2')).toBe(true);
        (0, vitest_1.expect)(eq(r.avgCost, '6')).toBe(true);
    });
});
(0, vitest_1.describe)('applyIssue (WAC)', () => {
    (0, vitest_1.it)('COGS = qtyOut * avgCost; quantity decremented; average unchanged', () => {
        const r = (0, inventoryCost_1.applyIssue)(S('20', '6'), '5');
        (0, vitest_1.expect)(eq(r.cogs, '30')).toBe(true);
        (0, vitest_1.expect)(eq(r.state.quantityOnHand, '15')).toBe(true);
        (0, vitest_1.expect)(eq(r.state.avgCost, '6')).toBe(true);
    });
    (0, vitest_1.it)('issuing more than on hand allows negative quantity (COGS at current avg)', () => {
        const r = (0, inventoryCost_1.applyIssue)(S('2', '6'), '5');
        (0, vitest_1.expect)(eq(r.cogs, '30')).toBe(true);
        (0, vitest_1.expect)(eq(r.state.quantityOnHand, '-3')).toBe(true);
    });
    (0, vitest_1.it)('zero qtyOut yields zero COGS, unchanged state', () => {
        const r = (0, inventoryCost_1.applyIssue)(S('10', '6'), '0');
        (0, vitest_1.expect)(eq(r.cogs, '0')).toBe(true);
        (0, vitest_1.expect)(eq(r.state.quantityOnHand, '10')).toBe(true);
    });
});
//# sourceMappingURL=inventoryCost.spec.js.map