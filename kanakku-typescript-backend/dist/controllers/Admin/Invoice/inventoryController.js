"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.listInventory = listInventory;
exports.getInventoryHistory = getInventoryHistory;
exports.updateStock = updateStock;
const prisma_1 = require("../../../lib/prisma");
const tenantScope_1 = require("../../../lib/tenantScope");
const VALID_STOCK_TYPES = new Set([
    'stock_in',
    'stock_out',
    'adjustment',
]);
function handleUnauthorized(res, err) {
    if (err instanceof tenantScope_1.UnauthorizedError) {
        res.status(err.status).json({ success: false, message: err.message });
        return true;
    }
    return false;
}
function readHistoryArray(value) {
    if (Array.isArray(value)) {
        return value;
    }
    return [];
}
async function listInventory(req, res) {
    try {
        const scope = (0, tenantScope_1.tenantScope)(req);
        const { search = '', page = '1', limit = '10', } = req.query;
        const pageN = parseInt(String(page), 10) || 1;
        const limitN = parseInt(String(limit), 10) || 10;
        const skip = (pageN - 1) * limitN;
        const where = {
            ...scope,
        };
        if (search) {
            const matchingProducts = await prisma_1.prisma.product.findMany({
                where: {
                    OR: [
                        { name: { contains: search } },
                        { code: { contains: search } },
                    ],
                },
                select: { id: true },
            });
            where.productId = { in: matchingProducts.map((p) => p.id) };
        }
        const [totalCount, inventories] = await Promise.all([
            prisma_1.prisma.inventory.count({ where }),
            prisma_1.prisma.inventory.findMany({
                where,
                include: {
                    product: {
                        include: {
                            unit: { select: { unit_name: true, short_name: true } },
                        },
                    },
                },
                orderBy: { createdAt: 'desc' },
                skip,
                take: limitN,
            }),
        ]);
        const baseUrl = process.env.BASE_URL || 'http://localhost:3000';
        const inventoryList = inventories.map((inv) => ({
            id: inv.id,
            productId: inv.productId,
            quantity: inv.quantity,
            createdAt: inv.createdAt,
            productDetails: inv.product
                ? {
                    id: inv.product.id,
                    item_type: inv.product.item_type,
                    name: inv.product.name,
                    code: inv.product.code,
                    selling_price: Number(inv.product.selling_price),
                    purchase_price: Number(inv.product.purchase_price),
                    alert_quantity: inv.product.alert_quantity,
                    product_image: inv.product.product_image
                        ? `${baseUrl}${inv.product.product_image}`
                        : null,
                    unit_name: inv.product.unit?.short_name ?? null,
                    status: inv.product.status,
                    currencyCode: inv.product.currencyCode ?? null,
                }
                : null,
        }));
        res.status(200).json({
            success: true,
            message: 'Inventory list fetched successfully',
            data: inventoryList,
            pagination: {
                total: totalCount,
                page: pageN,
                limit: limitN,
                totalPages: Math.ceil(totalCount / limitN),
            },
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('Error fetching inventory list:', err);
        res.status(500).json({
            success: false,
            message: 'Error fetching inventory list',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function getInventoryHistory(req, res) {
    try {
        const { id } = req.params;
        const inventory = await prisma_1.prisma.inventory.findUnique({
            where: { id },
            include: {
                product: {
                    include: {
                        unit: { select: { unit_name: true } },
                    },
                },
            },
        });
        if (!inventory) {
            res.status(404).json({
                success: false,
                message: 'Inventory not found',
            });
            return;
        }
        if (inventory.isDeleted) {
            res.status(404).json({
                success: false,
                message: 'Inventory has been deleted',
            });
            return;
        }
        const defaultUnitName = inventory.product?.unit?.unit_name ?? null;
        const historyEntries = readHistoryArray(inventory.inventory_history);
        const createdByIds = Array.from(new Set(historyEntries
            .map((h) => h.createdBy)
            .filter((v) => typeof v === 'string' && v.length > 0)));
        const unitIds = Array.from(new Set(historyEntries
            .map((h) => h.unitId)
            .filter((v) => typeof v === 'string' && v.length > 0)));
        const [users, units] = await Promise.all([
            createdByIds.length > 0
                ? prisma_1.prisma.user.findMany({
                    where: { id: { in: createdByIds } },
                    select: { id: true, firstName: true, lastName: true, email: true },
                })
                : Promise.resolve([]),
            unitIds.length > 0
                ? prisma_1.prisma.unit.findMany({
                    where: { id: { in: unitIds } },
                    select: { id: true, unit_name: true },
                })
                : Promise.resolve([]),
        ]);
        const userMap = new Map(users.map((u) => [u.id, u]));
        const unitMap = new Map(units.map((u) => [u.id, u]));
        const historyData = historyEntries.map((history) => {
            let unitName = defaultUnitName;
            if (history.unitId && unitMap.has(history.unitId)) {
                unitName = unitMap.get(history.unitId)?.unit_name ?? unitName;
            }
            const creator = history.createdBy ? userMap.get(history.createdBy) : null;
            return {
                id: history._id,
                unitId: history.unitId,
                unitName,
                quantity: history.quantity,
                notes: history.notes,
                type: history.type,
                adjustment: history.adjustment,
                referenceId: history.referenceId,
                referenceType: history.referenceType,
                createdBy: creator
                    ? {
                        id: creator.id,
                        name: `${creator.firstName ?? ''} ${creator.lastName ?? ''}`.trim(),
                        email: creator.email,
                    }
                    : null,
                createdAt: history.createdAt,
                updatedAt: history.updatedAt,
            };
        });
        historyData.sort((a, b) => {
            const aTime = a.createdAt ? new Date(a.createdAt).getTime() : 0;
            const bTime = b.createdAt ? new Date(b.createdAt).getTime() : 0;
            return bTime - aTime;
        });
        res.status(200).json({
            success: true,
            message: 'Inventory history fetched successfully',
            data: {
                inventoryId: inventory.id,
                productId: inventory.product
                    ? {
                        id: inventory.product.id,
                        name: inventory.product.name,
                        code: inventory.product.code,
                        unitName: defaultUnitName,
                    }
                    : null,
                currentQuantity: inventory.quantity,
                quantityOnHand: Number(inventory.quantityOnHand),
                avgCost: Number(inventory.avgCost),
                valuationMethod: inventory.product?.valuationMethod ?? null,
                alertQuantity: inventory.product?.alert_quantity ?? null,
                currencyCode: inventory.product?.currencyCode ?? null,
                history: historyData,
            },
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('Error fetching inventory history:', err);
        res.status(500).json({
            success: false,
            message: 'Error fetching inventory history',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function updateStock(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { productId, quantity, type, notes } = req.body;
        if (!productId || typeof productId !== 'string') {
            res.status(400).json({ success: false, message: 'Invalid productId' });
            return;
        }
        const qty = Number(quantity);
        if (!qty || qty <= 0) {
            res.status(400).json({ success: false, message: 'Quantity must be greater than 0' });
            return;
        }
        if (!type || !VALID_STOCK_TYPES.has(type)) {
            res.status(400).json({ success: false, message: 'Invalid stock update type' });
            return;
        }
        const stockType = type;
        const result = await prisma_1.prisma.$transaction(async (tx) => {
            const product = await tx.product.findUnique({ where: { id: productId } });
            if (!product) {
                return { error: { status: 404, body: { success: false, message: 'Product not found' } } };
            }
            const existing = await tx.inventory.findFirst({
                where: { productId, userId, isDeleted: false },
            });
            const previousQuantity = existing?.quantity ?? 0;
            let newQuantity = previousQuantity;
            let adjustmentValue = qty;
            if (stockType === 'stock_in') {
                newQuantity = previousQuantity + qty;
            }
            else if (stockType === 'stock_out') {
                if (previousQuantity < qty) {
                    return {
                        error: {
                            status: 400,
                            body: {
                                success: false,
                                message: 'Not enough stock to remove',
                                currentStock: previousQuantity,
                                requested: qty,
                            },
                        },
                    };
                }
                newQuantity = previousQuantity - qty;
                adjustmentValue = -qty;
            }
            else if (stockType === 'adjustment') {
                newQuantity = previousQuantity + qty;
            }
            const nowIso = new Date().toISOString();
            const historyEntry = {
                unitId: product.unitId ?? null,
                quantity: previousQuantity,
                notes: notes || `${stockType.replace('_', ' ').toUpperCase()} performed`,
                type: stockType,
                adjustment: adjustmentValue,
                referenceId: null,
                referenceType: 'adjustment',
                createdBy: userId,
                createdAt: nowIso,
                updatedAt: nowIso,
            };
            let inventoryRow;
            let isNew = false;
            if (!existing) {
                isNew = true;
                inventoryRow = await tx.inventory.create({
                    data: {
                        productId,
                        quantity: newQuantity,
                        userId,
                        inventory_history: [historyEntry],
                        notes: '',
                    },
                });
            }
            else {
                const existingHistory = readHistoryArray(existing.inventory_history);
                inventoryRow = await tx.inventory.update({
                    where: { id: existing.id },
                    data: {
                        quantity: newQuantity,
                        inventory_history: [...existingHistory, historyEntry],
                    },
                });
            }
            return {
                ok: {
                    inventory: inventoryRow,
                    previousQuantity,
                    newQuantity,
                    adjustmentValue,
                    isNew,
                },
            };
        });
        if ('error' in result && result.error) {
            res.status(result.error.status).json(result.error.body);
            return;
        }
        if (!('ok' in result) || !result.ok) {
            res.status(500).json({ success: false, message: 'Error updating stock' });
            return;
        }
        const { inventory, previousQuantity, newQuantity, adjustmentValue, isNew } = result.ok;
        res.status(200).json({
            success: true,
            message: isNew
                ? 'Inventory created and stock added successfully'
                : 'Stock updated successfully',
            data: {
                id: inventory.id,
                productId: inventory.productId,
                previousQuantity,
                newQuantity,
                adjustment: adjustmentValue,
                type: stockType,
            },
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('Error updating stock:', err);
        res.status(500).json({
            success: false,
            message: 'Error updating stock',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
module.exports = {
    listInventory,
    getInventoryHistory,
    updateStock,
};
module.exports.listInventory = listInventory;
module.exports.getInventoryHistory = getInventoryHistory;
module.exports.updateStock = updateStock;
//# sourceMappingURL=inventoryController.js.map