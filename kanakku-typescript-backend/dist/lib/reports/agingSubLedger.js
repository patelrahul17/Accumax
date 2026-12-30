"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.loadArSubLedger = loadArSubLedger;
exports.loadApSubLedger = loadApSubLedger;
const contactIdentity_1 = require("../contacts/contactIdentity");
async function controlAccountId(tx, userId, roleKey) {
    const m = await tx.ledgerAccountMapping.findFirst({ where: { userId, roleKey }, select: { accountId: true } });
    return m?.accountId ?? null;
}
async function controlLines(tx, userId, accountId, asOf) {
    const rows = await tx.journalLine.findMany({
        where: { accountId, journalEntry: { userId, isDeleted: false, entryDate: { lte: asOf } } },
        select: {
            baseDebit: true,
            baseCredit: true,
            journalEntry: { select: { sourceType: true, sourceId: true } },
        },
    });
    return rows.map((r) => ({
        baseDebit: r.baseDebit,
        baseCredit: r.baseCredit,
        sourceType: r.journalEntry.sourceType,
        sourceId: r.journalEntry.sourceId,
    }));
}
async function loadArSubLedger(tx, userId, asOf) {
    const accountId = await controlAccountId(tx, userId, 'AR');
    if (!accountId)
        return { available: false, lines: [], docs: new Map() };
    const raw = await controlLines(tx, userId, accountId, asOf);
    const paymentIds = raw.filter((l) => l.sourceType === 'InvoicePayment' && l.sourceId).map((l) => l.sourceId);
    const creditNoteIds = raw.filter((l) => l.sourceType === 'CreditNote' && l.sourceId).map((l) => l.sourceId);
    const [payments, creditNotes] = await Promise.all([
        paymentIds.length
            ? tx.invoicePayment.findMany({ where: { id: { in: paymentIds } }, select: { id: true, invoiceId: true } })
            : Promise.resolve([]),
        creditNoteIds.length
            ? tx.creditNote.findMany({ where: { id: { in: creditNoteIds } }, select: { id: true, invoiceId: true } })
            : Promise.resolve([]),
    ]);
    const paymentToInvoice = new Map(payments.map((p) => [p.id, p.invoiceId]));
    const creditNoteToInvoice = new Map(creditNotes.map((c) => [c.id, c.invoiceId]));
    const resolveInvoiceId = (l) => {
        if (!l.sourceId)
            return null;
        switch (l.sourceType) {
            case 'Invoice':
                return l.sourceId;
            case 'InvoicePayment':
                return paymentToInvoice.get(l.sourceId) ?? null;
            case 'CreditNote':
                return creditNoteToInvoice.get(l.sourceId) ?? null;
            default:
                return null;
        }
    };
    const lines = raw.map((l) => ({
        bucketKey: resolveInvoiceId(l),
        baseDebit: l.baseDebit,
        baseCredit: l.baseCredit,
    }));
    const invoiceIds = [...new Set(lines.map((l) => l.bucketKey).filter((k) => !!k))];
    const invoices = invoiceIds.length
        ? await tx.invoice.findMany({
            where: { id: { in: invoiceIds } },
            select: { id: true, invoiceNumber: true, invoiceDate: true, dueDate: true, customer: { select: { name: true } } },
        })
        : [];
    const docs = new Map();
    for (const inv of invoices) {
        docs.set(inv.id, {
            label: `${inv.invoiceNumber ?? inv.id} / ${inv.customer?.name ?? ''}`.trim(),
            dueDate: inv.dueDate ?? inv.invoiceDate,
        });
    }
    return { available: true, lines, docs };
}
async function loadApSubLedger(tx, userId, asOf) {
    const accountId = await controlAccountId(tx, userId, 'AP');
    if (!accountId)
        return { available: false, lines: [], docs: new Map() };
    const raw = await controlLines(tx, userId, accountId, asOf);
    const paymentIds = raw.filter((l) => l.sourceType === 'SupplierPayment' && l.sourceId).map((l) => l.sourceId);
    const debitNoteIds = raw.filter((l) => l.sourceType === 'DebitNote' && l.sourceId).map((l) => l.sourceId);
    const [payments, debitNotes] = await Promise.all([
        paymentIds.length
            ? tx.supplierPayment.findMany({ where: { id: { in: paymentIds } }, select: { id: true, purchaseId: true } })
            : Promise.resolve([]),
        debitNoteIds.length
            ? tx.debitNote.findMany({ where: { id: { in: debitNoteIds } }, select: { id: true, purchaseId: true } })
            : Promise.resolve([]),
    ]);
    const paymentToPurchase = new Map(payments.map((p) => [p.id, p.purchaseId]));
    const debitNoteToPurchase = new Map(debitNotes.map((d) => [d.id, d.purchaseId]));
    const resolvePurchaseId = (l) => {
        if (!l.sourceId)
            return null;
        switch (l.sourceType) {
            case 'Purchase':
                return l.sourceId;
            case 'SupplierPayment':
                return paymentToPurchase.get(l.sourceId) ?? null;
            case 'DebitNote':
                return debitNoteToPurchase.get(l.sourceId) ?? null;
            default:
                return null;
        }
    };
    const lines = raw.map((l) => ({
        bucketKey: resolvePurchaseId(l),
        baseDebit: l.baseDebit,
        baseCredit: l.baseCredit,
    }));
    const purchaseIds = [...new Set(lines.map((l) => l.bucketKey).filter((k) => !!k))];
    const purchases = purchaseIds.length
        ? await tx.purchase.findMany({
            where: { id: { in: purchaseIds } },
            select: {
                id: true,
                purchaseId: true,
                dueDate: true,
                contact: { select: { firstName: true, lastName: true, organisation: true } },
                billFromUser: { select: { firstName: true, lastName: true } },
            },
        })
        : [];
    const docs = new Map();
    for (const p of purchases) {
        const supplierName = p.contact
            ? (0, contactIdentity_1.resolveDisplayName)(p.contact)
            : `${p.billFromUser?.firstName ?? ''} ${p.billFromUser?.lastName ?? ''}`.trim();
        docs.set(p.id, {
            label: `${p.purchaseId ?? p.id} / ${supplierName}`.trim(),
            dueDate: p.dueDate,
        });
    }
    return { available: true, lines, docs };
}
//# sourceMappingURL=agingSubLedger.js.map