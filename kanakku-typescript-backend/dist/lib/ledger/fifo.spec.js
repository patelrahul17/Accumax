"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const client_1 = require("@prisma/client");
const fifo_1 = require("./fifo");
const D = (v) => new client_1.Prisma.Decimal(v);
function makeLayer(id, qty, cost, offsetMs = 0) {
    return {
        id,
        qtyRemaining: qty,
        unitCost: cost,
        receivedAt: new Date(1000 + offsetMs),
    };
}
function eq4(actual, expected) {
    return new client_1.Prisma.Decimal(actual).equals(new client_1.Prisma.Decimal(expected));
}
(0, vitest_1.describe)('consumeFifo — single-layer partial', () => {
    (0, vitest_1.it)('consumes part of one layer; layer has remaining qty', () => {
        const layers = [makeLayer('L1', '10', '5.0000', 0)];
        const result = (0, fifo_1.consumeFifo)(layers, '4');
        (0, vitest_1.expect)(eq4(result.cogs, '20.0000')).toBe(true);
        (0, vitest_1.expect)(result.consumed).toHaveLength(1);
        (0, vitest_1.expect)(result.consumed[0].layerId).toBe('L1');
        (0, vitest_1.expect)(eq4(result.consumed[0].qty, '4.0000')).toBe(true);
        const updated = result.remainingLayers.find((l) => l.id === 'L1');
        (0, vitest_1.expect)(eq4(String(updated.qtyRemaining), '6.0000')).toBe(true);
    });
    (0, vitest_1.it)('zero qty returns zero COGS and no consumed records', () => {
        const layers = [makeLayer('L1', '10', '5.0000', 0)];
        const result = (0, fifo_1.consumeFifo)(layers, '0');
        (0, vitest_1.expect)(eq4(result.cogs, '0.0000')).toBe(true);
        (0, vitest_1.expect)(result.consumed).toHaveLength(0);
        (0, vitest_1.expect)(eq4(String(result.remainingLayers[0].qtyRemaining), '10.0000')).toBe(true);
    });
});
(0, vitest_1.describe)('consumeFifo — two-layer blended COGS', () => {
    (0, vitest_1.it)('spans two layers oldest-first with correct blended COGS', () => {
        const layers = [
            makeLayer('L1', '5', '10.0000', 0),
            makeLayer('L2', '5', '20.0000', 100),
        ];
        const result = (0, fifo_1.consumeFifo)(layers, '7');
        (0, vitest_1.expect)(eq4(result.cogs, '90.0000')).toBe(true);
        (0, vitest_1.expect)(result.consumed).toHaveLength(2);
        const c1 = result.consumed.find((c) => c.layerId === 'L1');
        (0, vitest_1.expect)(c1).toBeDefined();
        (0, vitest_1.expect)(eq4(c1.qty, '5.0000')).toBe(true);
        const c2 = result.consumed.find((c) => c.layerId === 'L2');
        (0, vitest_1.expect)(c2).toBeDefined();
        (0, vitest_1.expect)(eq4(c2.qty, '2.0000')).toBe(true);
        const l1 = result.remainingLayers.find((l) => l.id === 'L1');
        const l2 = result.remainingLayers.find((l) => l.id === 'L2');
        (0, vitest_1.expect)(eq4(String(l1.qtyRemaining), '0.0000')).toBe(true);
        (0, vitest_1.expect)(eq4(String(l2.qtyRemaining), '3.0000')).toBe(true);
    });
    (0, vitest_1.it)('processes layers in receivedAt order regardless of input order', () => {
        const layers = [
            makeLayer('L2', '5', '20.0000', 100),
            makeLayer('L1', '5', '10.0000', 0),
        ];
        const result = (0, fifo_1.consumeFifo)(layers, '3');
        (0, vitest_1.expect)(eq4(result.cogs, '30.0000')).toBe(true);
        const l1 = result.remainingLayers.find((l) => l.id === 'L1');
        const l2 = result.remainingLayers.find((l) => l.id === 'L2');
        (0, vitest_1.expect)(eq4(String(l1.qtyRemaining), '2.0000')).toBe(true);
        (0, vitest_1.expect)(eq4(String(l2.qtyRemaining), '5.0000')).toBe(true);
    });
});
(0, vitest_1.describe)('consumeFifo — exact depletion', () => {
    (0, vitest_1.it)('consumes exactly the total available across two layers', () => {
        const layers = [
            makeLayer('L1', '4', '10.0000', 0),
            makeLayer('L2', '6', '15.0000', 100),
        ];
        const result = (0, fifo_1.consumeFifo)(layers, '10');
        (0, vitest_1.expect)(eq4(result.cogs, '130.0000')).toBe(true);
        (0, vitest_1.expect)(result.consumed).toHaveLength(2);
        result.remainingLayers.forEach((l) => {
            (0, vitest_1.expect)(eq4(String(l.qtyRemaining), '0.0000')).toBe(true);
        });
    });
});
(0, vitest_1.describe)('consumeFifo — oversell', () => {
    (0, vitest_1.it)('costed at last layer unitCost when overselling past all layers', () => {
        const layers = [
            makeLayer('L1', '2', '5.0000', 0),
            makeLayer('L2', '3', '8.0000', 100),
        ];
        const result = (0, fifo_1.consumeFifo)(layers, '9');
        (0, vitest_1.expect)(eq4(result.cogs, '66.0000')).toBe(true);
        result.remainingLayers.forEach((l) => {
            (0, vitest_1.expect)(eq4(String(l.qtyRemaining), '0.0000')).toBe(true);
        });
    });
    (0, vitest_1.it)('costs oversell at 0 when there are NO layers', () => {
        const result = (0, fifo_1.consumeFifo)([], '5');
        (0, vitest_1.expect)(eq4(result.cogs, '0.0000')).toBe(true);
        (0, vitest_1.expect)(result.consumed).toHaveLength(0);
        (0, vitest_1.expect)(result.remainingLayers).toHaveLength(0);
    });
    (0, vitest_1.it)('single-layer oversell uses that layer cost', () => {
        const layers = [makeLayer('L1', '2', '10.0000', 0)];
        const result = (0, fifo_1.consumeFifo)(layers, '5');
        (0, vitest_1.expect)(eq4(result.cogs, '50.0000')).toBe(true);
    });
});
(0, vitest_1.describe)('consumeFifo — decimal precision', () => {
    (0, vitest_1.it)('handles fractional quantities without floating-point drift', () => {
        const layers = [makeLayer('L1', '1.5000', '3.3333', 0)];
        const result = (0, fifo_1.consumeFifo)(layers, '1.5');
        const cogs = new client_1.Prisma.Decimal(result.cogs);
        (0, vitest_1.expect)(cogs.greaterThan(D('4.9990'))).toBe(true);
        (0, vitest_1.expect)(cogs.lessThan(D('5.0010'))).toBe(true);
    });
});
(0, vitest_1.describe)('consumeFifo — returned layer consumed at its booked cost (bug 3)', () => {
    (0, vitest_1.it)('a returned layer at cost 7.5 is consumed at 7.5, not 0', () => {
        const returnedLayer = makeLayer('RET', '3', '7.5000', 100);
        const result = (0, fifo_1.consumeFifo)([returnedLayer], '3');
        (0, vitest_1.expect)(eq4(result.cogs, '22.5000')).toBe(true);
        (0, vitest_1.expect)(new client_1.Prisma.Decimal(result.cogs).greaterThan(D('0'))).toBe(true);
    });
});
//# sourceMappingURL=fifo.spec.js.map