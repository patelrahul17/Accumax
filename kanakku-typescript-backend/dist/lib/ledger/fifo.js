"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.consumeFifo = consumeFifo;
const money_1 = require("./money");
function consumeFifo(layers, qty) {
    const target = (0, money_1.toDecimal)(qty);
    if (target.lessThanOrEqualTo(0)) {
        return {
            cogs: money_1.ZERO.toFixed(4),
            consumed: [],
            remainingLayers: layers.map((l) => ({ ...l })),
        };
    }
    if (layers.length === 0) {
        return {
            cogs: money_1.ZERO.toFixed(4),
            consumed: [],
            remainingLayers: [],
        };
    }
    const sorted = [...layers].sort((a, b) => a.receivedAt.getTime() - b.receivedAt.getTime());
    let remaining = target;
    let cogs = money_1.ZERO;
    const consumed = [];
    let lastUnitCost = (0, money_1.toDecimal)(sorted[sorted.length - 1].unitCost);
    const updatedQty = new Map();
    sorted.forEach((l, i) => {
        const key = l.id ?? i;
        updatedQty.set(key, (0, money_1.toDecimal)(l.qtyRemaining));
    });
    for (const layer of sorted) {
        if (remaining.lessThanOrEqualTo(0))
            break;
        const key = layer.id ?? sorted.indexOf(layer);
        const available = updatedQty.get(key) ?? money_1.ZERO;
        lastUnitCost = (0, money_1.toDecimal)(layer.unitCost);
        if (available.lessThanOrEqualTo(0))
            continue;
        const take = remaining.greaterThan(available) ? available : remaining;
        cogs = cogs.plus(take.times(lastUnitCost));
        remaining = remaining.minus(take);
        updatedQty.set(key, available.minus(take));
        consumed.push({
            layerId: layer.id,
            qty: take.toFixed(4),
        });
    }
    if (remaining.greaterThan(0)) {
        cogs = cogs.plus(remaining.times(lastUnitCost));
        consumed.push({
            layerId: undefined,
            qty: remaining.toFixed(4),
        });
    }
    const remainingLayers = layers.map((l, i) => {
        const key = l.id ?? i;
        const newQty = updatedQty.get(key) ?? (0, money_1.toDecimal)(l.qtyRemaining);
        return {
            ...l,
            qtyRemaining: newQty.toFixed(4),
        };
    });
    return {
        cogs: cogs.toFixed(4),
        consumed,
        remainingLayers,
    };
}
//# sourceMappingURL=fifo.js.map