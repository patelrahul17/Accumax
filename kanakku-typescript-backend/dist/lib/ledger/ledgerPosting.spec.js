"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const ledgerPosting_1 = require("./ledgerPosting");
const buildLines_1 = require("./buildLines");
function fakeTx(opts = {}) {
    const createCalls = [];
    return {
        createCalls,
        companySettings: {
            findFirst: vitest_1.vi.fn().mockResolvedValue({
                ledgerInitialized: opts.initialized ?? true,
                goLiveDate: opts.goLive ? new Date(opts.goLive) : new Date('2026-01-01'),
            }),
        },
        ledgerAccountMapping: {
            findMany: vitest_1.vi.fn().mockResolvedValue([
                { roleKey: 'AR', accountId: 'a-ar' }, { roleKey: 'AP', accountId: 'a-ap' },
                { roleKey: 'SALES_REVENUE', accountId: 'a-rev' }, { roleKey: 'SALES_RETURNS', accountId: 'a-ret' },
                { roleKey: 'OUTPUT_TAX', accountId: 'a-otax' }, { roleKey: 'INPUT_TAX', accountId: 'a-itax' },
                { roleKey: 'PURCHASES', accountId: 'a-pur' }, { roleKey: 'INVENTORY', accountId: 'a-inv' },
                { roleKey: 'BANK', accountId: 'a-bank' }, { roleKey: 'CASH', accountId: 'a-cash' },
                { roleKey: 'COGS', accountId: 'a-cogs' }, { roleKey: 'FX_GAIN_LOSS', accountId: 'a-fx' },
                { roleKey: 'FIXED_ASSET', accountId: 'a-fa' },
                { roleKey: 'ACCUMULATED_DEPRECIATION', accountId: 'a-ad' },
                { roleKey: 'DEPRECIATION_EXPENSE', accountId: 'a-de' },
                { roleKey: 'GAIN_ON_DISPOSAL', accountId: 'a-gain' },
                { roleKey: 'LOSS_ON_DISPOSAL', accountId: 'a-loss' },
            ]),
        },
        accountingPeriod: { findFirst: vitest_1.vi.fn().mockResolvedValue(null) },
        journalEntry: {
            findFirst: vitest_1.vi.fn().mockResolvedValue(null),
            create: vitest_1.vi.fn().mockImplementation(async ({ data }) => { createCalls.push(data); return { id: 'je1', ...data }; }),
        },
    };
}
(0, vitest_1.describe)('cashRoleFor', () => {
    (0, vitest_1.it)('maps cash slug and petty cash to CASH, else BANK', () => {
        (0, vitest_1.expect)((0, ledgerPosting_1.cashRoleFor)({ paymentModeSlug: 'cash' })).toBe('CASH');
        (0, vitest_1.expect)((0, ledgerPosting_1.cashRoleFor)({ sourceType: 'PETTY_CASH' })).toBe('CASH');
        (0, vitest_1.expect)((0, ledgerPosting_1.cashRoleFor)({ paymentModeSlug: 'bank-transfer' })).toBe('BANK');
        (0, vitest_1.expect)((0, ledgerPosting_1.cashRoleFor)({})).toBe('BANK');
    });
});
(0, vitest_1.describe)('ledgerPosting (gated)', () => {
    (0, vitest_1.it)('no-ops when ledger not initialized', async () => {
        const tx = fakeTx({ initialized: false });
        await (0, ledgerPosting_1.postInvoiceIssued)(tx, { userId: 'u1', invoiceId: 'i1', date: new Date('2026-06-01'), total: '118', tax: '18' });
        (0, vitest_1.expect)(tx.journalEntry.create).not.toHaveBeenCalled();
    });
    (0, vitest_1.it)('no-ops when date before go-live', async () => {
        const tx = fakeTx({ goLive: '2026-07-01' });
        await (0, ledgerPosting_1.postInvoiceIssued)(tx, { userId: 'u1', invoiceId: 'i1', date: new Date('2026-06-01'), total: '118', tax: '18' });
        (0, vitest_1.expect)(tx.journalEntry.create).not.toHaveBeenCalled();
    });
    (0, vitest_1.it)('posts invoice.issued: Dr AR total, Cr revenue net, Cr output tax', async () => {
        const tx = fakeTx();
        await (0, ledgerPosting_1.postInvoiceIssued)(tx, { userId: 'u1', invoiceId: 'i1', date: new Date('2026-06-01'), total: '118', tax: '18' });
        const data = tx.createCalls[0];
        (0, vitest_1.expect)(data).toMatchObject({ sourceType: 'Invoice', sourceId: 'i1', event: 'issued' });
        const byAcc = Object.fromEntries(data.lines.create.map((l) => [l.accountId, l]));
        (0, vitest_1.expect)(byAcc['a-ar']).toMatchObject({ debit: '118.0000' });
        (0, vitest_1.expect)(byAcc['a-rev']).toMatchObject({ credit: '100.0000' });
        (0, vitest_1.expect)(byAcc['a-otax']).toMatchObject({ credit: '18.0000' });
    });
    (0, vitest_1.it)('posts invoice.payment into BANK', async () => {
        const tx = fakeTx();
        await (0, ledgerPosting_1.postInvoicePayment)(tx, { userId: 'u1', invoiceId: 'i1', paymentId: 'p1', date: new Date('2026-06-02'), amount: '50', paymentModeSlug: 'neft' });
        const data = tx.createCalls[0];
        (0, vitest_1.expect)(data).toMatchObject({ sourceType: 'InvoicePayment', sourceId: 'p1', event: 'payment' });
        const byAcc = Object.fromEntries(data.lines.create.map((l) => [l.accountId, l]));
        (0, vitest_1.expect)(byAcc['a-bank']).toMatchObject({ debit: '50.0000' });
        (0, vitest_1.expect)(byAcc['a-ar']).toMatchObject({ credit: '50.0000' });
    });
    (0, vitest_1.it)('posts purchase.received split across inventory + purchases', async () => {
        const tx = fakeTx();
        await (0, ledgerPosting_1.postPurchaseReceived)(tx, {
            userId: 'u1', purchaseId: 'pu1', date: new Date('2026-06-03'),
            total: '236', tax: '36', inventoryNet: '120', expenseNet: '80',
        });
        const data = tx.createCalls[0];
        const byAcc = Object.fromEntries(data.lines.create.map((l) => [l.accountId, l]));
        (0, vitest_1.expect)(byAcc['a-inv']).toMatchObject({ debit: '120.0000' });
        (0, vitest_1.expect)(byAcc['a-pur']).toMatchObject({ debit: '80.0000' });
        (0, vitest_1.expect)(byAcc['a-itax']).toMatchObject({ debit: '36.0000' });
        (0, vitest_1.expect)(byAcc['a-ap']).toMatchObject({ credit: '236.0000' });
    });
    (0, vitest_1.it)('posts expense to a specific expense account + input tax, credit source', async () => {
        const tx = fakeTx();
        await (0, ledgerPosting_1.postExpense)(tx, {
            userId: 'u1', expenseId: 'e1', date: new Date('2026-06-04'),
            total: '100', tax: '10', expenseAccountId: 'a-rent', sourceType: 'BANK', paymentModeSlug: 'card',
        });
        const data = tx.createCalls[0];
        const byAcc = Object.fromEntries(data.lines.create.map((l) => [l.accountId, l]));
        (0, vitest_1.expect)(byAcc['a-rent']).toMatchObject({ debit: '90.0000' });
        (0, vitest_1.expect)(byAcc['a-itax']).toMatchObject({ debit: '10.0000' });
        (0, vitest_1.expect)(byAcc['a-bank']).toMatchObject({ credit: '100.0000' });
    });
    (0, vitest_1.it)('posts reimbursable expense: Dr expense + input tax, Cr 9250 owed (not bank)', async () => {
        const tx = fakeTx();
        await (0, ledgerPosting_1.postExpense)(tx, {
            userId: 'u1', expenseId: 'e2', date: new Date('2026-06-04'),
            total: '100', tax: '10', expenseAccountId: 'a-rent',
            sourceType: 'EMPLOYEE_PAID', employeePayableAccountId: 'a-9250',
        });
        const data = tx.createCalls[0];
        const byAcc = Object.fromEntries(data.lines.create.map((l) => [l.accountId, l]));
        (0, vitest_1.expect)(byAcc['a-rent']).toMatchObject({ debit: '90.0000' });
        (0, vitest_1.expect)(byAcc['a-itax']).toMatchObject({ debit: '10.0000' });
        (0, vitest_1.expect)(byAcc['a-9250']).toMatchObject({ credit: '100.0000' });
        (0, vitest_1.expect)(byAcc['a-bank']).toBeUndefined();
        (0, vitest_1.expect)(byAcc['a-cash']).toBeUndefined();
    });
    (0, vitest_1.it)('posts creditNote.issued', async () => {
        const tx = fakeTx();
        await (0, ledgerPosting_1.postCreditNoteIssued)(tx, { userId: 'u1', creditNoteId: 'c1', date: new Date('2026-06-05'), total: '118', tax: '18' });
        const data = tx.createCalls[0];
        const byAcc = Object.fromEntries(data.lines.create.map((l) => [l.accountId, l]));
        (0, vitest_1.expect)(byAcc['a-ret']).toMatchObject({ debit: '100.0000' });
        (0, vitest_1.expect)(byAcc['a-otax']).toMatchObject({ debit: '18.0000' });
        (0, vitest_1.expect)(byAcc['a-ar']).toMatchObject({ credit: '118.0000' });
    });
    (0, vitest_1.it)('posts creditNote.issued in FOREIGN currency — AR relieved at document rate', async () => {
        const tx = fakeTx();
        await (0, ledgerPosting_1.postCreditNoteIssued)(tx, {
            userId: 'u1', creditNoteId: 'c1', date: new Date('2026-06-05'),
            total: '100', tax: '0', currencyCode: 'USD', exchangeRate: '83',
        });
        const data = tx.createCalls[0];
        (0, vitest_1.expect)(data).toMatchObject({ sourceType: 'CreditNote', sourceId: 'c1', event: 'issued' });
        const byAcc = Object.fromEntries(data.lines.create.map((l) => [l.accountId, l]));
        (0, vitest_1.expect)(byAcc['a-ar']).toMatchObject({ credit: '100.0000', baseCredit: '8300.0000', currencyCode: 'USD' });
        (0, vitest_1.expect)(byAcc['a-ret']).toMatchObject({ debit: '100.0000', baseDebit: '8300.0000' });
    });
    (0, vitest_1.it)('posts creditNote.refund in FOREIGN currency — Dr AR / Cr BANK at rate', async () => {
        const tx = fakeTx();
        await (0, ledgerPosting_1.postCreditNoteRefund)(tx, {
            userId: 'u1', creditNoteId: 'c1', date: new Date('2026-06-05'),
            amount: '100', currencyCode: 'USD', exchangeRate: '83',
        });
        const data = tx.createCalls[0];
        (0, vitest_1.expect)(data).toMatchObject({ sourceType: 'CreditNote', sourceId: 'c1', event: 'refund' });
        const byAcc = Object.fromEntries(data.lines.create.map((l) => [l.accountId, l]));
        (0, vitest_1.expect)(byAcc['a-ar']).toMatchObject({ debit: '100.0000', baseDebit: '8300.0000' });
        (0, vitest_1.expect)(byAcc['a-bank']).toMatchObject({ credit: '100.0000', baseCredit: '8300.0000' });
    });
    (0, vitest_1.it)('posts supplierPayment: Dr AP, Cr source (CASH for petty cash)', async () => {
        const tx = fakeTx();
        await (0, ledgerPosting_1.postSupplierPayment)(tx, {
            userId: 'u1', purchaseId: 'pu1', paymentId: 'sp1', date: new Date('2026-06-06'),
            amount: '120', sourceType: 'PETTY_CASH',
        });
        const data = tx.createCalls[0];
        (0, vitest_1.expect)(data).toMatchObject({ sourceType: 'SupplierPayment', sourceId: 'sp1', event: 'payment' });
        const byAcc = Object.fromEntries(data.lines.create.map((l) => [l.accountId, l]));
        (0, vitest_1.expect)(byAcc['a-ap']).toMatchObject({ debit: '120.0000' });
        (0, vitest_1.expect)(byAcc['a-cash']).toMatchObject({ credit: '120.0000' });
    });
    (0, vitest_1.it)('posts debitNote.issued: Dr AP total, Cr input tax + inventory + purchases', async () => {
        const tx = fakeTx();
        await (0, ledgerPosting_1.postDebitNoteIssued)(tx, {
            userId: 'u1', debitNoteId: 'd1', date: new Date('2026-06-06'),
            total: '236', tax: '36', inventoryNet: '120', expenseNet: '80',
        });
        const data = tx.createCalls[0];
        const byAcc = Object.fromEntries(data.lines.create.map((l) => [l.accountId, l]));
        (0, vitest_1.expect)(byAcc['a-ap']).toMatchObject({ debit: '236.0000' });
        (0, vitest_1.expect)(byAcc['a-itax']).toMatchObject({ credit: '36.0000' });
        (0, vitest_1.expect)(byAcc['a-inv']).toMatchObject({ credit: '120.0000' });
        (0, vitest_1.expect)(byAcc['a-pur']).toMatchObject({ credit: '80.0000' });
    });
    (0, vitest_1.it)('throws a domain error when a purchase split does not reconcile to total', async () => {
        const tx = fakeTx();
        await (0, vitest_1.expect)((0, ledgerPosting_1.postPurchaseReceived)(tx, {
            userId: 'u1', purchaseId: 'pu2', date: new Date('2026-06-06'),
            total: '236', tax: '36', inventoryNet: '120', expenseNet: '50',
        })).rejects.toThrow(buildLines_1.LedgerError);
        (0, vitest_1.expect)(tx.journalEntry.create).not.toHaveBeenCalled();
    });
    (0, vitest_1.it)('reverseDocument no-ops when no entry exists', async () => {
        const tx = fakeTx();
        await (0, ledgerPosting_1.reverseDocument)(tx, { userId: 'u1', sourceType: 'Invoice', sourceId: 'i1', event: 'issued' });
        (0, vitest_1.expect)(tx.journalEntry.create).not.toHaveBeenCalled();
    });
});
(0, vitest_1.describe)('postSaleCogs', () => {
    (0, vitest_1.it)('posts Dr COGS / Cr INVENTORY at cost (event cogs)', async () => {
        const tx = fakeTx();
        await (0, ledgerPosting_1.postSaleCogs)(tx, { userId: 'u1', invoiceId: 'i1', date: new Date('2026-06-06'), cost: '70' });
        const data = tx.createCalls[0];
        (0, vitest_1.expect)(data).toMatchObject({ sourceType: 'Invoice', sourceId: 'i1', event: 'cogs' });
        const byAcc = Object.fromEntries(data.lines.create.map((l) => [l.accountId, l]));
        (0, vitest_1.expect)(byAcc['a-cogs']).toMatchObject({ debit: '70.0000' });
        (0, vitest_1.expect)(byAcc['a-inv']).toMatchObject({ credit: '70.0000' });
    });
    (0, vitest_1.it)('no-ops when cost is zero', async () => {
        const tx = fakeTx();
        await (0, ledgerPosting_1.postSaleCogs)(tx, { userId: 'u1', invoiceId: 'i1', date: new Date('2026-06-06'), cost: '0' });
        (0, vitest_1.expect)(tx.journalEntry.create).not.toHaveBeenCalled();
    });
});
(0, vitest_1.describe)('postReturnCogs', () => {
    (0, vitest_1.it)('posts Dr INVENTORY / Cr COGS at cost (event cogs on CreditNote)', async () => {
        const tx = fakeTx();
        await (0, ledgerPosting_1.postReturnCogs)(tx, { userId: 'u1', creditNoteId: 'c1', date: new Date('2026-06-06'), cost: '50' });
        const data = tx.createCalls[0];
        (0, vitest_1.expect)(data).toMatchObject({ sourceType: 'CreditNote', sourceId: 'c1', event: 'cogs' });
        const byAcc = Object.fromEntries(data.lines.create.map((l) => [l.accountId, l]));
        (0, vitest_1.expect)(byAcc['a-inv']).toMatchObject({ debit: '50.0000' });
        (0, vitest_1.expect)(byAcc['a-cogs']).toMatchObject({ credit: '50.0000' });
    });
    (0, vitest_1.it)('no-ops when cost is zero', async () => {
        const tx = fakeTx();
        await (0, ledgerPosting_1.postReturnCogs)(tx, { userId: 'u1', creditNoteId: 'c1', date: new Date('2026-06-06'), cost: '0' });
        (0, vitest_1.expect)(tx.journalEntry.create).not.toHaveBeenCalled();
    });
});
(0, vitest_1.describe)('postInvoiceIssued — foreign currency', () => {
    (0, vitest_1.it)('passes currencyCode + exchangeRate through to journal lines', async () => {
        const tx = fakeTx();
        await (0, ledgerPosting_1.postInvoiceIssued)(tx, {
            userId: 'u1', invoiceId: 'i1', date: new Date('2026-06-01'),
            total: '1000', tax: '0',
            currencyCode: 'USD', exchangeRate: '83',
        });
        const data = tx.createCalls[0];
        const lines = data.lines.create;
        (0, vitest_1.expect)(lines[0]).toMatchObject({ currencyCode: 'USD', debit: '1000.0000', baseDebit: '83000.0000' });
        (0, vitest_1.expect)(lines[1]).toMatchObject({ currencyCode: 'USD', credit: '1000.0000', baseCredit: '83000.0000' });
    });
    (0, vitest_1.it)('functional-currency path unchanged (no currencyCode) — base = amount × 1, currencyCode BASE on lines', async () => {
        const tx = fakeTx();
        await (0, ledgerPosting_1.postInvoiceIssued)(tx, {
            userId: 'u1', invoiceId: 'i2', date: new Date('2026-06-01'),
            total: '118', tax: '18',
        });
        const data = tx.createCalls[0];
        const byAcc = Object.fromEntries(data.lines.create.map((l) => [l.accountId, l]));
        (0, vitest_1.expect)(byAcc['a-ar']).toMatchObject({ currencyCode: 'BASE', debit: '118.0000', baseDebit: '118.0000' });
    });
});
(0, vitest_1.describe)('postPurchaseReceived — foreign currency', () => {
    (0, vitest_1.it)('passes currencyCode + exchangeRate through to lines', async () => {
        const tx = fakeTx();
        await (0, ledgerPosting_1.postPurchaseReceived)(tx, {
            userId: 'u1', purchaseId: 'p1', date: new Date('2026-06-01'),
            total: '500', tax: '0', inventoryNet: '500', expenseNet: '0',
            currencyCode: 'USD', exchangeRate: '83',
        });
        const data = tx.createCalls[0];
        const byAcc = Object.fromEntries(data.lines.create.map((l) => [l.accountId, l]));
        (0, vitest_1.expect)(byAcc['a-ap']).toMatchObject({ currencyCode: 'USD', credit: '500.0000', baseCredit: '41500.0000' });
    });
});
(0, vitest_1.describe)('postInvoicePayment — FX settlement', () => {
    (0, vitest_1.it)('paymentRate > documentRate → FX GAIN (credit FX_GAIN_LOSS), entry balances, AR at docRate', async () => {
        const tx = fakeTx();
        await (0, ledgerPosting_1.postInvoicePayment)(tx, {
            userId: 'u1', invoiceId: 'i1', paymentId: 'p1',
            date: new Date('2026-06-05'), amount: '1000',
            currencyCode: 'USD', paymentRate: '83', documentRate: '80',
        });
        const data = tx.createCalls[0];
        (0, vitest_1.expect)(data.lines.create[0].currencyCode).toBe('USD');
        const byAcc = Object.fromEntries(data.lines.create.map((l) => [l.accountId, l]));
        (0, vitest_1.expect)(byAcc['a-bank']).toMatchObject({ debit: '1000.0000', baseDebit: '83000.0000' });
        (0, vitest_1.expect)(byAcc['a-ar']).toMatchObject({ credit: '1000.0000', baseCredit: '80000.0000' });
        (0, vitest_1.expect)(byAcc['a-fx']).toMatchObject({ credit: '0.0000', baseCredit: '3000.0000', debit: '0.0000', baseDebit: '0.0000' });
        const totalDebit = data.lines.create.reduce((s, l) => s + parseFloat(l.baseDebit), 0);
        const totalCredit = data.lines.create.reduce((s, l) => s + parseFloat(l.baseCredit), 0);
        (0, vitest_1.expect)(totalDebit).toBeCloseTo(totalCredit, 4);
    });
    (0, vitest_1.it)('paymentRate < documentRate → FX LOSS (debit FX_GAIN_LOSS), entry balances', async () => {
        const tx = fakeTx();
        await (0, ledgerPosting_1.postInvoicePayment)(tx, {
            userId: 'u1', invoiceId: 'i1', paymentId: 'p2',
            date: new Date('2026-06-05'), amount: '1000',
            currencyCode: 'USD', paymentRate: '79', documentRate: '80',
        });
        const data = tx.createCalls[0];
        const byAcc = Object.fromEntries(data.lines.create.map((l) => [l.accountId, l]));
        (0, vitest_1.expect)(byAcc['a-bank']).toMatchObject({ baseDebit: '79000.0000' });
        (0, vitest_1.expect)(byAcc['a-ar']).toMatchObject({ baseCredit: '80000.0000' });
        (0, vitest_1.expect)(byAcc['a-fx']).toMatchObject({ debit: '0.0000', baseDebit: '1000.0000', baseCredit: '0.0000' });
        const totalDebit = data.lines.create.reduce((s, l) => s + parseFloat(l.baseDebit), 0);
        const totalCredit = data.lines.create.reduce((s, l) => s + parseFloat(l.baseCredit), 0);
        (0, vitest_1.expect)(totalDebit).toBeCloseTo(totalCredit, 4);
    });
    (0, vitest_1.it)('equal paymentRate and documentRate → no FX leg (only 2 lines)', async () => {
        const tx = fakeTx();
        await (0, ledgerPosting_1.postInvoicePayment)(tx, {
            userId: 'u1', invoiceId: 'i1', paymentId: 'p3',
            date: new Date('2026-06-05'), amount: '1000',
            currencyCode: 'USD', paymentRate: '83', documentRate: '83',
        });
        const data = tx.createCalls[0];
        (0, vitest_1.expect)(data.lines.create).toHaveLength(2);
    });
    (0, vitest_1.it)('functional-currency path (no currencyCode) — unchanged 2-line entry, lines carry BASE', async () => {
        const tx = fakeTx();
        await (0, ledgerPosting_1.postInvoicePayment)(tx, {
            userId: 'u1', invoiceId: 'i1', paymentId: 'p4',
            date: new Date('2026-06-05'), amount: '500',
        });
        const data = tx.createCalls[0];
        (0, vitest_1.expect)(data.lines.create).toHaveLength(2);
        const byAcc = Object.fromEntries(data.lines.create.map((l) => [l.accountId, l]));
        (0, vitest_1.expect)(byAcc['a-bank']).toMatchObject({ currencyCode: 'BASE', debit: '500.0000' });
        (0, vitest_1.expect)(byAcc['a-ar']).toMatchObject({ currencyCode: 'BASE', credit: '500.0000' });
    });
});
(0, vitest_1.describe)('postSupplierPayment — FX settlement', () => {
    (0, vitest_1.it)('paymentRate > documentRate → FX LOSS (debit FX_GAIN_LOSS), AP at docRate, entry balances', async () => {
        const tx = fakeTx();
        await (0, ledgerPosting_1.postSupplierPayment)(tx, {
            userId: 'u1', purchaseId: 'pu1', paymentId: 'sp1',
            date: new Date('2026-06-05'), amount: '1000',
            currencyCode: 'USD', paymentRate: '83', documentRate: '80',
        });
        const data = tx.createCalls[0];
        (0, vitest_1.expect)(data.lines.create[0].currencyCode).toBe('USD');
        const byAcc = Object.fromEntries(data.lines.create.map((l) => [l.accountId, l]));
        (0, vitest_1.expect)(byAcc['a-ap']).toMatchObject({ debit: '1000.0000', baseDebit: '80000.0000' });
        (0, vitest_1.expect)(byAcc['a-bank']).toMatchObject({ credit: '1000.0000', baseCredit: '83000.0000' });
        (0, vitest_1.expect)(byAcc['a-fx']).toMatchObject({ debit: '0.0000', baseDebit: '3000.0000', baseCredit: '0.0000' });
        const totalDebit = data.lines.create.reduce((s, l) => s + parseFloat(l.baseDebit), 0);
        const totalCredit = data.lines.create.reduce((s, l) => s + parseFloat(l.baseCredit), 0);
        (0, vitest_1.expect)(totalDebit).toBeCloseTo(totalCredit, 4);
    });
    (0, vitest_1.it)('paymentRate < documentRate → FX GAIN (credit FX_GAIN_LOSS), entry balances', async () => {
        const tx = fakeTx();
        await (0, ledgerPosting_1.postSupplierPayment)(tx, {
            userId: 'u1', purchaseId: 'pu1', paymentId: 'sp2',
            date: new Date('2026-06-05'), amount: '1000',
            currencyCode: 'USD', paymentRate: '79', documentRate: '80',
        });
        const data = tx.createCalls[0];
        const byAcc = Object.fromEntries(data.lines.create.map((l) => [l.accountId, l]));
        (0, vitest_1.expect)(byAcc['a-ap']).toMatchObject({ baseDebit: '80000.0000' });
        (0, vitest_1.expect)(byAcc['a-bank']).toMatchObject({ baseCredit: '79000.0000' });
        (0, vitest_1.expect)(byAcc['a-fx']).toMatchObject({ credit: '0.0000', baseCredit: '1000.0000', baseDebit: '0.0000' });
        const totalDebit = data.lines.create.reduce((s, l) => s + parseFloat(l.baseDebit), 0);
        const totalCredit = data.lines.create.reduce((s, l) => s + parseFloat(l.baseCredit), 0);
        (0, vitest_1.expect)(totalDebit).toBeCloseTo(totalCredit, 4);
    });
    (0, vitest_1.it)('equal rates → no FX leg (only 2 lines)', async () => {
        const tx = fakeTx();
        await (0, ledgerPosting_1.postSupplierPayment)(tx, {
            userId: 'u1', purchaseId: 'pu1', paymentId: 'sp3',
            date: new Date('2026-06-05'), amount: '1000',
            currencyCode: 'USD', paymentRate: '83', documentRate: '83',
        });
        const data = tx.createCalls[0];
        (0, vitest_1.expect)(data.lines.create).toHaveLength(2);
    });
    (0, vitest_1.it)('functional-currency path (no currencyCode) — unchanged 2-line entry, lines carry BASE', async () => {
        const tx = fakeTx();
        await (0, ledgerPosting_1.postSupplierPayment)(tx, {
            userId: 'u1', purchaseId: 'pu1', paymentId: 'sp4',
            date: new Date('2026-06-05'), amount: '120', sourceType: 'PETTY_CASH',
        });
        const data = tx.createCalls[0];
        (0, vitest_1.expect)(data.lines.create).toHaveLength(2);
        const byAcc = Object.fromEntries(data.lines.create.map((l) => [l.accountId, l]));
        (0, vitest_1.expect)(byAcc['a-ap']).toMatchObject({ currencyCode: 'BASE', debit: '120.0000' });
        (0, vitest_1.expect)(byAcc['a-cash']).toMatchObject({ currencyCode: 'BASE', credit: '120.0000' });
    });
});
(0, vitest_1.describe)('postInvoicePayment — repeating-decimal rates', () => {
    (0, vitest_1.it)('amount=1, docRate=1.11115, payRate=1.33333 — posts without throw, FX leg on credit side (gain)', async () => {
        const tx = fakeTx();
        await (0, vitest_1.expect)((0, ledgerPosting_1.postInvoicePayment)(tx, {
            userId: 'u1', invoiceId: 'i1', paymentId: 'p-rd1',
            date: new Date('2026-06-05'), amount: '1',
            currencyCode: 'EUR', paymentRate: '1.33333', documentRate: '1.11115',
        })).resolves.toBeUndefined();
        const data = tx.createCalls[0];
        const byAcc = Object.fromEntries(data.lines.create.map((l) => [l.accountId, l]));
        (0, vitest_1.expect)(parseFloat(byAcc['a-fx'].baseCredit)).toBeGreaterThan(0);
        (0, vitest_1.expect)(parseFloat(byAcc['a-fx'].baseDebit)).toBe(0);
        const totalDebit = data.lines.create.reduce((s, l) => s + parseFloat(l.baseDebit), 0);
        const totalCredit = data.lines.create.reduce((s, l) => s + parseFloat(l.baseCredit), 0);
        (0, vitest_1.expect)(totalDebit).toBeCloseTo(totalCredit, 4);
    });
});
(0, vitest_1.describe)('postSupplierPayment — repeating-decimal rates', () => {
    (0, vitest_1.it)('amount=1, docRate=80.1111, payRate=83.3333 — posts without throw, FX leg on debit side (loss)', async () => {
        const tx = fakeTx();
        await (0, vitest_1.expect)((0, ledgerPosting_1.postSupplierPayment)(tx, {
            userId: 'u1', purchaseId: 'pu1', paymentId: 'sp-rd1',
            date: new Date('2026-06-05'), amount: '1',
            currencyCode: 'JPY', paymentRate: '83.3333', documentRate: '80.1111',
        })).resolves.toBeUndefined();
        const data = tx.createCalls[0];
        const byAcc = Object.fromEntries(data.lines.create.map((l) => [l.accountId, l]));
        (0, vitest_1.expect)(parseFloat(byAcc['a-fx'].baseDebit)).toBeGreaterThan(0);
        (0, vitest_1.expect)(parseFloat(byAcc['a-fx'].baseCredit)).toBe(0);
        const totalDebit = data.lines.create.reduce((s, l) => s + parseFloat(l.baseDebit), 0);
        const totalCredit = data.lines.create.reduce((s, l) => s + parseFloat(l.baseCredit), 0);
        (0, vitest_1.expect)(totalDebit).toBeCloseTo(totalCredit, 4);
    });
});
function assertBalance(tx) {
    const data = tx.createCalls[0];
    const lines = data.lines.create;
    const totalDebit = lines.reduce((s, l) => s + parseFloat(l.debit), 0);
    const totalCredit = lines.reduce((s, l) => s + parseFloat(l.credit), 0);
    (0, vitest_1.expect)(totalDebit).toBeCloseTo(totalCredit, 4);
}
(0, vitest_1.describe)('postAssetDisposal', () => {
    (0, vitest_1.it)('GAIN — cost=1000, accumDep=600 (NBV=400), gross=500, tax=0 → CR GAIN_ON_DISPOSAL=100, entry balances', async () => {
        const tx = fakeTx();
        await (0, ledgerPosting_1.postAssetDisposal)(tx, {
            userId: 'u1', assetId: 'ast1', date: new Date('2026-06-10'),
            grossProceeds: '500', tax: '0', cost: '1000', accumulatedDepreciation: '600',
        });
        const data = tx.createCalls[0];
        (0, vitest_1.expect)(data).toMatchObject({ sourceType: 'FixedAssetDisposal', sourceId: 'ast1', event: 'disposal' });
        const byAcc = Object.fromEntries(data.lines.create.map((l) => [l.accountId, l]));
        (0, vitest_1.expect)(byAcc['a-bank']).toMatchObject({ debit: '500.0000' });
        (0, vitest_1.expect)(byAcc['a-ad']).toMatchObject({ debit: '600.0000' });
        (0, vitest_1.expect)(byAcc['a-fa']).toMatchObject({ credit: '1000.0000' });
        (0, vitest_1.expect)(byAcc['a-gain']).toMatchObject({ credit: '100.0000' });
        (0, vitest_1.expect)(byAcc['a-loss']).toBeUndefined();
        assertBalance(tx);
    });
    (0, vitest_1.it)('LOSS — cost=1000, accumDep=200 (NBV=800), gross=500, tax=0 → DR LOSS_ON_DISPOSAL=300, entry balances', async () => {
        const tx = fakeTx();
        await (0, ledgerPosting_1.postAssetDisposal)(tx, {
            userId: 'u1', assetId: 'ast2', date: new Date('2026-06-11'),
            grossProceeds: '500', tax: '0', cost: '1000', accumulatedDepreciation: '200',
        });
        const data = tx.createCalls[0];
        const byAcc = Object.fromEntries(data.lines.create.map((l) => [l.accountId, l]));
        (0, vitest_1.expect)(byAcc['a-bank']).toMatchObject({ debit: '500.0000' });
        (0, vitest_1.expect)(byAcc['a-ad']).toMatchObject({ debit: '200.0000' });
        (0, vitest_1.expect)(byAcc['a-fa']).toMatchObject({ credit: '1000.0000' });
        (0, vitest_1.expect)(byAcc['a-loss']).toMatchObject({ debit: '300.0000' });
        (0, vitest_1.expect)(byAcc['a-gain']).toBeUndefined();
        assertBalance(tx);
    });
    (0, vitest_1.it)('WITH TAX — cost=1000, accumDep=600 (NBV=400), gross=600, tax=100 (netP=500) → gain=100, BANK=600, OUTPUT_TAX=100, entry balances', async () => {
        const tx = fakeTx();
        await (0, ledgerPosting_1.postAssetDisposal)(tx, {
            userId: 'u1', assetId: 'ast3', date: new Date('2026-06-12'),
            grossProceeds: '600', tax: '100', cost: '1000', accumulatedDepreciation: '600',
        });
        const data = tx.createCalls[0];
        const byAcc = Object.fromEntries(data.lines.create.map((l) => [l.accountId, l]));
        (0, vitest_1.expect)(byAcc['a-bank']).toMatchObject({ debit: '600.0000' });
        (0, vitest_1.expect)(byAcc['a-otax']).toMatchObject({ credit: '100.0000' });
        (0, vitest_1.expect)(byAcc['a-ad']).toMatchObject({ debit: '600.0000' });
        (0, vitest_1.expect)(byAcc['a-fa']).toMatchObject({ credit: '1000.0000' });
        (0, vitest_1.expect)(byAcc['a-gain']).toMatchObject({ credit: '100.0000' });
        assertBalance(tx);
    });
    (0, vitest_1.it)('BREAK-EVEN — cost=1000, accumDep=600 (NBV=400), gross=400, tax=0 → no gain/loss leg, entry balances', async () => {
        const tx = fakeTx();
        await (0, ledgerPosting_1.postAssetDisposal)(tx, {
            userId: 'u1', assetId: 'ast4', date: new Date('2026-06-13'),
            grossProceeds: '400', tax: '0', cost: '1000', accumulatedDepreciation: '600',
        });
        const data = tx.createCalls[0];
        const byAcc = Object.fromEntries(data.lines.create.map((l) => [l.accountId, l]));
        (0, vitest_1.expect)(byAcc['a-bank']).toMatchObject({ debit: '400.0000' });
        (0, vitest_1.expect)(byAcc['a-ad']).toMatchObject({ debit: '600.0000' });
        (0, vitest_1.expect)(byAcc['a-fa']).toMatchObject({ credit: '1000.0000' });
        (0, vitest_1.expect)(byAcc['a-gain']).toBeUndefined();
        (0, vitest_1.expect)(byAcc['a-loss']).toBeUndefined();
        assertBalance(tx);
    });
    (0, vitest_1.it)('no-ops when ledger not initialized (gating respected)', async () => {
        const tx = fakeTx({ initialized: false });
        await (0, ledgerPosting_1.postAssetDisposal)(tx, {
            userId: 'u1', assetId: 'ast5', date: new Date('2026-06-14'),
            grossProceeds: '500', tax: '0', cost: '1000', accumulatedDepreciation: '600',
        });
        (0, vitest_1.expect)(tx.journalEntry.create).not.toHaveBeenCalled();
    });
});
(0, vitest_1.describe)('postInvoicePayment — equal rates with foreign currency', () => {
    (0, vitest_1.it)('equal payRate===docRate with currencyCode set → 2-line entry (no FX leg) carrying currencyCode', async () => {
        const tx = fakeTx();
        await (0, ledgerPosting_1.postInvoicePayment)(tx, {
            userId: 'u1', invoiceId: 'i1', paymentId: 'p-eq1',
            date: new Date('2026-06-05'), amount: '500',
            currencyCode: 'EUR', paymentRate: '1.2', documentRate: '1.2',
        });
        const data = tx.createCalls[0];
        (0, vitest_1.expect)(data.lines.create).toHaveLength(2);
        for (const line of data.lines.create) {
            (0, vitest_1.expect)(line.currencyCode).toBe('EUR');
        }
    });
});
//# sourceMappingURL=ledgerPosting.spec.js.map