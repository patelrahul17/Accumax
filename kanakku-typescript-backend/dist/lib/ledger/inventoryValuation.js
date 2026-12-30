"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.computeLandedAdditions = computeLandedAdditions;
exports.applyFifoReceipt = applyFifoReceipt;
exports.applyWacReceipt = applyWacReceipt;
exports.applyFifoIssue = applyFifoIssue;
exports.applyWacIssue = applyWacIssue;
const inventoryCost_1 = require("./inventoryCost");
const fifo_1 = require("./fifo");
const landedCost_1 = require("./landedCost");
const money_1 = require("./money");
function computeLandedAdditions(lines, landedCost) {
    if (!landedCost || landedCost <= 0 || lines.length === 0) {
        return lines.map(() => 0);
    }
    const allocationLines = lines.map((l) => ({ value: String(l.amount) }));
    const allocated = (0, landedCost_1.allocateLandedCost)(allocationLines, String(landedCost));
    return allocated.map((a, i) => {
        const qty = lines[i].qty;
        if (qty <= 0)
            return 0;
        return (0, money_1.toDecimal)(a).dividedBy((0, money_1.toDecimal)(qty)).toNumber();
    });
}
async function applyFifoReceipt(tx, params) {
    const { userId, productId, qty, landedUnitCost, purchaseDate, purchaseId, currentQtyOnHand } = params;
    await tx.inventoryCostLayer.create({
        data: {
            userId,
            productId,
            qtyRemaining: (0, money_1.toDecimal)(qty),
            unitCost: (0, money_1.toDecimal)(landedUnitCost),
            receivedAt: purchaseDate,
            sourceType: 'purchase',
            sourceId: purchaseId,
        },
    });
    return currentQtyOnHand.plus((0, money_1.toDecimal)(qty));
}
function applyWacReceipt(state, qty, landedUnitCost) {
    return (0, inventoryCost_1.applyReceipt)(state, String(qty), String(landedUnitCost));
}
async function applyFifoIssue(tx, params) {
    const { userId, productId, qty, currentQtyOnHand } = params;
    const dbLayers = await tx.inventoryCostLayer.findMany({
        where: { userId, productId, isDeleted: false },
        orderBy: { receivedAt: 'asc' },
    });
    const layers = dbLayers.map((l) => ({
        id: l.id,
        qtyRemaining: l.qtyRemaining.toString(),
        unitCost: l.unitCost.toString(),
        receivedAt: l.receivedAt,
    }));
    const result = (0, fifo_1.consumeFifo)(layers, String(qty));
    for (const updatedLayer of result.remainingLayers) {
        if (!updatedLayer.id)
            continue;
        const newQty = (0, money_1.toDecimal)(String(updatedLayer.qtyRemaining));
        const isDepleted = newQty.lessThanOrEqualTo(money_1.ZERO);
        await tx.inventoryCostLayer.update({
            where: { id: updatedLayer.id },
            data: {
                qtyRemaining: newQty,
                ...(isDepleted ? { isDeleted: true } : {}),
            },
        });
    }
    const cogs = (0, money_1.toDecimal)(result.cogs);
    const newQtyOnHand = currentQtyOnHand.minus((0, money_1.toDecimal)(qty));
    return { cogs, newQtyOnHand };
}
function applyWacIssue(state, qty) {
    return (0, inventoryCost_1.applyIssue)(state, String(qty));
}
//# sourceMappingURL=inventoryValuation.js.map