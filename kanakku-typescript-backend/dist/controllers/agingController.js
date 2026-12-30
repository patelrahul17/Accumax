"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.arAging = arAging;
exports.apAging = apAging;
exports.collections = collections;
const client_1 = require("@prisma/client");
const prisma_1 = require("../lib/prisma");
const tenantScope_1 = require("../lib/tenantScope");
const aging_1 = require("../lib/reports/aging");
const agingSubLedger_1 = require("../lib/reports/agingSubLedger");
const contactIdentity_1 = require("../lib/contacts/contactIdentity");
const asOf_1 = require("../lib/reports/asOf");
function handleUnauthorized(res, err) {
    if (err instanceof tenantScope_1.UnauthorizedError) {
        res.status(err.status).json({ success: false, message: err.message });
        return true;
    }
    return false;
}
async function ledgerLive(userId) {
    const s = await prisma_1.prisma.companySettings.findFirst({
        where: { userId },
        select: { ledgerInitialized: true },
    });
    return !!s?.ledgerInitialized;
}
function agingResponse(asOf, result) {
    return {
        asOf: asOf.toISOString(),
        buckets: {
            current: Number(result.buckets.current),
            d1_30: Number(result.buckets.d1_30),
            d31_60: Number(result.buckets.d31_60),
            d61_90: Number(result.buckets.d61_90),
            d90plus: Number(result.buckets.d90plus),
        },
        total: Number(result.total),
        rows: result.rows.map((r) => ({
            id: r.id,
            label: r.label,
            amount: Number(r.amount),
            dueDate: r.dueDate.toISOString(),
            daysOverdue: r.daysOverdue,
            bucket: r.bucket,
        })),
    };
}
async function arAging(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const asOf = (0, asOf_1.parseAsOf)(req.query.asOf);
        if (await ledgerLive(userId)) {
            const sub = await (0, agingSubLedger_1.loadArSubLedger)(prisma_1.prisma, userId, asOf);
            if (sub.available) {
                const result = (0, aging_1.buildSubLedgerAging)(sub.lines, asOf, {
                    nature: 'debit',
                    docs: sub.docs,
                    unappliedLabel: 'Unapplied credits / opening balance',
                });
                res.json({ success: true, data: agingResponse(asOf, result) });
                return;
            }
        }
        const invoices = await prisma_1.prisma.invoice.findMany({
            where: {
                userId,
                isDeleted: false,
                invoiceType: 'INVOICE',
                status: { notIn: ['DRAFT', 'CANCELLED'] },
                invoiceDate: { lte: asOf },
            },
            select: {
                id: true,
                invoiceNumber: true,
                invoiceDate: true,
                dueDate: true,
                TotalAmount: true,
                customer: { select: { name: true } },
                contact: {
                    select: { id: true, firstName: true, lastName: true, organisation: true },
                },
                payments: { where: { isVoided: false, received_on: { lte: asOf } }, select: { amount: true } },
            },
        });
        const invoiceIds = invoices.map((inv) => inv.id);
        const creditNoteByInvoice = invoiceIds.length > 0
            ? (0, aging_1.creditNoteTotalsByInvoice)(await prisma_1.prisma.creditNote.findMany({
                where: { userId, isDeleted: false, invoiceId: { in: invoiceIds }, creditNoteDate: { lte: asOf } },
                select: { invoiceId: true, totalAmount: true },
            }))
            : new Map();
        const items = [];
        for (const inv of invoices) {
            const totalPaid = inv.payments.reduce((acc, p) => acc.add(new client_1.Prisma.Decimal(p.amount.toString())), new client_1.Prisma.Decimal(0));
            const creditNoted = creditNoteByInvoice.get(inv.id) ?? new client_1.Prisma.Decimal(0);
            const outstanding = (0, aging_1.netInvoiceOutstanding)(inv.TotalAmount, totalPaid, creditNoted);
            if (outstanding.lte(0))
                continue;
            const dueDate = inv.dueDate ?? inv.invoiceDate;
            const partyName = (inv.contact ? (0, contactIdentity_1.resolveDisplayName)(inv.contact) : '') || inv.customer?.name || '';
            const label = `${inv.invoiceNumber ?? inv.id} / ${partyName}`.trim();
            items.push({
                id: inv.id,
                label,
                amount: outstanding.toString(),
                dueDate,
            });
        }
        const result = (0, aging_1.bucketAging)(items, asOf);
        res.json({ success: true, data: agingResponse(asOf, result) });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('Error fetching AR aging:', err);
        res.status(500).json({
            success: false,
            message: 'Failed to fetch AR aging report',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function apAging(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const asOf = (0, asOf_1.parseAsOf)(req.query.asOf);
        if (await ledgerLive(userId)) {
            const sub = await (0, agingSubLedger_1.loadApSubLedger)(prisma_1.prisma, userId, asOf);
            if (sub.available) {
                const result = (0, aging_1.buildSubLedgerAging)(sub.lines, asOf, {
                    nature: 'credit',
                    docs: sub.docs,
                    unappliedLabel: 'Unapplied debits / opening balance',
                });
                res.json({ success: true, data: agingResponse(asOf, result) });
                return;
            }
        }
        const purchases = await prisma_1.prisma.purchase.findMany({
            where: {
                userId,
                isDeleted: false,
                status: { not: 'cancelled' },
                purchaseDate: { lte: asOf },
            },
            select: {
                id: true,
                purchaseId: true,
                dueDate: true,
                balanceAmount: true,
                contact: { select: { firstName: true, lastName: true, organisation: true } },
                billFromUser: { select: { firstName: true, lastName: true } },
                supplierPayments: {
                    where: { isVoided: false, paymentDate: { gt: asOf } },
                    select: { amount: true },
                },
            },
        });
        const items = [];
        for (const p of purchases) {
            const laterPaid = p.supplierPayments.reduce((acc, sp) => acc.add(new client_1.Prisma.Decimal(sp.amount.toString())), new client_1.Prisma.Decimal(0));
            const outstanding = new client_1.Prisma.Decimal(p.balanceAmount.toString()).add(laterPaid);
            if (outstanding.lte(0))
                continue;
            const supplierName = p.contact
                ? (0, contactIdentity_1.resolveDisplayName)(p.contact)
                : `${p.billFromUser?.firstName ?? ''} ${p.billFromUser?.lastName ?? ''}`.trim();
            const label = `${p.purchaseId ?? p.id} / ${supplierName}`.trim();
            items.push({
                id: p.id,
                label,
                amount: outstanding.toString(),
                dueDate: p.dueDate,
            });
        }
        const result = (0, aging_1.bucketAging)(items, asOf);
        res.json({ success: true, data: agingResponse(asOf, result) });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('Error fetching AP aging:', err);
        res.status(500).json({
            success: false,
            message: 'Failed to fetch AP aging report',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
const DUNNING_STAGE = {
    d1_30: 'reminder',
    d31_60: 'first_notice',
    d61_90: 'second_notice',
    d90plus: 'final_notice',
};
async function collections(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const asOf = (0, asOf_1.parseAsOf)(req.query.asOf);
        const invoices = await prisma_1.prisma.invoice.findMany({
            where: {
                userId,
                isDeleted: false,
                invoiceType: 'INVOICE',
                status: { notIn: ['DRAFT', 'CANCELLED'] },
                invoiceDate: { lte: asOf },
            },
            select: {
                id: true,
                invoiceNumber: true,
                invoiceDate: true,
                dueDate: true,
                TotalAmount: true,
                customer: { select: { name: true } },
                contact: {
                    select: { id: true, firstName: true, lastName: true, organisation: true },
                },
                payments: { where: { isVoided: false, received_on: { lte: asOf } }, select: { amount: true } },
            },
        });
        const invoiceIds = invoices.map((inv) => inv.id);
        const creditNoteByInvoice = invoiceIds.length > 0
            ? (0, aging_1.creditNoteTotalsByInvoice)(await prisma_1.prisma.creditNote.findMany({
                where: { userId, isDeleted: false, invoiceId: { in: invoiceIds }, creditNoteDate: { lte: asOf } },
                select: { invoiceId: true, totalAmount: true },
            }))
            : new Map();
        const items = [];
        for (const inv of invoices) {
            const totalPaid = inv.payments.reduce((acc, p) => acc.add(new client_1.Prisma.Decimal(p.amount.toString())), new client_1.Prisma.Decimal(0));
            const creditNoted = creditNoteByInvoice.get(inv.id) ?? new client_1.Prisma.Decimal(0);
            const outstanding = (0, aging_1.netInvoiceOutstanding)(inv.TotalAmount, totalPaid, creditNoted);
            if (outstanding.lte(0))
                continue;
            const dueDate = inv.dueDate ?? inv.invoiceDate;
            const partyName = (inv.contact ? (0, contactIdentity_1.resolveDisplayName)(inv.contact) : '') || inv.customer?.name || '';
            const label = `${inv.invoiceNumber ?? inv.id} / ${partyName}`.trim();
            items.push({
                id: inv.id,
                label,
                amount: outstanding.toString(),
                dueDate,
            });
        }
        const result = (0, aging_1.bucketAging)(items, asOf);
        const overdueRows = result.rows
            .filter((r) => r.daysOverdue > 0)
            .sort((a, b) => b.daysOverdue - a.daysOverdue)
            .map((r) => ({
            id: r.id,
            label: r.label,
            amount: r.amount,
            dueDate: r.dueDate.toISOString(),
            daysOverdue: r.daysOverdue,
            bucket: r.bucket,
            dunningStage: DUNNING_STAGE[r.bucket] ?? 'reminder',
        }));
        res.json({
            success: true,
            data: {
                asOf: asOf.toISOString(),
                buckets: {
                    d1_30: result.buckets.d1_30.toString(),
                    d31_60: result.buckets.d31_60.toString(),
                    d61_90: result.buckets.d61_90.toString(),
                    d90plus: result.buckets.d90plus.toString(),
                },
                total: result.total.sub(result.buckets.current).toString(),
                rows: overdueRows,
            },
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('Error fetching collections report:', err);
        res.status(500).json({
            success: false,
            message: 'Failed to fetch collections report',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
//# sourceMappingURL=agingController.js.map