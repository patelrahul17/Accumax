"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const client_1 = require("@prisma/client");
vitest_1.vi.mock('../ledger/inventoryValuation', () => ({
    applyWacReceipt: vitest_1.vi.fn(),
    applyWacIssue: vitest_1.vi.fn(),
    applyFifoReceipt: vitest_1.vi.fn(),
    applyFifoIssue: vitest_1.vi.fn(),
}));
const inventoryValuation_1 = require("../ledger/inventoryValuation");
const stockAdjust_1 = require("./stockAdjust");
const D = (v) => new client_1.Prisma.Decimal(v);
function makeInventoryRow(qty = 10, qoh = '10', avg = '5') {
    return {
        id: 'inv-1',
        productId: 'prod-1',
        userId: 'user-1',
        quantity: qty,
        quantityOnHand: D(qoh),
        avgCost: D(avg),
        inventory_history: [],
        isDeleted: false,
        notes: null,
        createdAt: new Date(),
        updatedAt: new Date(),
    };
}
function makeTx(opts) {
    const createdRows = [];
    const updatedRows = [];
    return {
        createdRows,
        updatedRows,
        product: {
            findUnique: vitest_1.vi.fn().mockResolvedValue(opts.productValuationMethod !== undefined
                ? { valuationMethod: opts.productValuationMethod }
                : { valuationMethod: null }),
        },
        inventory: {
            findFirst: vitest_1.vi.fn().mockResolvedValue(opts.existingRow ?? null),
            create: vitest_1.vi.fn().mockImplementation(async ({ data }) => {
                const row = { id: 'inv-new', ...data };
                createdRows.push(row);
                return row;
            }),
            update: vitest_1.vi.fn().mockImplementation(async ({ where, data }) => {
                const row = { id: where.id, ...data };
                updatedRows.push({ id: where.id, data });
                return row;
            }),
        },
        inventoryCostLayer: {
            create: vitest_1.vi.fn().mockResolvedValue({ id: 'layer-1' }),
            findMany: vitest_1.vi.fn().mockResolvedValue([]),
            update: vitest_1.vi.fn().mockResolvedValue({}),
        },
    };
}
(0, vitest_1.beforeEach)(() => {
    vitest_1.vi.resetAllMocks();
});
(0, vitest_1.describe)('applyStockAdjustment — stock_in (positive delta)', () => {
    (0, vitest_1.it)('increments legacy quantity and quantityOnHand via WAC receipt, appends stock_in history', async () => {
        const existing = makeInventoryRow(10, '10', '5');
        const wacResult = { quantityOnHand: D('15'), avgCost: D('6') };
        vitest_1.vi.mocked(inventoryValuation_1.applyWacReceipt).mockReturnValue(wacResult);
        const tx = makeTx({ existingRow: existing });
        await (0, stockAdjust_1.applyStockAdjustment)(tx, {
            productId: 'prod-1',
            userId: 'user-1',
            qtyDelta: 5,
            type: 'stock_in',
            referenceType: 'purchase',
            referenceId: 'pur-42',
            unitCost: 8,
        });
        (0, vitest_1.expect)(inventoryValuation_1.applyWacReceipt).toHaveBeenCalledWith({ quantityOnHand: D('10'), avgCost: D('5') }, 5, 8);
        (0, vitest_1.expect)(tx.inventory.update).toHaveBeenCalledOnce();
        const { data } = tx.updatedRows[0];
        const d = data;
        (0, vitest_1.expect)(d['quantity']).toBe(10 + 5);
        (0, vitest_1.expect)(d['quantityOnHand'].equals(D('15'))).toBe(true);
        (0, vitest_1.expect)(d['avgCost'].equals(D('6'))).toBe(true);
        const history = d['inventory_history'];
        (0, vitest_1.expect)(history).toHaveLength(1);
        const entry = history[0];
        (0, vitest_1.expect)(entry['type']).toBe('stock_in');
        (0, vitest_1.expect)(entry['referenceType']).toBe('purchase');
        (0, vitest_1.expect)(entry['referenceId']).toBe('pur-42');
        (0, vitest_1.expect)(entry['adjustment']).toBe(5);
    });
});
(0, vitest_1.describe)('applyStockAdjustment — stock_out (negative delta)', () => {
    (0, vitest_1.it)('decrements legacy quantity and quantityOnHand via WAC issue, appends stock_out history', async () => {
        const existing = makeInventoryRow(10, '10', '5');
        const wacResult = { state: { quantityOnHand: D('7'), avgCost: D('5') }, cogs: D('15') };
        vitest_1.vi.mocked(inventoryValuation_1.applyWacIssue).mockReturnValue(wacResult);
        const tx = makeTx({ existingRow: existing });
        await (0, stockAdjust_1.applyStockAdjustment)(tx, {
            productId: 'prod-1',
            userId: 'user-1',
            qtyDelta: -3,
            type: 'stock_out',
            referenceType: 'invoice',
            referenceId: 'inv-99',
        });
        (0, vitest_1.expect)(inventoryValuation_1.applyWacIssue).toHaveBeenCalledWith({ quantityOnHand: D('10'), avgCost: D('5') }, 3);
        (0, vitest_1.expect)(tx.inventory.update).toHaveBeenCalledOnce();
        const { data } = tx.updatedRows[0];
        const d = data;
        (0, vitest_1.expect)(d['quantity']).toBe(10 + (-3));
        (0, vitest_1.expect)(d['quantityOnHand'].equals(D('7'))).toBe(true);
        const history = d['inventory_history'];
        (0, vitest_1.expect)(history).toHaveLength(1);
        const entry = history[0];
        (0, vitest_1.expect)(entry['type']).toBe('stock_out');
        (0, vitest_1.expect)(entry['referenceType']).toBe('invoice');
        (0, vitest_1.expect)(entry['referenceId']).toBe('inv-99');
        (0, vitest_1.expect)(entry['adjustment']).toBe(3);
    });
});
(0, vitest_1.describe)('applyStockAdjustment — auto-create missing row', () => {
    (0, vitest_1.it)('creates the inventory row when none exists (stock_in)', async () => {
        const wacResult = { quantityOnHand: D('5'), avgCost: D('10') };
        vitest_1.vi.mocked(inventoryValuation_1.applyWacReceipt).mockReturnValue(wacResult);
        const tx = makeTx({ existingRow: null });
        await (0, stockAdjust_1.applyStockAdjustment)(tx, {
            productId: 'prod-new',
            userId: 'user-1',
            qtyDelta: 5,
            type: 'stock_in',
            referenceType: 'purchase',
            referenceId: 'pur-new',
            unitCost: 10,
        });
        (0, vitest_1.expect)(tx.inventory.create).toHaveBeenCalledOnce();
        (0, vitest_1.expect)(tx.inventory.update).not.toHaveBeenCalled();
        const created = tx.createdRows[0];
        (0, vitest_1.expect)(created['productId']).toBe('prod-new');
        (0, vitest_1.expect)(created['userId']).toBe('user-1');
        (0, vitest_1.expect)(created['quantity']).toBe(5);
        const history = created['inventory_history'];
        (0, vitest_1.expect)(history).toHaveLength(1);
        (0, vitest_1.expect)(history[0]['type']).toBe('stock_in');
        (0, vitest_1.expect)(history[0]['referenceType']).toBe('purchase');
        (0, vitest_1.expect)(history[0]['referenceId']).toBe('pur-new');
    });
    (0, vitest_1.it)('creates the inventory row when none exists (stock_out allows negative)', async () => {
        const wacResult = { state: { quantityOnHand: D('-3'), avgCost: D('0') }, cogs: D('0') };
        vitest_1.vi.mocked(inventoryValuation_1.applyWacIssue).mockReturnValue(wacResult);
        const tx = makeTx({ existingRow: null });
        await (0, stockAdjust_1.applyStockAdjustment)(tx, {
            productId: 'prod-new',
            userId: 'user-1',
            qtyDelta: -3,
            type: 'stock_out',
            referenceType: 'invoice',
            referenceId: 'inv-out',
        });
        (0, vitest_1.expect)(tx.inventory.create).toHaveBeenCalledOnce();
        const created = tx.createdRows[0];
        (0, vitest_1.expect)(created['quantity']).toBe(-3);
        const history = created['inventory_history'];
        (0, vitest_1.expect)(history[0]['type']).toBe('stock_out');
    });
});
(0, vitest_1.describe)('applyStockAdjustment — history entry shape', () => {
    (0, vitest_1.it)('carries referenceType and referenceId in history entry', async () => {
        const existing = makeInventoryRow(20, '20', '8');
        vitest_1.vi.mocked(inventoryValuation_1.applyWacReceipt).mockReturnValue({ quantityOnHand: D('22'), avgCost: D('8') });
        const tx = makeTx({ existingRow: existing });
        await (0, stockAdjust_1.applyStockAdjustment)(tx, {
            productId: 'prod-1',
            userId: 'user-1',
            qtyDelta: 2,
            type: 'stock_in',
            referenceType: 'return_',
            referenceId: 'ret-007',
            unitCost: 8,
        });
        const { data } = tx.updatedRows[0];
        const d = data;
        const history = d['inventory_history'];
        const entry = history[0];
        (0, vitest_1.expect)(entry['referenceType']).toBe('return_');
        (0, vitest_1.expect)(entry['referenceId']).toBe('ret-007');
        (0, vitest_1.expect)(entry['type']).toBe('stock_in');
        (0, vitest_1.expect)(entry['adjustment']).toBe(2);
    });
    (0, vitest_1.it)('appends to existing history, does not overwrite', async () => {
        const existingHistory = [
            { type: 'stock_in', referenceType: 'purchase', referenceId: 'pur-old', adjustment: 10, quantity: 0, notes: 'prior' },
        ];
        const existing = {
            ...makeInventoryRow(10, '10', '5'),
            inventory_history: existingHistory,
        };
        vitest_1.vi.mocked(inventoryValuation_1.applyWacReceipt).mockReturnValue({ quantityOnHand: D('13'), avgCost: D('5') });
        const tx = makeTx({ existingRow: existing });
        await (0, stockAdjust_1.applyStockAdjustment)(tx, {
            productId: 'prod-1',
            userId: 'user-1',
            qtyDelta: 3,
            type: 'stock_in',
            referenceType: 'purchase',
            referenceId: 'pur-new',
            unitCost: 5,
        });
        const { data } = tx.updatedRows[0];
        const d = data;
        const history = d['inventory_history'];
        (0, vitest_1.expect)(history).toHaveLength(2);
        (0, vitest_1.expect)(history[0]['referenceId']).toBe('pur-old');
        (0, vitest_1.expect)(history[1]['referenceId']).toBe('pur-new');
    });
    (0, vitest_1.it)('spreads extra fields (unitId, notes, createdBy) into history entry', async () => {
        const existing = makeInventoryRow(5, '5', '10');
        vitest_1.vi.mocked(inventoryValuation_1.applyWacReceipt).mockReturnValue({ quantityOnHand: D('10'), avgCost: D('10') });
        const tx = makeTx({ existingRow: existing });
        await (0, stockAdjust_1.applyStockAdjustment)(tx, {
            productId: 'prod-1',
            userId: 'user-1',
            qtyDelta: 5,
            type: 'stock_in',
            referenceType: 'purchase',
            referenceId: 'pur-extra',
            unitCost: 10,
            extra: { unitId: 'unit-kg', notes: 'Stock in from purchase pur-extra', createdBy: 'user-1' },
        });
        const { data } = tx.updatedRows[0];
        const d = data;
        const history = d['inventory_history'];
        const entry = history[0];
        (0, vitest_1.expect)(entry['unitId']).toBe('unit-kg');
        (0, vitest_1.expect)(entry['notes']).toBe('Stock in from purchase pur-extra');
        (0, vitest_1.expect)(entry['createdBy']).toBe('user-1');
    });
});
(0, vitest_1.describe)('applyStockAdjustment — adjustment type', () => {
    (0, vitest_1.it)('positive adjustment treated as receipt', async () => {
        const existing = makeInventoryRow(5, '5', '10');
        vitest_1.vi.mocked(inventoryValuation_1.applyWacReceipt).mockReturnValue({ quantityOnHand: D('8'), avgCost: D('10') });
        const tx = makeTx({ existingRow: existing });
        await (0, stockAdjust_1.applyStockAdjustment)(tx, {
            productId: 'prod-1',
            userId: 'user-1',
            qtyDelta: 3,
            type: 'adjustment',
            referenceType: 'adjustment',
        });
        (0, vitest_1.expect)(inventoryValuation_1.applyWacReceipt).toHaveBeenCalled();
        const { data } = tx.updatedRows[0];
        const d = data;
        const history = d['inventory_history'];
        (0, vitest_1.expect)(history[0]['type']).toBe('adjustment');
    });
});
(0, vitest_1.describe)('applyStockAdjustment — FIFO receipt', () => {
    (0, vitest_1.it)('calls applyFifoReceipt when valuationMethod===FIFO (stock_in)', async () => {
        const existing = makeInventoryRow(10, '10', '5');
        const newQtyOnHand = D('15');
        vitest_1.vi.mocked(inventoryValuation_1.applyFifoReceipt).mockResolvedValue(newQtyOnHand);
        const tx = makeTx({ existingRow: existing, productValuationMethod: 'FIFO' });
        await (0, stockAdjust_1.applyStockAdjustment)(tx, {
            productId: 'prod-1',
            userId: 'user-1',
            qtyDelta: 5,
            type: 'stock_in',
            referenceType: 'purchase',
            referenceId: 'pur-fifo',
            unitCost: 12,
            receiptDate: new Date('2026-01-01'),
        });
        (0, vitest_1.expect)(inventoryValuation_1.applyFifoReceipt).toHaveBeenCalledOnce();
        (0, vitest_1.expect)(inventoryValuation_1.applyWacReceipt).not.toHaveBeenCalled();
        (0, vitest_1.expect)(tx.inventory.update).toHaveBeenCalledOnce();
        const { data } = tx.updatedRows[0];
        const d = data;
        (0, vitest_1.expect)(d['avgCost']).toBeUndefined();
        (0, vitest_1.expect)(d['quantityOnHand'].equals(newQtyOnHand)).toBe(true);
        (0, vitest_1.expect)(d['quantity']).toBe(15);
    });
    (0, vitest_1.it)('auto-creates the row via FIFO when no existing row', async () => {
        const newQtyOnHand = D('7');
        vitest_1.vi.mocked(inventoryValuation_1.applyFifoReceipt).mockResolvedValue(newQtyOnHand);
        const tx = makeTx({ existingRow: null, productValuationMethod: 'FIFO' });
        await (0, stockAdjust_1.applyStockAdjustment)(tx, {
            productId: 'prod-new',
            userId: 'user-1',
            qtyDelta: 7,
            type: 'stock_in',
            referenceType: 'purchase',
            referenceId: 'pur-fifo-new',
            unitCost: 9,
        });
        (0, vitest_1.expect)(tx.inventory.create).toHaveBeenCalledOnce();
        (0, vitest_1.expect)(tx.inventory.update).not.toHaveBeenCalled();
        const created = tx.createdRows[0];
        (0, vitest_1.expect)(created['quantity']).toBe(7);
        (0, vitest_1.expect)(created['avgCost']).toBeUndefined();
    });
});
(0, vitest_1.describe)('applyStockAdjustment — FIFO issue', () => {
    (0, vitest_1.it)('calls applyFifoIssue when valuationMethod===FIFO (stock_out)', async () => {
        const existing = makeInventoryRow(10, '10', '5');
        const fifoResult = { cogs: D('30'), newQtyOnHand: D('7') };
        vitest_1.vi.mocked(inventoryValuation_1.applyFifoIssue).mockResolvedValue(fifoResult);
        const tx = makeTx({ existingRow: existing, productValuationMethod: 'FIFO' });
        await (0, stockAdjust_1.applyStockAdjustment)(tx, {
            productId: 'prod-1',
            userId: 'user-1',
            qtyDelta: -3,
            type: 'stock_out',
            referenceType: 'invoice',
            referenceId: 'inv-fifo',
        });
        (0, vitest_1.expect)(inventoryValuation_1.applyFifoIssue).toHaveBeenCalledOnce();
        (0, vitest_1.expect)(inventoryValuation_1.applyWacIssue).not.toHaveBeenCalled();
        (0, vitest_1.expect)(tx.inventory.update).toHaveBeenCalledOnce();
        const { data } = tx.updatedRows[0];
        const d = data;
        (0, vitest_1.expect)(d['quantity']).toBe(7);
        (0, vitest_1.expect)(d['quantityOnHand'].equals(D('7'))).toBe(true);
        (0, vitest_1.expect)(d['avgCost']).toBeUndefined();
    });
});
(0, vitest_1.describe)('applyStockAdjustment — return_ restock at book cost (WAC stable)', () => {
    (0, vitest_1.it)('passes unitCost=avgCost to applyWacReceipt so blending leaves avgCost unchanged', async () => {
        const existing = makeInventoryRow(10, '10', '8');
        const wacResult = { quantityOnHand: D('12'), avgCost: D('8') };
        vitest_1.vi.mocked(inventoryValuation_1.applyWacReceipt).mockReturnValue(wacResult);
        const tx = makeTx({ existingRow: existing });
        await (0, stockAdjust_1.applyStockAdjustment)(tx, {
            productId: 'prod-1',
            userId: 'user-1',
            qtyDelta: 2,
            type: 'stock_in',
            referenceType: 'return_',
            referenceId: 'cn-001',
            unitCost: 8,
        });
        (0, vitest_1.expect)(inventoryValuation_1.applyWacReceipt).toHaveBeenCalledWith({ quantityOnHand: D('10'), avgCost: D('8') }, 2, 8);
        const { data } = tx.updatedRows[0];
        const d = data;
        (0, vitest_1.expect)(d['avgCost'].equals(D('8'))).toBe(true);
    });
});
//# sourceMappingURL=stockAdjust.spec.js.map