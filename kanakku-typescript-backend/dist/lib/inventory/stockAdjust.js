"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.resolveRestockUnitCost = resolveRestockUnitCost;
exports.applyStockAdjustment = applyStockAdjustment;
const client_1 = require("@prisma/client");
const inventoryValuation_1 = require("../ledger/inventoryValuation");
async function resolveRestockUnitCost(tx, params) {
    const { productId, userId } = params;
    const product = await tx.product.findUnique({
        where: { id: productId },
        select: { valuationMethod: true, purchase_price: true },
    });
    if (product?.valuationMethod === 'FIFO') {
        const layer = await tx.inventoryCostLayer.findFirst({
            where: { userId, productId },
            orderBy: { receivedAt: 'desc' },
            select: { unitCost: true },
        });
        if (layer)
            return Number(layer.unitCost);
        return product.purchase_price != null ? Number(product.purchase_price) : 0;
    }
    const inv = await tx.inventory.findFirst({
        where: { productId, userId, isDeleted: false },
        select: { avgCost: true },
    });
    return inv ? Number(inv.avgCost) : 0;
}
async function applyStockAdjustment(tx, params) {
    const { productId, userId, qtyDelta, type, referenceType, referenceId, unitCost = 0, receiptDate, extra, } = params;
    const existing = await tx.inventory.findFirst({
        where: { productId, userId },
    });
    const previousQuantity = existing?.quantity ?? 0;
    const currentQtyOnHand = existing?.quantityOnHand ?? new client_1.Prisma.Decimal(0);
    const currentAvgCost = existing?.avgCost ?? new client_1.Prisma.Decimal(0);
    const product = await tx.product.findUnique({
        where: { id: productId },
        select: { valuationMethod: true },
    });
    const isFifo = product?.valuationMethod === 'FIFO';
    const absQty = Math.abs(qtyDelta);
    let newQtyOnHand;
    let newAvgCost = currentAvgCost;
    if (qtyDelta > 0) {
        if (isFifo) {
            newQtyOnHand = await (0, inventoryValuation_1.applyFifoReceipt)(tx, {
                userId,
                productId,
                qty: absQty,
                landedUnitCost: unitCost,
                purchaseDate: receiptDate ?? new Date(),
                purchaseId: referenceId ?? '',
                currentQtyOnHand,
            });
        }
        else {
            const wac = (0, inventoryValuation_1.applyWacReceipt)({ quantityOnHand: currentQtyOnHand, avgCost: currentAvgCost }, absQty, unitCost);
            newQtyOnHand = wac.quantityOnHand;
            newAvgCost = wac.avgCost;
        }
    }
    else {
        if (isFifo) {
            const fifoResult = await (0, inventoryValuation_1.applyFifoIssue)(tx, {
                userId,
                productId,
                qty: absQty,
                currentQtyOnHand,
            });
            newQtyOnHand = fifoResult.newQtyOnHand;
        }
        else {
            const result = (0, inventoryValuation_1.applyWacIssue)({ quantityOnHand: currentQtyOnHand, avgCost: currentAvgCost }, absQty);
            newQtyOnHand = result.state.quantityOnHand;
            newAvgCost = result.state.avgCost;
        }
    }
    const nowIso = new Date().toISOString();
    const historyEntry = {
        unitId: extra?.unitId ?? null,
        quantity: previousQuantity,
        notes: extra?.notes ?? null,
        type,
        adjustment: qtyDelta,
        referenceType,
        referenceId: referenceId ?? null,
        createdBy: extra?.createdBy ?? null,
        createdAt: nowIso,
        updatedAt: nowIso,
    };
    const inventoryData = {
        quantity: previousQuantity + qtyDelta,
        quantityOnHand: newQtyOnHand,
        ...(isFifo ? {} : { avgCost: newAvgCost }),
    };
    if (existing) {
        const existingHistory = Array.isArray(existing.inventory_history)
            ? existing.inventory_history
            : [];
        await tx.inventory.update({
            where: { id: existing.id },
            data: {
                ...inventoryData,
                inventory_history: [
                    ...existingHistory,
                    historyEntry,
                ],
            },
        });
    }
    else {
        await tx.inventory.create({
            data: {
                productId,
                userId,
                ...inventoryData,
                inventory_history: [historyEntry],
            },
        });
    }
    return newQtyOnHand;
}
//# sourceMappingURL=stockAdjust.js.map