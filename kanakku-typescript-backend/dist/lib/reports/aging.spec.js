"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const client_1 = require("@prisma/client");
const aging_1 = require("./aging");
function daysAgo(asOf, n) {
    return new Date(asOf.getTime() - n * 86_400_000);
}
const asOf = new Date('2024-06-15T00:00:00.000Z');
(0, vitest_1.describe)('bucketAging', () => {
    (0, vitest_1.it)('places an item with dueDate = asOf in current bucket (daysOverdue = 0)', () => {
        const items = [
            { id: '1', label: 'INV-001 / Acme', amount: '100', dueDate: asOf },
        ];
        const result = (0, aging_1.bucketAging)(items, asOf);
        (0, vitest_1.expect)(result.buckets.current.toString()).toBe('100');
        (0, vitest_1.expect)(result.buckets.d1_30.toString()).toBe('0');
        (0, vitest_1.expect)(result.rows[0].bucket).toBe('current');
        (0, vitest_1.expect)(result.rows[0].daysOverdue).toBe(0);
    });
    (0, vitest_1.it)('places an item 15 days overdue in d1_30 bucket', () => {
        const items = [
            { id: '2', label: 'INV-002 / Beta', amount: '200', dueDate: daysAgo(asOf, 15) },
        ];
        const result = (0, aging_1.bucketAging)(items, asOf);
        (0, vitest_1.expect)(result.buckets.d1_30.toString()).toBe('200');
        (0, vitest_1.expect)(result.rows[0].bucket).toBe('d1_30');
        (0, vitest_1.expect)(result.rows[0].daysOverdue).toBe(15);
    });
    (0, vitest_1.it)('places an item 45 days overdue in d31_60 bucket', () => {
        const items = [
            { id: '3', label: 'INV-003 / Gamma', amount: '300', dueDate: daysAgo(asOf, 45) },
        ];
        const result = (0, aging_1.bucketAging)(items, asOf);
        (0, vitest_1.expect)(result.buckets.d31_60.toString()).toBe('300');
        (0, vitest_1.expect)(result.rows[0].bucket).toBe('d31_60');
        (0, vitest_1.expect)(result.rows[0].daysOverdue).toBe(45);
    });
    (0, vitest_1.it)('places an item 75 days overdue in d61_90 bucket', () => {
        const items = [
            { id: '4', label: 'INV-004 / Delta', amount: '400', dueDate: daysAgo(asOf, 75) },
        ];
        const result = (0, aging_1.bucketAging)(items, asOf);
        (0, vitest_1.expect)(result.buckets.d61_90.toString()).toBe('400');
        (0, vitest_1.expect)(result.rows[0].bucket).toBe('d61_90');
        (0, vitest_1.expect)(result.rows[0].daysOverdue).toBe(75);
    });
    (0, vitest_1.it)('places an item 120 days overdue in d90plus bucket', () => {
        const items = [
            { id: '5', label: 'INV-005 / Epsilon', amount: '500', dueDate: daysAgo(asOf, 120) },
        ];
        const result = (0, aging_1.bucketAging)(items, asOf);
        (0, vitest_1.expect)(result.buckets.d90plus.toString()).toBe('500');
        (0, vitest_1.expect)(result.rows[0].bucket).toBe('d90plus');
        (0, vitest_1.expect)(result.rows[0].daysOverdue).toBe(120);
    });
    (0, vitest_1.it)('total equals sum of all items across buckets', () => {
        const items = [
            { id: '1', label: 'A', amount: '100', dueDate: asOf },
            { id: '2', label: 'B', amount: '200', dueDate: daysAgo(asOf, 15) },
            { id: '3', label: 'C', amount: '300', dueDate: daysAgo(asOf, 45) },
            { id: '4', label: 'D', amount: '400', dueDate: daysAgo(asOf, 75) },
            { id: '5', label: 'E', amount: '500', dueDate: daysAgo(asOf, 120) },
        ];
        const result = (0, aging_1.bucketAging)(items, asOf);
        (0, vitest_1.expect)(result.total.toString()).toBe('1500');
        (0, vitest_1.expect)(result.buckets.current.toString()).toBe('100');
        (0, vitest_1.expect)(result.buckets.d1_30.toString()).toBe('200');
        (0, vitest_1.expect)(result.buckets.d31_60.toString()).toBe('300');
        (0, vitest_1.expect)(result.buckets.d61_90.toString()).toBe('400');
        (0, vitest_1.expect)(result.buckets.d90plus.toString()).toBe('500');
    });
    (0, vitest_1.it)('returns all-zero buckets and empty rows for empty input', () => {
        const result = (0, aging_1.bucketAging)([], asOf);
        (0, vitest_1.expect)(result.total.toString()).toBe('0');
        (0, vitest_1.expect)(result.buckets.current.toString()).toBe('0');
        (0, vitest_1.expect)(result.buckets.d1_30.toString()).toBe('0');
        (0, vitest_1.expect)(result.buckets.d31_60.toString()).toBe('0');
        (0, vitest_1.expect)(result.buckets.d61_90.toString()).toBe('0');
        (0, vitest_1.expect)(result.buckets.d90plus.toString()).toBe('0');
        (0, vitest_1.expect)(result.rows).toHaveLength(0);
    });
    (0, vitest_1.it)('uses Prisma.Decimal for precise arithmetic', () => {
        const items = [
            { id: '1', label: 'A', amount: '1.005', dueDate: daysAgo(asOf, 5) },
            { id: '2', label: 'B', amount: '2.005', dueDate: daysAgo(asOf, 5) },
        ];
        const result = (0, aging_1.bucketAging)(items, asOf);
        (0, vitest_1.expect)(result.total.equals(new client_1.Prisma.Decimal('3.010'))).toBe(true);
    });
    (0, vitest_1.it)('places an item exactly 1 day overdue in d1_30', () => {
        const items = [
            { id: '6', label: 'F', amount: '50', dueDate: daysAgo(asOf, 1) },
        ];
        const result = (0, aging_1.bucketAging)(items, asOf);
        (0, vitest_1.expect)(result.buckets.d1_30.toString()).toBe('50');
        (0, vitest_1.expect)(result.rows[0].bucket).toBe('d1_30');
    });
    (0, vitest_1.it)('places an item exactly 30 days overdue in d1_30', () => {
        const items = [
            { id: '7', label: 'G', amount: '70', dueDate: daysAgo(asOf, 30) },
        ];
        const result = (0, aging_1.bucketAging)(items, asOf);
        (0, vitest_1.expect)(result.buckets.d1_30.toString()).toBe('70');
        (0, vitest_1.expect)(result.rows[0].bucket).toBe('d1_30');
    });
    (0, vitest_1.it)('places an item exactly 31 days overdue in d31_60', () => {
        const items = [
            { id: '8', label: 'H', amount: '80', dueDate: daysAgo(asOf, 31) },
        ];
        const result = (0, aging_1.bucketAging)(items, asOf);
        (0, vitest_1.expect)(result.buckets.d31_60.toString()).toBe('80');
        (0, vitest_1.expect)(result.rows[0].bucket).toBe('d31_60');
    });
    (0, vitest_1.it)('places an item exactly 91 days overdue in d90plus', () => {
        const items = [
            { id: '9', label: 'I', amount: '90', dueDate: daysAgo(asOf, 91) },
        ];
        const result = (0, aging_1.bucketAging)(items, asOf);
        (0, vitest_1.expect)(result.buckets.d90plus.toString()).toBe('90');
        (0, vitest_1.expect)(result.rows[0].bucket).toBe('d90plus');
    });
});
(0, vitest_1.describe)('creditNoteTotalsByInvoice', () => {
    (0, vitest_1.it)('sums multiple credit notes per invoice and keeps invoices independent', () => {
        const map = (0, aging_1.creditNoteTotalsByInvoice)([
            { invoiceId: 'inv-1', totalAmount: '100' },
            { invoiceId: 'inv-1', totalAmount: '50.5' },
            { invoiceId: 'inv-2', totalAmount: '200' },
        ]);
        (0, vitest_1.expect)(map.get('inv-1').toString()).toBe('150.5');
        (0, vitest_1.expect)(map.get('inv-2').toString()).toBe('200');
        (0, vitest_1.expect)(map.has('inv-3')).toBe(false);
    });
});
(0, vitest_1.describe)('netInvoiceOutstanding', () => {
    (0, vitest_1.it)('outstanding = total - paid - creditNoted', () => {
        (0, vitest_1.expect)((0, aging_1.netInvoiceOutstanding)('1000', '300', '200').toString()).toBe('500');
    });
    (0, vitest_1.it)('a fully credit-noted invoice nets to zero (drops out of aging)', () => {
        (0, vitest_1.expect)((0, aging_1.netInvoiceOutstanding)('1000', '0', '1000').toString()).toBe('0');
    });
    (0, vitest_1.it)('reconciliation: aging total over a set nets out the CN total (the 64k hole)', () => {
        const inv = [
            { total: '400000', paid: '0', cnByInv: '64663.06' },
            { total: '72590', paid: '0', cnByInv: '0' },
        ];
        const agingTotal = inv.reduce((s, i) => s.add((0, aging_1.netInvoiceOutstanding)(i.total, i.paid, i.cnByInv)), new client_1.Prisma.Decimal(0));
        (0, vitest_1.expect)(agingTotal.toString()).toBe('407926.94');
    });
});
(0, vitest_1.describe)('buildSubLedgerAging — AR control reconciliation', () => {
    const due = daysAgo(asOf, 45);
    const docs = new Map([
        ['inv-1', { label: 'INV-1 / Acme', dueDate: due }],
        ['inv-2', { label: 'INV-2 / Beta', dueDate: due }],
        ['inv-3', { label: 'INV-3 / Gamma', dueDate: due }],
    ]);
    const arOpts = { nature: 'debit', docs };
    function sumGl(lines) {
        return lines.reduce((s, l) => s.add(new client_1.Prisma.Decimal(l.baseDebit.toString())).sub(new client_1.Prisma.Decimal(l.baseCredit.toString())), new client_1.Prisma.Decimal(0));
    }
    (0, vitest_1.it)('a credit note on a PAID invoice still reduces the total (the dropped-CN bug)', () => {
        const lines = [
            { bucketKey: 'inv-1', baseDebit: '118', baseCredit: '0' },
            { bucketKey: 'inv-1', baseDebit: '0', baseCredit: '118' },
            { bucketKey: 'inv-1', baseDebit: '0', baseCredit: '100' },
            { bucketKey: 'inv-2', baseDebit: '500', baseCredit: '0' },
        ];
        const result = (0, aging_1.buildSubLedgerAging)(lines, asOf, arOpts);
        (0, vitest_1.expect)(result.total.toString()).toBe('400');
        (0, vitest_1.expect)(result.total.equals(sumGl(lines))).toBe(true);
        const credit = result.rows.find((r) => r.id === 'inv-1');
        (0, vitest_1.expect)(credit?.amount).toBe('-100');
    });
    (0, vitest_1.it)('over-credit (CN > outstanding) yields a negative row and still ties to GL', () => {
        const lines = [
            { bucketKey: 'inv-1', baseDebit: '200', baseCredit: '0' },
            { bucketKey: 'inv-1', baseDebit: '0', baseCredit: '50' },
            { bucketKey: 'inv-1', baseDebit: '0', baseCredit: '300' },
        ];
        const result = (0, aging_1.buildSubLedgerAging)(lines, asOf, arOpts);
        (0, vitest_1.expect)(result.total.toString()).toBe('-150');
        (0, vitest_1.expect)(result.total.equals(sumGl(lines))).toBe(true);
    });
    (0, vitest_1.it)('drops fully-settled invoices but keeps the grand total equal to the GL', () => {
        const lines = [
            { bucketKey: 'inv-1', baseDebit: '100', baseCredit: '0' },
            { bucketKey: 'inv-1', baseDebit: '0', baseCredit: '100' },
            { bucketKey: 'inv-2', baseDebit: '300', baseCredit: '0' },
            { bucketKey: 'inv-2', baseDebit: '0', baseCredit: '120' },
        ];
        const result = (0, aging_1.buildSubLedgerAging)(lines, asOf, arOpts);
        (0, vitest_1.expect)(result.rows.find((r) => r.id === 'inv-1')).toBeUndefined();
        (0, vitest_1.expect)(result.total.toString()).toBe('180');
        (0, vitest_1.expect)(result.total.equals(sumGl(lines))).toBe(true);
    });
    (0, vitest_1.it)('unattributed lines (opening / manual JE) collapse into one row and tie out', () => {
        const lines = [
            { bucketKey: null, baseDebit: '1000', baseCredit: '0' },
            { bucketKey: null, baseDebit: '0', baseCredit: '200' },
            { bucketKey: 'inv-1', baseDebit: '500', baseCredit: '0' },
        ];
        const result = (0, aging_1.buildSubLedgerAging)(lines, asOf, {
            ...arOpts,
            unappliedLabel: 'Unapplied credits / opening balance',
        });
        const opening = result.rows.find((r) => r.id === '__unapplied__');
        (0, vitest_1.expect)(opening?.amount).toBe('800');
        (0, vitest_1.expect)(opening?.label).toBe('Unapplied credits / opening balance');
        (0, vitest_1.expect)(opening?.bucket).toBe('current');
        (0, vitest_1.expect)(result.total.toString()).toBe('1300');
        (0, vitest_1.expect)(result.total.equals(sumGl(lines))).toBe(true);
    });
    (0, vitest_1.it)('full demo shape: AR aging grand total == GL AR control (407,926.94)', () => {
        const lines = [
            { bucketKey: 'inv-1', baseDebit: '1313930', baseCredit: '0' },
            { bucketKey: 'inv-1', baseDebit: '0', baseCredit: '841340' },
            { bucketKey: 'inv-1', baseDebit: '0', baseCredit: '64663.06' },
        ];
        const result = (0, aging_1.buildSubLedgerAging)(lines, asOf, arOpts);
        (0, vitest_1.expect)(result.total.toString()).toBe('407926.94');
        (0, vitest_1.expect)(result.total.equals(sumGl(lines))).toBe(true);
    });
});
(0, vitest_1.describe)('buildSubLedgerAging — AP control (credit-natured, debit notes)', () => {
    const due = daysAgo(asOf, 10);
    const docs = new Map([['po-1', { label: 'PO-1 / Supplier', dueDate: due }]]);
    const apOpts = { nature: 'credit', docs };
    (0, vitest_1.it)('payable outstanding = Σ credit − Σ debit; debit note on a paid bill reduces it', () => {
        const lines = [
            { bucketKey: 'po-1', baseDebit: '0', baseCredit: '363263' },
            { bucketKey: 'po-1', baseDebit: '209892.50', baseCredit: '0' },
        ];
        const result = (0, aging_1.buildSubLedgerAging)(lines, asOf, apOpts);
        (0, vitest_1.expect)(result.total.toString()).toBe('153370.5');
        const glCredit = lines.reduce((s, l) => s.add(new client_1.Prisma.Decimal(l.baseCredit.toString())).sub(new client_1.Prisma.Decimal(l.baseDebit.toString())), new client_1.Prisma.Decimal(0));
        (0, vitest_1.expect)(result.total.equals(glCredit)).toBe(true);
    });
});
//# sourceMappingURL=aging.spec.js.map