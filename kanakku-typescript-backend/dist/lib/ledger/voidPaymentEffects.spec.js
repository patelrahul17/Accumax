"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const client_1 = require("@prisma/client");
const voidPaymentEffects_1 = require("./voidPaymentEffects");
function fakeTx() {
    const bankUpdates = [];
    const bankTxns = [];
    const pettyUpdates = [];
    const pettyTxns = [];
    const poison = () => { throw new Error('reversal must not query a cash line — gate on movedBankBalance'); };
    return {
        bankUpdates,
        bankTxns,
        pettyUpdates,
        pettyTxns,
        bankDetail: { update: vitest_1.vi.fn().mockImplementation(async (a) => { bankUpdates.push(a); return {}; }) },
        bankTransaction: {
            create: vitest_1.vi.fn().mockImplementation(async (a) => { bankTxns.push(a.data); return {}; }),
            findFirst: vitest_1.vi.fn().mockImplementation(poison),
        },
        pettyCash: {
            findFirst: vitest_1.vi.fn().mockResolvedValue({ id: 'pc1', currentBalance: 0 }),
            update: vitest_1.vi.fn().mockImplementation(async (a) => { pettyUpdates.push(a); return {}; }),
        },
        pettyCashTransaction: {
            create: vitest_1.vi.fn().mockImplementation(async (a) => { pettyTxns.push(a.data); return {}; }),
            findFirst: vitest_1.vi.fn().mockImplementation(poison),
        },
        journalEntry: { findFirst: vitest_1.vi.fn().mockResolvedValue(null), create: vitest_1.vi.fn(), update: vitest_1.vi.fn() },
        accountingPeriod: { findFirst: vitest_1.vi.fn().mockResolvedValue(null) },
    };
}
(0, vitest_1.beforeEach)(() => vitest_1.vi.clearAllMocks());
(0, vitest_1.describe)('voidPaymentEffects — FX base-currency reversal (record path, movedBankBalance=true)', () => {
    (0, vitest_1.it)('reverseInvoicePaymentEffects DECREMENTS bank by the base amount (100 USD @ 83 = 8300)', async () => {
        const tx = fakeTx();
        await (0, voidPaymentEffects_1.reverseInvoicePaymentEffects)(tx, {
            userId: 'u1',
            payment: {
                id: 'ip1', amount: '100', exchangeRate: '83', paymentModeId: 'pm1',
                bank: { id: 'b1', currentBalance: 10000 }, paymentMode: { slug: 'bank' },
                movedBankBalance: true,
            },
        });
        (0, vitest_1.expect)(tx.bankUpdates[0].data.currentBalance.toString()).toBe('1700');
        (0, vitest_1.expect)(tx.bankTxns[0].amount.toString()).toBe('8300');
    });
    (0, vitest_1.it)('reverseSupplierPaymentEffects INCREMENTS bank by the base amount (100 USD @ 83 = 8300)', async () => {
        const tx = fakeTx();
        await (0, voidPaymentEffects_1.reverseSupplierPaymentEffects)(tx, {
            userId: 'u1',
            payment: {
                id: 'sp1', paidAmount: '100', exchangeRate: '83', paymentModeId: 'pm1',
                sourceType: 'BANK', bank: { id: 'b1', currentBalance: 0 },
                movedBankBalance: true,
            },
        });
        (0, vitest_1.expect)(tx.bankUpdates[0].data.currentBalance.toString()).toBe('8300');
        (0, vitest_1.expect)(tx.bankTxns[0].amount.toString()).toBe('8300');
    });
    (0, vitest_1.it)('base-currency payment (no rate) reverses the raw amount unchanged', async () => {
        const tx = fakeTx();
        await (0, voidPaymentEffects_1.reverseInvoicePaymentEffects)(tx, {
            userId: 'u1',
            payment: {
                id: 'ip2', amount: '250.50', paymentModeId: 'pm1',
                bank: { id: 'b1', currentBalance: 1000 }, paymentMode: { slug: 'bank' },
                movedBankBalance: true,
            },
        });
        (0, vitest_1.expect)(tx.bankUpdates[0].data.currentBalance.toString()).toBe('749.5');
    });
});
(0, vitest_1.describe)('voidPaymentEffects — Prisma.Decimal money inputs (reproduces the live defect)', () => {
    (0, vitest_1.it)('reverseInvoicePaymentEffects moves the FULL Decimal amount, not 0 (record path)', async () => {
        const tx = fakeTx();
        await (0, voidPaymentEffects_1.reverseInvoicePaymentEffects)(tx, {
            userId: 'u1',
            payment: {
                id: 'ip-dec', amount: new client_1.Prisma.Decimal('1000'), paymentModeId: 'pm1',
                bank: { id: 'b1', currentBalance: new client_1.Prisma.Decimal('290047.5') },
                paymentMode: { slug: 'bank' },
                movedBankBalance: true,
            },
        });
        (0, vitest_1.expect)(tx.bankUpdates[0].data.currentBalance.toString()).toBe('289047.5');
        (0, vitest_1.expect)(tx.bankTxns[0].amount.toString()).toBe('1000');
    });
    (0, vitest_1.it)('reverseSupplierPaymentEffects moves the FULL Decimal paidAmount, not 0 (record path)', async () => {
        const tx = fakeTx();
        await (0, voidPaymentEffects_1.reverseSupplierPaymentEffects)(tx, {
            userId: 'u1',
            payment: {
                id: 'sp-dec', paidAmount: new client_1.Prisma.Decimal('1000'), paymentModeId: 'pm1',
                sourceType: 'BANK', bank: { id: 'b1', currentBalance: new client_1.Prisma.Decimal('290047.5') },
                movedBankBalance: true,
            },
        });
        (0, vitest_1.expect)(tx.bankUpdates[0].data.currentBalance.toString()).toBe('291047.5');
        (0, vitest_1.expect)(tx.bankTxns[0].amount.toString()).toBe('1000');
    });
    (0, vitest_1.it)('reverseSupplierPaymentEffects (PETTY_CASH) restores the FULL Decimal paidAmount', async () => {
        const tx = fakeTx();
        await (0, voidPaymentEffects_1.reverseSupplierPaymentEffects)(tx, {
            userId: 'u1',
            payment: {
                id: 'sp-petty-dec', paidAmount: new client_1.Prisma.Decimal('30'), paymentModeId: null,
                sourceType: 'PETTY_CASH', bank: null,
                movedBankBalance: true,
            },
        });
        (0, vitest_1.expect)(tx.pettyUpdates[0].data.currentBalance.toString()).toBe('30');
        (0, vitest_1.expect)(tx.pettyTxns[0].amount.toString()).toBe('30');
    });
    (0, vitest_1.it)('FX: Decimal amount × Decimal rate reverses amount×rate in base', async () => {
        const tx = fakeTx();
        await (0, voidPaymentEffects_1.reverseInvoicePaymentEffects)(tx, {
            userId: 'u1',
            payment: {
                id: 'ip-dec-fx', amount: new client_1.Prisma.Decimal('100'),
                exchangeRate: new client_1.Prisma.Decimal('83'), paymentModeId: 'pm1',
                bank: { id: 'b1', currentBalance: new client_1.Prisma.Decimal('10000') },
                paymentMode: { slug: 'bank' },
                movedBankBalance: true,
            },
        });
        (0, vitest_1.expect)(tx.bankUpdates[0].data.currentBalance.toString()).toBe('1700');
        (0, vitest_1.expect)(tx.bankTxns[0].amount.toString()).toBe('8300');
    });
});
(0, vitest_1.describe)('voidPaymentEffects — finding 1 REFIX: gate on movedBankBalance, NOT a bank line', () => {
    (0, vitest_1.it)('reverseInvoicePaymentEffects skips the register for an explain-flow receipt (movedBankBalance=false)', async () => {
        const tx = fakeTx();
        await (0, voidPaymentEffects_1.reverseInvoicePaymentEffects)(tx, {
            userId: 'u1',
            payment: {
                id: 'ip-explain', amount: '100', exchangeRate: '83', paymentModeId: 'pm1',
                bank: { id: 'b1', currentBalance: 10000 }, paymentMode: { slug: 'bank' },
                movedBankBalance: false,
            },
        });
        (0, vitest_1.expect)(tx.bankUpdates).toHaveLength(0);
        (0, vitest_1.expect)(tx.bankTxns).toHaveLength(0);
        (0, vitest_1.expect)(tx.bankDetail.update).not.toHaveBeenCalled();
        (0, vitest_1.expect)(tx.bankTransaction.findFirst).not.toHaveBeenCalled();
    });
    (0, vitest_1.it)('reverseInvoicePaymentEffects treats a missing flag as "did not move" (undefined → skip)', async () => {
        const tx = fakeTx();
        await (0, voidPaymentEffects_1.reverseInvoicePaymentEffects)(tx, {
            userId: 'u1',
            payment: {
                id: 'ip-none', amount: '100', paymentModeId: 'pm1',
                bank: { id: 'b1', currentBalance: 10000 }, paymentMode: { slug: 'bank' },
            },
        });
        (0, vitest_1.expect)(tx.bankUpdates).toHaveLength(0);
    });
    (0, vitest_1.it)('reverseSupplierPaymentEffects (BANK) skips the register for an explain-flow bill payment', async () => {
        const tx = fakeTx();
        await (0, voidPaymentEffects_1.reverseSupplierPaymentEffects)(tx, {
            userId: 'u1',
            payment: {
                id: 'sp-explain', paidAmount: '500', paymentModeId: 'pm1',
                sourceType: 'BANK', bank: { id: 'b1', currentBalance: 2000 },
                movedBankBalance: false,
            },
        });
        (0, vitest_1.expect)(tx.bankUpdates).toHaveLength(0);
        (0, vitest_1.expect)(tx.bankTxns).toHaveLength(0);
        (0, vitest_1.expect)(tx.bankTransaction.findFirst).not.toHaveBeenCalled();
    });
    (0, vitest_1.it)('reverseSupplierPaymentEffects (BANK) still moves the register for a record-path payment', async () => {
        const tx = fakeTx();
        await (0, voidPaymentEffects_1.reverseSupplierPaymentEffects)(tx, {
            userId: 'u1',
            payment: {
                id: 'sp-record', paidAmount: '500', paymentModeId: 'pm1',
                sourceType: 'BANK', bank: { id: 'b1', currentBalance: 2000 },
                movedBankBalance: true,
            },
        });
        (0, vitest_1.expect)(tx.bankUpdates[0].data.currentBalance.toString()).toBe('2500');
        (0, vitest_1.expect)(tx.bankTxns[0].amount.toString()).toBe('500');
    });
    (0, vitest_1.it)('reverseSupplierPaymentEffects (PETTY_CASH) skips when the payment did not move the register', async () => {
        const tx = fakeTx();
        await (0, voidPaymentEffects_1.reverseSupplierPaymentEffects)(tx, {
            userId: 'u1',
            payment: {
                id: 'sp-petty-explain', paidAmount: '30', paymentModeId: null,
                sourceType: 'PETTY_CASH', bank: null,
                movedBankBalance: false,
            },
        });
        (0, vitest_1.expect)(tx.pettyUpdates).toHaveLength(0);
        (0, vitest_1.expect)(tx.pettyCashTransaction.create).not.toHaveBeenCalled();
    });
    (0, vitest_1.it)('reverseSupplierPaymentEffects (PETTY_CASH) moves the register for a record-path petty payment', async () => {
        const tx = fakeTx();
        await (0, voidPaymentEffects_1.reverseSupplierPaymentEffects)(tx, {
            userId: 'u1',
            payment: {
                id: 'sp-petty-record', paidAmount: '30', paymentModeId: null,
                sourceType: 'PETTY_CASH', bank: null,
                movedBankBalance: true,
            },
        });
        (0, vitest_1.expect)(tx.pettyUpdates[0].data.currentBalance.toString()).toBe('30');
        (0, vitest_1.expect)(tx.pettyCashTransaction.create).toHaveBeenCalled();
    });
});
//# sourceMappingURL=voidPaymentEffects.spec.js.map