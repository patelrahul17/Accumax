"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.creditNoteTotalsByInvoice = creditNoteTotalsByInvoice;
exports.netInvoiceOutstanding = netInvoiceOutstanding;
exports.buildSubLedgerAging = buildSubLedgerAging;
exports.bucketAging = bucketAging;
const client_1 = require("@prisma/client");
const ZERO = new client_1.Prisma.Decimal(0);
const MS_PER_DAY = 86_400_000;
function classifyDays(days) {
    if (days <= 0)
        return 'current';
    if (days <= 30)
        return 'd1_30';
    if (days <= 60)
        return 'd31_60';
    if (days <= 90)
        return 'd61_90';
    return 'd90plus';
}
function creditNoteTotalsByInvoice(creditNotes) {
    const byInvoice = new Map();
    for (const cn of creditNotes) {
        const prev = byInvoice.get(cn.invoiceId) ?? ZERO;
        byInvoice.set(cn.invoiceId, prev.add(new client_1.Prisma.Decimal(cn.totalAmount.toString())));
    }
    return byInvoice;
}
function netInvoiceOutstanding(totalAmount, totalPaid, creditNoted) {
    return new client_1.Prisma.Decimal(totalAmount.toString())
        .sub(new client_1.Prisma.Decimal(totalPaid.toString()))
        .sub(new client_1.Prisma.Decimal(creditNoted.toString()));
}
function buildSubLedgerAging(lines, asOf, opts) {
    const netByKey = new Map();
    for (const line of lines) {
        const debit = new client_1.Prisma.Decimal(line.baseDebit.toString());
        const credit = new client_1.Prisma.Decimal(line.baseCredit.toString());
        const signed = opts.nature === 'debit' ? debit.sub(credit) : credit.sub(debit);
        const key = line.bucketKey ?? '__unapplied__';
        netByKey.set(key, (netByKey.get(key) ?? ZERO).add(signed));
    }
    const items = [];
    for (const [key, amount] of netByKey) {
        if (amount.isZero())
            continue;
        const doc = key !== '__unapplied__' ? opts.docs.get(key) : undefined;
        items.push({
            id: key,
            label: doc?.label ?? opts.unappliedLabel ?? 'Unapplied / opening balance',
            amount: amount.toString(),
            dueDate: doc?.dueDate ?? asOf,
        });
    }
    return bucketAging(items, asOf);
}
function bucketAging(items, asOf) {
    const buckets = {
        current: ZERO,
        d1_30: ZERO,
        d31_60: ZERO,
        d61_90: ZERO,
        d90plus: ZERO,
    };
    let total = ZERO;
    const rows = [];
    for (const item of items) {
        const daysOverdue = Math.floor((asOf.getTime() - item.dueDate.getTime()) / MS_PER_DAY);
        const bucket = classifyDays(daysOverdue);
        const amt = new client_1.Prisma.Decimal(item.amount);
        buckets[bucket] = buckets[bucket].add(amt);
        total = total.add(amt);
        rows.push({ ...item, daysOverdue, bucket });
    }
    return { buckets, total, rows };
}
//# sourceMappingURL=aging.js.map