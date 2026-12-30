"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const client_1 = require("@prisma/client");
const stockAdjust_1 = require("./stockAdjust");
const D = (v) => new client_1.Prisma.Decimal(v);
function makeTx(opts) {
    const product = {
        findUnique: vitest_1.vi.fn().mockResolvedValue({
            valuationMethod: opts.valuationMethod ?? null,
            purchase_price: opts.purchasePrice != null ? D(opts.purchasePrice) : null,
        }),
    };
    const inventory = {
        findFirst: vitest_1.vi.fn().mockResolvedValue(opts.avgCost != null ? { avgCost: D(opts.avgCost) } : null),
    };
    const inventoryCostLayer = {
        findFirst: vitest_1.vi.fn().mockResolvedValue(opts.layerUnitCost != null ? { unitCost: D(opts.layerUnitCost) } : null),
    };
    return { product, inventory, inventoryCostLayer };
}
(0, vitest_1.describe)('resolveRestockUnitCost — WAC', () => {
    (0, vitest_1.it)('returns current avgCost (blend no-op → valuation-neutral)', async () => {
        const tx = makeTx({ valuationMethod: 'WAC', avgCost: '8' });
        const cost = await (0, stockAdjust_1.resolveRestockUnitCost)(tx, { productId: 'p1', userId: 'u1' });
        (0, vitest_1.expect)(cost).toBe(8);
        (0, vitest_1.expect)(tx.inventoryCostLayer.findFirst).not.toHaveBeenCalled();
    });
    (0, vitest_1.it)('returns 0 when no inventory row exists', async () => {
        const tx = makeTx({ valuationMethod: 'WAC', avgCost: null });
        const cost = await (0, stockAdjust_1.resolveRestockUnitCost)(tx, { productId: 'p1', userId: 'u1' });
        (0, vitest_1.expect)(cost).toBe(0);
    });
    (0, vitest_1.it)('treats null valuationMethod (legacy) as WAC', async () => {
        const tx = makeTx({ valuationMethod: null, avgCost: '12' });
        const cost = await (0, stockAdjust_1.resolveRestockUnitCost)(tx, { productId: 'p1', userId: 'u1' });
        (0, vitest_1.expect)(cost).toBe(12);
    });
});
(0, vitest_1.describe)('resolveRestockUnitCost — FIFO', () => {
    (0, vitest_1.it)('uses the most-recent cost-layer unitCost (never avgCost, never 0)', async () => {
        const tx = makeTx({ valuationMethod: 'FIFO', layerUnitCost: '7.5', avgCost: '0' });
        const cost = await (0, stockAdjust_1.resolveRestockUnitCost)(tx, { productId: 'p1', userId: 'u1' });
        (0, vitest_1.expect)(cost).toBe(7.5);
        (0, vitest_1.expect)(tx.inventory.findFirst).not.toHaveBeenCalled();
    });
    (0, vitest_1.it)('falls back to product.purchase_price when no layer exists', async () => {
        const tx = makeTx({ valuationMethod: 'FIFO', layerUnitCost: null, purchasePrice: '9' });
        const cost = await (0, stockAdjust_1.resolveRestockUnitCost)(tx, { productId: 'p1', userId: 'u1' });
        (0, vitest_1.expect)(cost).toBe(9);
    });
    (0, vitest_1.it)('falls back to 0 only when neither layer nor purchase_price exists', async () => {
        const tx = makeTx({ valuationMethod: 'FIFO', layerUnitCost: null, purchasePrice: null });
        const cost = await (0, stockAdjust_1.resolveRestockUnitCost)(tx, { productId: 'p1', userId: 'u1' });
        (0, vitest_1.expect)(cost).toBe(0);
    });
});
//# sourceMappingURL=resolveRestockUnitCost.spec.js.map