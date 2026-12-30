"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getRevenueSummary = getRevenueSummary;
exports.getExpenseSummary = getExpenseSummary;
exports.getGstSummary = getGstSummary;
exports.getOutstandingInvoices = getOutstandingInvoices;
exports.getTopDebtors = getTopDebtors;
exports.getDashboardOverview = getDashboardOverview;
exports.searchCustomers = searchCustomers;
exports.getCustomerSummary = getCustomerSummary;
const prisma_1 = require("./prisma");
function num(value) {
    if (value === null || value === undefined)
        return 0;
    const n = Number(value);
    return Number.isFinite(n) ? n : 0;
}
function startOfMonth(d) {
    const r = new Date(d.getFullYear(), d.getMonth(), 1);
    r.setHours(0, 0, 0, 0);
    return r;
}
function endOfDay(d) {
    const r = new Date(d);
    r.setHours(23, 59, 59, 999);
    return r;
}
function startOfDay(d) {
    const r = new Date(d);
    r.setHours(0, 0, 0, 0);
    return r;
}
const OPEN_INVOICE_STATUSES = ['UNPAID', 'OVERDUE', 'PARTIALLY_PAID', 'SENT'];
const OPEN_PURCHASE_STATUSES = ['new', 'pending', 'partially_paid'];
async function getRevenueSummary(userId, fromDate, toDate) {
    const from = startOfDay(fromDate);
    const to = endOfDay(toDate);
    const invoices = await prisma_1.prisma.invoice.findMany({
        where: {
            userId,
            isDeleted: false,
            invoiceType: 'INVOICE',
            invoiceDate: { gte: from, lte: to },
            status: { in: ['UNPAID', 'PAID', 'PARTIALLY_PAID', 'OVERDUE', 'SENT'] },
        },
        select: {
            TotalAmount: true,
            taxableAmount: true,
            vat: true,
            payments: { where: { isVoided: false }, select: { amount: true } },
        },
    });
    let totalInvoiced = 0;
    let taxableRevenue = 0;
    let outputTax = 0;
    let outstanding = 0;
    for (const inv of invoices) {
        const total = num(inv.TotalAmount);
        const paid = inv.payments.reduce((s, p) => s + num(p.amount), 0);
        totalInvoiced += total;
        taxableRevenue += num(inv.taxableAmount);
        outputTax += num(inv.vat);
        outstanding += Math.max(0, total - paid);
    }
    const paidAgg = await prisma_1.prisma.invoicePayment.aggregate({
        where: {
            isVoided: false,
            received_on: { gte: from, lte: to },
            invoice: { userId, isDeleted: false, invoiceType: 'INVOICE' },
        },
        _sum: { amount: true },
    });
    const totalPaid = num(paidAgg._sum.amount);
    return {
        from,
        to,
        invoiceCount: invoices.length,
        totalInvoiced,
        taxableRevenue,
        outputTax,
        totalPaid,
        outstanding,
    };
}
async function getExpenseSummary(userId, fromDate, toDate, categoryName) {
    const from = startOfDay(fromDate);
    const to = endOfDay(toDate);
    const expenses = await prisma_1.prisma.expense.findMany({
        where: {
            userId,
            isDeleted: false,
            expenseDate: { gte: from, lte: to },
            ...(categoryName
                ? { expenseCategory: { title: { contains: categoryName } } }
                : {}),
        },
        select: {
            amount: true,
            expenseCategory: { select: { id: true, title: true } },
        },
    });
    const byCategoryMap = new Map();
    let total = 0;
    for (const e of expenses) {
        const amt = num(e.amount);
        total += amt;
        const key = e.expenseCategory?.id ?? 'uncategorized';
        const name = e.expenseCategory?.title ?? 'Uncategorized';
        const existing = byCategoryMap.get(key);
        if (existing)
            existing.total += amt;
        else
            byCategoryMap.set(key, { name, total: amt });
    }
    return {
        from,
        to,
        total,
        count: expenses.length,
        byCategory: Array.from(byCategoryMap.entries())
            .map(([categoryId, v]) => ({ categoryId, name: v.name, total: v.total }))
            .sort((a, b) => b.total - a.total),
    };
}
async function getGstSummary(userId, fromDate, toDate) {
    const from = startOfDay(fromDate);
    const to = endOfDay(toDate);
    const invoices = await prisma_1.prisma.invoice.findMany({
        where: {
            userId,
            isDeleted: false,
            invoiceType: 'INVOICE',
            invoiceDate: { gte: from, lte: to },
            status: { in: ['UNPAID', 'PAID', 'PARTIALLY_PAID', 'OVERDUE', 'SENT'] },
        },
        select: { items: true, vat: true },
    });
    const creditNotes = await prisma_1.prisma.creditNote.findMany({
        where: {
            userId,
            isDeleted: false,
            status: { not: 'CANCELLED' },
            creditNoteDate: { gte: from, lte: to },
        },
        select: { items: true, vat: true },
    });
    const purchases = await prisma_1.prisma.purchase.findMany({
        where: {
            userId,
            isDeleted: false,
            purchaseDate: { gte: from, lte: to },
        },
        select: { items: true, totalTax: true },
    });
    const accumulate = (docs, fallbackField) => {
        const byKind = {};
        let total = 0;
        for (const doc of docs) {
            const items = doc.items ?? [];
            let docHadTaxes = false;
            for (const item of items) {
                for (const t of item.taxes ?? []) {
                    const k = t.kind ?? 'OTHER';
                    const amt = num(t.amount);
                    byKind[k] = (byKind[k] ?? 0) + amt;
                    total += amt;
                    docHadTaxes = true;
                }
            }
            if (!docHadTaxes) {
                const fallback = num(doc[fallbackField]);
                if (fallback) {
                    byKind.OTHER = (byKind.OTHER ?? 0) + fallback;
                    total += fallback;
                }
            }
        }
        return { byKind, total };
    };
    const outward = accumulate(invoices, 'vat');
    const inward = accumulate(purchases, 'totalTax');
    const cdnr = accumulate(creditNotes, 'vat');
    for (const k of Object.keys(cdnr.byKind)) {
        outward.byKind[k] = (outward.byKind[k] ?? 0) - cdnr.byKind[k];
    }
    const outwardTotal = outward.total - cdnr.total;
    const netByKind = {};
    for (const k of Object.keys({ ...outward.byKind, ...inward.byKind })) {
        netByKind[k] = (outward.byKind[k] ?? 0) - (inward.byKind[k] ?? 0);
    }
    const rcAgg = await prisma_1.prisma.invoice.aggregate({
        where: {
            userId,
            isDeleted: false,
            invoiceType: 'INVOICE',
            taxTreatment: 'REVERSE_CHARGE',
            invoiceDate: { gte: from, lte: to },
        },
        _count: { id: true },
        _sum: { taxableAmount: true },
    });
    return {
        from,
        to,
        outwardByKind: outward.byKind,
        outwardTotal,
        inwardByKind: inward.byKind,
        inwardTotal: inward.total,
        netByKind,
        netTotal: outwardTotal - inward.total,
        reverseCharge: {
            count: rcAgg._count.id,
            taxableValue: num(rcAgg._sum.taxableAmount),
        },
    };
}
async function getOutstandingInvoices(userId, opts = {}) {
    const now = startOfDay(new Date());
    const invoices = await prisma_1.prisma.invoice.findMany({
        where: {
            userId,
            isDeleted: false,
            invoiceType: 'INVOICE',
            status: { in: [...OPEN_INVOICE_STATUSES] },
            ...(opts.customerName
                ? { billToCustomer: { name: { contains: opts.customerName } } }
                : {}),
        },
        select: {
            id: true,
            invoiceNumber: true,
            invoiceDate: true,
            dueDate: true,
            TotalAmount: true,
            status: true,
            billToCustomer: { select: { name: true } },
            payments: { where: { isVoided: false }, select: { amount: true } },
        },
        orderBy: { dueDate: 'asc' },
    });
    const rows = [];
    let totalOutstanding = 0;
    for (const inv of invoices) {
        const total = num(inv.TotalAmount);
        const paid = inv.payments.reduce((s, p) => s + num(p.amount), 0);
        const outstanding = total - paid;
        if (outstanding <= 0)
            continue;
        const due = inv.dueDate ?? inv.invoiceDate;
        const daysOverdue = Math.floor((now.getTime() - new Date(due).getTime()) / 86_400_000);
        if (opts.minDaysOverdue !== undefined && daysOverdue < opts.minDaysOverdue)
            continue;
        rows.push({
            invoiceId: inv.id,
            invoiceNumber: inv.invoiceNumber,
            customerName: inv.billToCustomer?.name ?? null,
            invoiceDate: inv.invoiceDate,
            dueDate: inv.dueDate,
            total,
            paid,
            outstanding,
            daysOverdue: Math.max(0, daysOverdue),
            status: inv.status,
        });
        totalOutstanding += outstanding;
    }
    rows.sort((a, b) => b.daysOverdue - a.daysOverdue);
    return { invoices: rows, totalOutstanding };
}
async function getTopDebtors(userId, limit = 5) {
    const now = startOfDay(new Date());
    const invoices = await prisma_1.prisma.invoice.findMany({
        where: {
            userId,
            isDeleted: false,
            invoiceType: 'INVOICE',
            status: { in: [...OPEN_INVOICE_STATUSES] },
        },
        select: {
            invoiceDate: true,
            dueDate: true,
            TotalAmount: true,
            billToCustomer: { select: { id: true, name: true } },
            payments: { where: { isVoided: false }, select: { amount: true } },
        },
    });
    const debtorMap = new Map();
    for (const inv of invoices) {
        if (!inv.billToCustomer)
            continue;
        const total = num(inv.TotalAmount);
        const paid = inv.payments.reduce((s, p) => s + num(p.amount), 0);
        const outstanding = total - paid;
        if (outstanding <= 0)
            continue;
        const due = inv.dueDate ?? inv.invoiceDate;
        const ageDays = Math.max(0, Math.floor((now.getTime() - new Date(due).getTime()) / 86_400_000));
        const key = inv.billToCustomer.id;
        const existing = debtorMap.get(key);
        if (existing) {
            existing.outstanding += outstanding;
            existing.oldestInvoiceDays = Math.max(existing.oldestInvoiceDays, ageDays);
            existing.openInvoiceCount += 1;
        }
        else {
            debtorMap.set(key, {
                customerId: inv.billToCustomer.id,
                customerName: inv.billToCustomer.name,
                outstanding,
                oldestInvoiceDays: ageDays,
                openInvoiceCount: 1,
            });
        }
    }
    return Array.from(debtorMap.values())
        .sort((a, b) => b.outstanding - a.outstanding)
        .slice(0, Math.max(1, limit));
}
async function getDashboardOverview(userId) {
    const now = new Date();
    const monthStart = startOfMonth(now);
    const monthEnd = endOfDay(now);
    const openInvoices = await prisma_1.prisma.invoice.findMany({
        where: {
            userId,
            isDeleted: false,
            invoiceType: 'INVOICE',
            status: { in: [...OPEN_INVOICE_STATUSES] },
        },
        select: { TotalAmount: true, payments: { where: { isVoided: false }, select: { amount: true } } },
    });
    const receivables = openInvoices.reduce((s, inv) => {
        const total = num(inv.TotalAmount);
        const paid = inv.payments.reduce((p, pay) => p + num(pay.amount), 0);
        return s + Math.max(0, total - paid);
    }, 0);
    const openPurchases = await prisma_1.prisma.purchase.findMany({
        where: { userId, isDeleted: false, status: { in: [...OPEN_PURCHASE_STATUSES] } },
        select: { balanceAmount: true },
    });
    const payables = openPurchases.reduce((s, p) => s + num(p.balanceAmount), 0);
    const [revenue, expenses] = await Promise.all([
        getRevenueSummary(userId, monthStart, monthEnd),
        getExpenseSummary(userId, monthStart, monthEnd),
    ]);
    const banks = await prisma_1.prisma.bankDetail.findMany({
        where: { userId, isDeleted: false },
        select: { currentBalance: true },
    });
    const cashAndBank = banks.reduce((s, b) => s + num(b.currentBalance), 0);
    return {
        receivables,
        payables,
        revenueMTD: revenue.taxableRevenue,
        expensesMTD: expenses.total,
        netMTD: revenue.taxableRevenue - expenses.total,
        cashAndBank,
    };
}
async function searchCustomers(userId, query, limit = 10) {
    const q = (query ?? '').trim();
    const rows = await prisma_1.prisma.customer.findMany({
        where: {
            userId,
            isDeleted: false,
            ...(q
                ? {
                    OR: [
                        { name: { contains: q } },
                        { email: { contains: q } },
                        { phone: { contains: q } },
                    ],
                }
                : {}),
        },
        select: { id: true, name: true, email: true, phone: true },
        orderBy: { name: 'asc' },
        take: Math.max(1, limit),
    });
    return rows;
}
async function getCustomerSummary(userId, customerName) {
    const customer = await prisma_1.prisma.customer.findFirst({
        where: {
            userId,
            isDeleted: false,
            name: { contains: (customerName ?? '').trim() },
        },
        select: { id: true, name: true, email: true, phone: true },
        orderBy: { name: 'asc' },
    });
    if (!customer) {
        return {
            customer: null,
            totalBilled: 0,
            totalPaid: 0,
            outstanding: 0,
            openInvoiceCount: 0,
            openInvoices: [],
            lastPayment: null,
        };
    }
    const invoices = await prisma_1.prisma.invoice.findMany({
        where: { billTo: customer.id, userId, isDeleted: false, invoiceType: 'INVOICE' },
        select: {
            id: true,
            invoiceNumber: true,
            invoiceDate: true,
            dueDate: true,
            TotalAmount: true,
            status: true,
            payments: { where: { isVoided: false }, select: { amount: true, received_on: true } },
        },
        orderBy: { invoiceDate: 'desc' },
    });
    let totalBilled = 0;
    let totalPaid = 0;
    let outstanding = 0;
    const openInvoices = [];
    let lastPayment = null;
    for (const inv of invoices) {
        const total = num(inv.TotalAmount);
        const paid = inv.payments.reduce((s, p) => s + num(p.amount), 0);
        totalBilled += total;
        totalPaid += paid;
        const open = Math.max(0, total - paid);
        outstanding += open;
        if (open > 0) {
            openInvoices.push({
                invoiceId: inv.id,
                invoiceNumber: inv.invoiceNumber,
                invoiceDate: inv.invoiceDate,
                dueDate: inv.dueDate,
                total,
                outstanding: open,
                status: inv.status,
            });
        }
        for (const p of inv.payments) {
            const receivedOn = new Date(p.received_on);
            if (!lastPayment || receivedOn > lastPayment.receivedOn) {
                lastPayment = { amount: num(p.amount), receivedOn };
            }
        }
    }
    return {
        customer,
        totalBilled,
        totalPaid,
        outstanding,
        openInvoiceCount: openInvoices.length,
        openInvoices,
        lastPayment,
    };
}
//# sourceMappingURL=financialQueries.js.map