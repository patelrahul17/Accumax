"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.exportJournalEntries = exportJournalEntries;
exports.exportChartOfAccounts = exportChartOfAccounts;
exports.exportInvoices = exportInvoices;
exports.exportInvoiceItems = exportInvoiceItems;
exports.exportProducts = exportProducts;
exports.exportBankTransactions = exportBankTransactions;
exports.exportCustomers = exportCustomers;
exports.exportTrialBalance = exportTrialBalance;
exports.exportBalanceSheet = exportBalanceSheet;
exports.exportProfitAndLoss = exportProfitAndLoss;
exports.exportArAging = exportArAging;
exports.exportApAging = exportApAging;
exports.exportBackupZip = exportBackupZip;
const client_1 = require("@prisma/client");
const archiver_1 = __importDefault(require("archiver"));
const prisma_1 = require("../lib/prisma");
const tenantScope_1 = require("../lib/tenantScope");
const csv_1 = require("../lib/export/csv");
const statements_1 = require("../lib/ledger/statements");
const aging_1 = require("../lib/reports/aging");
const agingSubLedger_1 = require("../lib/reports/agingSubLedger");
const asOf_1 = require("../lib/reports/asOf");
const contactIdentity_1 = require("../lib/contacts/contactIdentity");
const APP_VERSION = process.env.APP_VERSION || '1.0.4';
function handleError(res, err, what) {
    if (err instanceof tenantScope_1.UnauthorizedError) {
        res.status(err.status).json({ success: false, message: err.message });
        return;
    }
    console.error(`export ${what} error:`, err);
    res.status(500).json({ success: false, message: `Failed to export ${what}` });
}
function sendCsv(res, filename, csv) {
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(csv);
}
const dec = (v) => (v == null ? '' : String(v));
const iso = (d) => (d ? d.toISOString().slice(0, 10) : '');
async function loadAccountBalances(userId, opts) {
    const accounts = await prisma_1.prisma.account.findMany({
        where: { userId, isDeleted: false },
        include: {
            journalLines: {
                where: {
                    journalEntry: {
                        userId,
                        isDeleted: false,
                        entryDate: opts.from ? { gte: opts.from, lte: opts.to } : { lte: opts.to },
                    },
                },
                select: { baseDebit: true, baseCredit: true },
            },
            roleMappings: { select: { roleKey: true } },
        },
        orderBy: { code: 'asc' },
    });
    return accounts.map((a) => {
        const debit = a.journalLines.reduce((s, l) => s.plus(l.baseDebit), new client_1.Prisma.Decimal(0));
        const credit = a.journalLines.reduce((s, l) => s.plus(l.baseCredit), new client_1.Prisma.Decimal(0));
        return {
            id: a.id,
            code: a.code,
            name: a.name,
            accountType: a.accountType,
            parentId: a.parentId ?? null,
            debit: debit.toString(),
            credit: credit.toString(),
            role: a.roleMappings[0]?.roleKey ?? null,
        };
    });
}
async function ledgerLive(userId) {
    const s = await prisma_1.prisma.companySettings.findFirst({ where: { userId }, select: { ledgerInitialized: true } });
    return !!s?.ledgerInitialized;
}
function dateRange(req) {
    const from = req.query.from;
    const to = req.query.to;
    const toDate = to ? new Date(to) : new Date();
    const fromDate = from ? new Date(from) : new Date(toDate.getFullYear(), 0, 1);
    toDate.setHours(23, 59, 59, 999);
    fromDate.setHours(0, 0, 0, 0);
    return { fromDate, toDate };
}
async function buildJournalEntries(userId) {
    const lines = await prisma_1.prisma.journalLine.findMany({
        where: { journalEntry: { userId, isDeleted: false } },
        select: {
            debit: true,
            credit: true,
            baseDebit: true,
            baseCredit: true,
            description: true,
            account: { select: { code: true, name: true } },
            journalEntry: {
                select: { entryNumber: true, entryDate: true, description: true, reference: true, sourceType: true },
            },
        },
        orderBy: [{ journalEntry: { entryDate: 'asc' } }],
    });
    const rows = lines.map((l) => ({
        entryNumber: l.journalEntry.entryNumber ?? '',
        entryDate: iso(l.journalEntry.entryDate),
        accountCode: l.account.code,
        accountName: l.account.name,
        debit: dec(l.debit),
        credit: dec(l.credit),
        baseDebit: dec(l.baseDebit),
        baseCredit: dec(l.baseCredit),
        reference: l.journalEntry.reference ?? '',
        narration: l.description ?? l.journalEntry.description ?? '',
        source: l.journalEntry.sourceType ?? 'manual',
    }));
    const columns = [
        { key: 'entryNumber', header: 'Entry Number' },
        { key: 'entryDate', header: 'Entry Date' },
        { key: 'accountCode', header: 'Account Code' },
        { key: 'accountName', header: 'Account Name' },
        { key: 'debit', header: 'Debit' },
        { key: 'credit', header: 'Credit' },
        { key: 'baseDebit', header: 'Base Debit' },
        { key: 'baseCredit', header: 'Base Credit' },
        { key: 'reference', header: 'Reference' },
        { key: 'narration', header: 'Narration' },
        { key: 'source', header: 'Source' },
    ];
    return { columns, rows };
}
async function buildChartOfAccounts(userId) {
    const accounts = await prisma_1.prisma.account.findMany({
        where: { userId, isDeleted: false },
        select: {
            code: true,
            name: true,
            accountType: true,
            currencyCode: true,
            parent: { select: { code: true, name: true } },
        },
        orderBy: { code: 'asc' },
    });
    const rows = accounts.map((a) => ({
        code: a.code,
        name: a.name,
        accountType: a.accountType,
        parentCode: a.parent?.code ?? '',
        parentName: a.parent?.name ?? '',
        currencyCode: a.currencyCode ?? '',
    }));
    const columns = [
        { key: 'code', header: 'Code' },
        { key: 'name', header: 'Name' },
        { key: 'accountType', header: 'Account Type' },
        { key: 'parentCode', header: 'Parent Code' },
        { key: 'parentName', header: 'Parent Name' },
        { key: 'currencyCode', header: 'Currency' },
    ];
    return { columns, rows };
}
async function buildInvoices(userId) {
    const invoices = await prisma_1.prisma.invoice.findMany({
        where: { userId, isDeleted: false },
        select: {
            invoiceNumber: true,
            invoiceDate: true,
            dueDate: true,
            status: true,
            invoiceType: true,
            currencyCode: true,
            taxableAmount: true,
            vat: true,
            totalDiscount: true,
            TotalAmount: true,
            customer: { select: { name: true } },
            contact: { select: { organisation: true, firstName: true, lastName: true } },
            payments: { where: { isVoided: false }, select: { amount: true } },
        },
        orderBy: { invoiceDate: 'asc' },
    });
    const rows = invoices.map((inv) => {
        const paid = inv.payments.reduce((s, p) => s.plus(new client_1.Prisma.Decimal(p.amount.toString())), new client_1.Prisma.Decimal(0));
        const balance = new client_1.Prisma.Decimal(inv.TotalAmount.toString()).minus(paid);
        const customerName = inv.customer?.name ??
            inv.contact?.organisation ??
            `${inv.contact?.firstName ?? ''} ${inv.contact?.lastName ?? ''}`.trim();
        return {
            invoiceNumber: inv.invoiceNumber ?? '',
            invoiceType: inv.invoiceType,
            invoiceDate: iso(inv.invoiceDate),
            dueDate: iso(inv.dueDate),
            customer: customerName,
            status: inv.status,
            currencyCode: inv.currencyCode ?? '',
            subtotal: dec(inv.taxableAmount),
            discount: dec(inv.totalDiscount),
            tax: dec(inv.vat),
            total: dec(inv.TotalAmount),
            balance: balance.toString(),
        };
    });
    const columns = [
        { key: 'invoiceNumber', header: 'Invoice Number' },
        { key: 'invoiceType', header: 'Type' },
        { key: 'invoiceDate', header: 'Date' },
        { key: 'dueDate', header: 'Due Date' },
        { key: 'customer', header: 'Customer' },
        { key: 'status', header: 'Status' },
        { key: 'currencyCode', header: 'Currency' },
        { key: 'subtotal', header: 'Subtotal' },
        { key: 'discount', header: 'Discount' },
        { key: 'tax', header: 'Tax' },
        { key: 'total', header: 'Total' },
        { key: 'balance', header: 'Balance Due' },
    ];
    return { columns, rows };
}
async function buildInvoiceItems(userId) {
    const invoices = await prisma_1.prisma.invoice.findMany({
        where: { userId, isDeleted: false },
        select: { invoiceNumber: true, invoiceDate: true, items: true },
        orderBy: { invoiceDate: 'asc' },
    });
    const rows = [];
    for (const inv of invoices) {
        const items = Array.isArray(inv.items) ? inv.items : [];
        for (const it of items) {
            const item = it ?? {};
            rows.push({
                invoiceNumber: inv.invoiceNumber ?? '',
                invoiceDate: iso(inv.invoiceDate),
                item: item.name ?? item.productName ?? item.description ?? '',
                description: item.description ?? '',
                quantity: item.quantity ?? item.qty ?? '',
                rate: item.rate ?? item.price ?? item.unitPrice ?? item.selling_price ?? '',
                discount: item.discount ?? item.discount_value ?? '',
                tax: item.tax ?? item.taxAmount ?? item.vat ?? '',
                amount: item.amount ?? item.total ?? item.lineTotal ?? '',
            });
        }
    }
    const columns = [
        { key: 'invoiceNumber', header: 'Invoice Number' },
        { key: 'invoiceDate', header: 'Invoice Date' },
        { key: 'item', header: 'Item' },
        { key: 'description', header: 'Description' },
        { key: 'quantity', header: 'Quantity' },
        { key: 'rate', header: 'Rate' },
        { key: 'discount', header: 'Discount' },
        { key: 'tax', header: 'Tax' },
        { key: 'amount', header: 'Amount' },
    ];
    return { columns, rows };
}
async function buildProducts() {
    const products = await prisma_1.prisma.product.findMany({
        select: {
            code: true,
            name: true,
            item_type: true,
            barcode: true,
            selling_price: true,
            purchase_price: true,
            discount_type: true,
            discount_value: true,
            stock: true,
            alert_quantity: true,
            enable_inventory: true,
            status: true,
            currencyCode: true,
            category: { select: { category_name: true } },
            brand: { select: { brand_name: true } },
            unit: { select: { unit_name: true } },
            taxGroup: { select: { tax_name: true } },
        },
        orderBy: { name: 'asc' },
    });
    const rows = products.map((p) => ({
        code: p.code,
        name: p.name,
        itemType: p.item_type,
        barcode: p.barcode,
        category: p.category?.category_name ?? '',
        brand: p.brand?.brand_name ?? '',
        unit: p.unit?.unit_name ?? '',
        taxGroup: p.taxGroup?.tax_name ?? '',
        sellingPrice: dec(p.selling_price),
        purchasePrice: dec(p.purchase_price),
        discountType: p.discount_type,
        discountValue: dec(p.discount_value),
        stock: p.stock,
        alertQuantity: p.alert_quantity,
        inventoryEnabled: p.enable_inventory,
        status: p.status,
        currencyCode: p.currencyCode ?? '',
    }));
    const columns = [
        { key: 'code', header: 'Code' },
        { key: 'name', header: 'Name' },
        { key: 'itemType', header: 'Type' },
        { key: 'barcode', header: 'Barcode' },
        { key: 'category', header: 'Category' },
        { key: 'brand', header: 'Brand' },
        { key: 'unit', header: 'Unit' },
        { key: 'taxGroup', header: 'Tax Group' },
        { key: 'sellingPrice', header: 'Selling Price' },
        { key: 'purchasePrice', header: 'Purchase Price' },
        { key: 'discountType', header: 'Discount Type' },
        { key: 'discountValue', header: 'Discount Value' },
        { key: 'stock', header: 'Stock' },
        { key: 'alertQuantity', header: 'Alert Quantity' },
        { key: 'inventoryEnabled', header: 'Inventory Enabled' },
        { key: 'status', header: 'Status' },
        { key: 'currencyCode', header: 'Currency' },
    ];
    return { columns, rows };
}
async function buildBankTransactions(userId) {
    const txns = await prisma_1.prisma.bankTransaction.findMany({
        where: { isDeleted: false, bankAccount: { userId } },
        select: {
            transactionDate: true,
            type: true,
            amount: true,
            balanceAfter: true,
            referenceNo: true,
            remarks: true,
            isReconciled: true,
            explainStatus: true,
            bankAccount: { select: { bankName: true, accountNumber: true } },
            category: { select: { name: true } },
        },
        orderBy: { transactionDate: 'asc' },
    });
    const rows = txns.map((t) => ({
        transactionDate: iso(t.transactionDate),
        bankName: t.bankAccount.bankName,
        accountNumber: t.bankAccount.accountNumber,
        type: t.type,
        amount: dec(t.amount),
        balanceAfter: dec(t.balanceAfter),
        category: t.category?.name ?? '',
        referenceNo: t.referenceNo ?? '',
        remarks: t.remarks ?? '',
        reconciled: t.isReconciled,
        explainStatus: t.explainStatus,
    }));
    const columns = [
        { key: 'transactionDate', header: 'Date' },
        { key: 'bankName', header: 'Bank' },
        { key: 'accountNumber', header: 'Account Number' },
        { key: 'type', header: 'Type' },
        { key: 'amount', header: 'Amount' },
        { key: 'balanceAfter', header: 'Balance After' },
        { key: 'category', header: 'Category' },
        { key: 'referenceNo', header: 'Reference' },
        { key: 'remarks', header: 'Remarks' },
        { key: 'reconciled', header: 'Reconciled' },
        { key: 'explainStatus', header: 'Explain Status' },
    ];
    return { columns, rows };
}
async function buildCustomers(userId) {
    const customers = await prisma_1.prisma.customer.findMany({
        where: { userId, isDeleted: false },
        select: {
            name: true,
            email: true,
            phone: true,
            whatsapp: true,
            website: true,
            gstin: true,
            currencyCode: true,
            status: true,
            notes: true,
            createdAt: true,
        },
        orderBy: { name: 'asc' },
    });
    const rows = customers.map((c) => ({
        name: c.name,
        email: c.email,
        phone: c.phone ?? '',
        whatsapp: c.whatsapp ?? '',
        website: c.website ?? '',
        gstin: c.gstin ?? '',
        currencyCode: c.currencyCode ?? '',
        status: c.status,
        notes: c.notes ?? '',
        createdAt: iso(c.createdAt),
    }));
    const columns = [
        { key: 'name', header: 'name' },
        { key: 'email', header: 'email' },
        { key: 'phone', header: 'phone' },
        { key: 'whatsapp', header: 'whatsapp' },
        { key: 'website', header: 'website' },
        { key: 'gstin', header: 'gstin' },
        { key: 'currencyCode', header: 'currencyCode' },
        { key: 'status', header: 'status' },
        { key: 'notes', header: 'notes' },
        { key: 'createdAt', header: 'createdAt' },
    ];
    return { columns, rows };
}
async function buildContacts(userId) {
    const contacts = await prisma_1.prisma.contact.findMany({
        where: { userId, isDeleted: false },
        select: {
            organisation: true, firstName: true, lastName: true, email: true, billingEmail: true,
            telephone: true, mobile: true, addressLine1: true, addressLine2: true, addressLine3: true,
            town: true, region: true, postcode: true, currencyCode: true, vatRegNumber: true, gstin: true,
            status: true, createdAt: true,
        },
        orderBy: { organisation: 'asc' },
    });
    const rows = contacts.map((c) => ({
        organisation: c.organisation ?? '', firstName: c.firstName ?? '', lastName: c.lastName ?? '',
        email: c.email ?? '', billingEmail: c.billingEmail ?? '', telephone: c.telephone ?? '',
        mobile: c.mobile ?? '', addressLine1: c.addressLine1 ?? '', addressLine2: c.addressLine2 ?? '',
        addressLine3: c.addressLine3 ?? '', town: c.town ?? '', region: c.region ?? '',
        postcode: c.postcode ?? '', currencyCode: c.currencyCode ?? '', vatRegNumber: c.vatRegNumber ?? '',
        gstin: c.gstin ?? '', status: c.status, createdAt: iso(c.createdAt),
    }));
    const columns = Object.keys(rows[0] ?? {
        organisation: '', firstName: '', lastName: '', email: '', billingEmail: '', telephone: '',
        mobile: '', addressLine1: '', addressLine2: '', addressLine3: '', town: '', region: '',
        postcode: '', currencyCode: '', vatRegNumber: '', gstin: '', status: '', createdAt: '',
    }).map((k) => ({ key: k }));
    return { columns, rows };
}
async function buildPurchases(userId) {
    const purchases = await prisma_1.prisma.purchase.findMany({
        where: { userId, isDeleted: false },
        select: {
            purchaseId: true, purchaseDate: true, dueDate: true, status: true, referenceNo: true,
            currencyCode: true, taxableAmount: true, totalTax: true, totalDiscount: true,
            totalAmount: true, paidAmount: true, balanceAmount: true,
            supplier: { select: { supplier_name: true } },
            contact: { select: { organisation: true, firstName: true, lastName: true } },
        },
        orderBy: { purchaseDate: 'asc' },
    });
    const rows = purchases.map((p) => ({
        purchaseId: p.purchaseId ?? '',
        purchaseDate: iso(p.purchaseDate),
        dueDate: iso(p.dueDate),
        supplier: p.supplier?.supplier_name ??
            p.contact?.organisation ??
            `${p.contact?.firstName ?? ''} ${p.contact?.lastName ?? ''}`.trim(),
        status: p.status,
        referenceNo: p.referenceNo ?? '',
        currencyCode: p.currencyCode ?? '',
        subtotal: dec(p.taxableAmount),
        discount: dec(p.totalDiscount),
        tax: dec(p.totalTax),
        total: dec(p.totalAmount),
        paid: dec(p.paidAmount),
        balance: dec(p.balanceAmount),
    }));
    const columns = [
        { key: 'purchaseId', header: 'Purchase ID' },
        { key: 'purchaseDate', header: 'Date' },
        { key: 'dueDate', header: 'Due Date' },
        { key: 'supplier', header: 'Supplier' },
        { key: 'status', header: 'Status' },
        { key: 'referenceNo', header: 'Reference' },
        { key: 'currencyCode', header: 'Currency' },
        { key: 'subtotal', header: 'Subtotal' },
        { key: 'discount', header: 'Discount' },
        { key: 'tax', header: 'Tax' },
        { key: 'total', header: 'Total' },
        { key: 'paid', header: 'Paid' },
        { key: 'balance', header: 'Balance' },
    ];
    return { columns, rows };
}
async function buildExpenses(userId) {
    const expenses = await prisma_1.prisma.expense.findMany({
        where: { userId, isDeleted: false },
        select: {
            expenseId: true, expenseDate: true, amount: true, tax: true, paymentStatus: true,
            description: true, referenceNo: true, currencyCode: true,
            expenseCategory: { select: { title: true } },
            supplier: { select: { supplier_name: true } },
            contact: { select: { id: true, firstName: true, lastName: true, organisation: true } },
        },
        orderBy: { expenseDate: 'asc' },
    });
    const rows = expenses.map((e) => ({
        expenseId: e.expenseId ?? '',
        expenseDate: iso(e.expenseDate),
        category: e.expenseCategory?.title ?? '',
        supplier: (e.contact ? (0, contactIdentity_1.resolveDisplayName)(e.contact) : '') || e.supplier?.supplier_name || '',
        amount: dec(e.amount),
        tax: dec(e.tax),
        currencyCode: e.currencyCode ?? '',
        paymentStatus: e.paymentStatus,
        referenceNo: e.referenceNo ?? '',
        description: e.description ?? '',
    }));
    const columns = [
        { key: 'expenseId', header: 'Expense ID' },
        { key: 'expenseDate', header: 'Date' },
        { key: 'category', header: 'Category' },
        { key: 'supplier', header: 'Supplier' },
        { key: 'amount', header: 'Amount' },
        { key: 'tax', header: 'Tax' },
        { key: 'currencyCode', header: 'Currency' },
        { key: 'paymentStatus', header: 'Payment Status' },
        { key: 'referenceNo', header: 'Reference' },
        { key: 'description', header: 'Description' },
    ];
    return { columns, rows };
}
async function buildInvoicePayments(userId) {
    const payments = await prisma_1.prisma.invoicePayment.findMany({
        where: { invoice: { userId, isDeleted: false }, isVoided: false },
        select: {
            amount: true, received_on: true, reference: true, notes: true, currencyCode: true,
            invoice: { select: { invoiceNumber: true } },
            paymentMode: { select: { name: true } },
        },
        orderBy: { received_on: 'asc' },
    });
    const rows = payments.map((p) => ({
        invoiceNumber: p.invoice.invoiceNumber ?? '',
        receivedOn: iso(p.received_on),
        amount: dec(p.amount),
        currencyCode: p.currencyCode ?? '',
        paymentMode: p.paymentMode?.name ?? '',
        reference: p.reference ?? '',
        notes: p.notes ?? '',
    }));
    const columns = [
        { key: 'invoiceNumber', header: 'Invoice Number' },
        { key: 'receivedOn', header: 'Received On' },
        { key: 'amount', header: 'Amount' },
        { key: 'currencyCode', header: 'Currency' },
        { key: 'paymentMode', header: 'Payment Mode' },
        { key: 'reference', header: 'Reference' },
        { key: 'notes', header: 'Notes' },
    ];
    return { columns, rows };
}
async function buildCreditNotes(userId) {
    const notes = await prisma_1.prisma.creditNote.findMany({
        where: { userId, isDeleted: false },
        select: {
            creditNoteNumber: true, creditNoteDate: true, status: true, reason: true, currencyCode: true,
            taxableAmount: true, vat: true, totalAmount: true,
            invoice: { select: { invoiceNumber: true } },
            customer: { select: { name: true } },
            contact: { select: { id: true, firstName: true, lastName: true, organisation: true } },
        },
        orderBy: { creditNoteDate: 'asc' },
    });
    const rows = notes.map((n) => ({
        creditNoteNumber: n.creditNoteNumber ?? '',
        creditNoteDate: iso(n.creditNoteDate),
        invoiceNumber: n.invoice?.invoiceNumber ?? '',
        customer: (n.contact ? (0, contactIdentity_1.resolveDisplayName)(n.contact) : '') || n.customer?.name || '',
        status: n.status,
        reason: n.reason ?? '',
        currencyCode: n.currencyCode ?? '',
        subtotal: dec(n.taxableAmount),
        tax: dec(n.vat),
        total: dec(n.totalAmount),
    }));
    const columns = [
        { key: 'creditNoteNumber', header: 'Credit Note Number' },
        { key: 'creditNoteDate', header: 'Date' },
        { key: 'invoiceNumber', header: 'Invoice Number' },
        { key: 'customer', header: 'Customer' },
        { key: 'status', header: 'Status' },
        { key: 'reason', header: 'Reason' },
        { key: 'currencyCode', header: 'Currency' },
        { key: 'subtotal', header: 'Subtotal' },
        { key: 'tax', header: 'Tax' },
        { key: 'total', header: 'Total' },
    ];
    return { columns, rows };
}
async function buildDebitNotes(userId) {
    const notes = await prisma_1.prisma.debitNote.findMany({
        where: { userId, isDeleted: false },
        select: {
            debitNoteId: true, debitNoteDate: true, status: true, currencyCode: true,
            taxableAmount: true, totalTax: true, totalAmount: true,
            purchase: { select: { purchaseId: true } },
            supplier: { select: { supplier_name: true } },
            contact: { select: { id: true, firstName: true, lastName: true, organisation: true } },
        },
        orderBy: { debitNoteDate: 'asc' },
    });
    const rows = notes.map((n) => ({
        debitNoteId: n.debitNoteId ?? '',
        debitNoteDate: iso(n.debitNoteDate),
        purchaseId: n.purchase?.purchaseId ?? '',
        supplier: (n.contact ? (0, contactIdentity_1.resolveDisplayName)(n.contact) : '') || n.supplier?.supplier_name || '',
        status: n.status ?? '',
        currencyCode: n.currencyCode ?? '',
        subtotal: dec(n.taxableAmount),
        tax: dec(n.totalTax),
        total: dec(n.totalAmount),
    }));
    const columns = [
        { key: 'debitNoteId', header: 'Debit Note ID' },
        { key: 'debitNoteDate', header: 'Date' },
        { key: 'purchaseId', header: 'Purchase ID' },
        { key: 'supplier', header: 'Supplier' },
        { key: 'status', header: 'Status' },
        { key: 'currencyCode', header: 'Currency' },
        { key: 'subtotal', header: 'Subtotal' },
        { key: 'tax', header: 'Tax' },
        { key: 'total', header: 'Total' },
    ];
    return { columns, rows };
}
async function buildProjects(userId) {
    const projects = await prisma_1.prisma.project.findMany({
        where: { userId },
        select: { code: true, name: true, status: true, billingRate: true, startDate: true, endDate: true, description: true },
        orderBy: { code: 'asc' },
    });
    const rows = projects.map((p) => ({
        code: p.code,
        name: p.name,
        status: p.status,
        billingRate: dec(p.billingRate),
        startDate: iso(p.startDate),
        endDate: iso(p.endDate),
        description: p.description ?? '',
    }));
    const columns = [
        { key: 'code', header: 'Code' },
        { key: 'name', header: 'Name' },
        { key: 'status', header: 'Status' },
        { key: 'billingRate', header: 'Billing Rate' },
        { key: 'startDate', header: 'Start Date' },
        { key: 'endDate', header: 'End Date' },
        { key: 'description', header: 'Description' },
    ];
    return { columns, rows };
}
async function buildTimeEntries(userId) {
    const entries = await prisma_1.prisma.timeEntry.findMany({
        where: { timesheet: { userId } },
        select: {
            date: true, hours: true, billable: true, note: true,
            project: { select: { code: true, name: true } },
            timesheet: {
                select: {
                    weekStartDate: true, status: true,
                    employee: { select: { firstName: true, lastName: true, email: true } },
                },
            },
        },
        orderBy: { date: 'asc' },
    });
    const rows = entries.map((e) => ({
        date: iso(e.date),
        weekStartDate: iso(e.timesheet.weekStartDate),
        employee: `${e.timesheet.employee.firstName ?? ''} ${e.timesheet.employee.lastName ?? ''}`.trim(),
        employeeEmail: e.timesheet.employee.email ?? '',
        projectCode: e.project.code,
        projectName: e.project.name,
        hours: dec(e.hours),
        billable: e.billable,
        timesheetStatus: e.timesheet.status,
        note: e.note ?? '',
    }));
    const columns = [
        { key: 'date', header: 'Date' },
        { key: 'weekStartDate', header: 'Week Start' },
        { key: 'employee', header: 'Employee' },
        { key: 'employeeEmail', header: 'Employee Email' },
        { key: 'projectCode', header: 'Project Code' },
        { key: 'projectName', header: 'Project Name' },
        { key: 'hours', header: 'Hours' },
        { key: 'billable', header: 'Billable' },
        { key: 'timesheetStatus', header: 'Timesheet Status' },
        { key: 'note', header: 'Note' },
    ];
    return { columns, rows };
}
async function buildLeaveRequests(userId) {
    const requests = await prisma_1.prisma.leaveRequest.findMany({
        where: { userId },
        select: {
            startDate: true, endDate: true, status: true, totalDays: true, reason: true,
            leaveType: { select: { name: true } },
            employee: { select: { firstName: true, lastName: true, email: true } },
        },
        orderBy: { startDate: 'asc' },
    });
    const rows = requests.map((r) => ({
        employee: `${r.employee.firstName ?? ''} ${r.employee.lastName ?? ''}`.trim(),
        employeeEmail: r.employee.email ?? '',
        leaveType: r.leaveType.name,
        startDate: iso(r.startDate),
        endDate: iso(r.endDate),
        totalDays: dec(r.totalDays),
        status: r.status,
        reason: r.reason ?? '',
    }));
    const columns = [
        { key: 'employee', header: 'Employee' },
        { key: 'employeeEmail', header: 'Employee Email' },
        { key: 'leaveType', header: 'Leave Type' },
        { key: 'startDate', header: 'Start Date' },
        { key: 'endDate', header: 'End Date' },
        { key: 'totalDays', header: 'Total Days' },
        { key: 'status', header: 'Status' },
        { key: 'reason', header: 'Reason' },
    ];
    return { columns, rows };
}
async function buildTrialBalance(userId, asOf) {
    const balances = await loadAccountBalances(userId, { to: asOf });
    const tb = (0, statements_1.trialBalanceFrom)(balances);
    const rows = tb.accounts.map((a) => ({
        code: a.code,
        name: a.name,
        accountType: a.accountType,
        debit: a.totalDebit,
        credit: a.totalCredit,
        net: a.net,
    }));
    rows.push({ code: '', name: 'TOTAL', accountType: '', debit: tb.totals.debit, credit: tb.totals.credit, net: tb.totals.debit - tb.totals.credit });
    const columns = [
        { key: 'code', header: 'Code' },
        { key: 'name', header: 'Account' },
        { key: 'accountType', header: 'Type' },
        { key: 'debit', header: 'Debit' },
        { key: 'credit', header: 'Credit' },
        { key: 'net', header: 'Net' },
    ];
    return { columns, rows };
}
async function buildBalanceSheet(userId, asOf) {
    const balances = await loadAccountBalances(userId, { to: asOf });
    const bs = (0, statements_1.balanceSheetFrom)(balances);
    const rows = [
        { section: 'Assets', line: 'Cash & Bank', amount: bs.assets.current.cashAndBank },
        { section: 'Assets', line: 'Receivables', amount: bs.assets.current.receivables },
        { section: 'Assets', line: 'Inventory', amount: bs.assets.current.inventory },
        { section: 'Assets', line: 'Total Assets', amount: bs.assets.total },
        { section: 'Liabilities', line: 'Payables', amount: bs.liabilities.current.payables },
        { section: 'Liabilities', line: 'Tax Liability', amount: bs.liabilities.current.taxLiability },
        { section: 'Liabilities', line: 'Other', amount: bs.liabilities.current.other },
        { section: 'Liabilities', line: 'Total Liabilities', amount: bs.liabilities.total },
        { section: 'Equity', line: 'Owner Equity', amount: bs.equity.ownerEquity },
        { section: 'Equity', line: 'Retained Earnings', amount: bs.equity.retainedEarnings },
        { section: 'Equity', line: 'Total Equity', amount: bs.equity.total },
        { section: 'Total', line: 'Total Liabilities + Equity', amount: bs.totalLiabilitiesAndEquity },
    ];
    const columns = [
        { key: 'section', header: 'Section' },
        { key: 'line', header: 'Line' },
        { key: 'amount', header: 'Amount' },
    ];
    return { columns, rows };
}
async function buildProfitAndLoss(userId, from, to) {
    const balances = await loadAccountBalances(userId, { from, to });
    const pl = (0, statements_1.profitLossFrom)(balances);
    const rows = [];
    rows.push({ section: 'Revenue', line: 'Total Revenue', amount: pl.revenue.total });
    for (const c of pl.revenue.byCategory)
        rows.push({ section: 'Revenue', line: c.name, amount: c.total });
    rows.push({ section: 'COGS', line: 'Cost of Goods Sold', amount: pl.costOfGoodsSold.total });
    rows.push({ section: 'Summary', line: 'Gross Profit', amount: pl.grossProfit });
    rows.push({ section: 'Operating Expenses', line: 'Total Operating Expenses', amount: pl.operatingExpenses.total });
    for (const c of pl.operatingExpenses.byCategory)
        rows.push({ section: 'Operating Expenses', line: c.name, amount: c.total });
    rows.push({ section: 'Summary', line: 'Operating Income', amount: pl.operatingIncome });
    rows.push({ section: 'Summary', line: 'Net Income', amount: pl.netIncome });
    const columns = [
        { key: 'section', header: 'Section' },
        { key: 'line', header: 'Line' },
        { key: 'amount', header: 'Amount' },
    ];
    return { columns, rows };
}
function agingRowsToCsv(result) {
    const rows = result.rows.map((r) => ({
        reference: r.label,
        amount: Number(r.amount),
        dueDate: r.dueDate.toISOString().slice(0, 10),
        daysOverdue: r.daysOverdue,
        bucket: r.bucket,
    }));
    const columns = [
        { key: 'reference', header: 'Reference' },
        { key: 'amount', header: 'Amount' },
        { key: 'dueDate', header: 'Due Date' },
        { key: 'daysOverdue', header: 'Days Overdue' },
        { key: 'bucket', header: 'Bucket' },
    ];
    return { columns, rows };
}
async function buildArAging(userId, asOf) {
    if (await ledgerLive(userId)) {
        const sub = await (0, agingSubLedger_1.loadArSubLedger)(prisma_1.prisma, userId, asOf);
        if (sub.available) {
            return (0, aging_1.buildSubLedgerAging)(sub.lines, asOf, {
                nature: 'debit',
                docs: sub.docs,
                unappliedLabel: 'Unapplied credits / opening balance',
            });
        }
    }
    const invoices = await prisma_1.prisma.invoice.findMany({
        where: {
            userId, isDeleted: false, invoiceType: 'INVOICE',
            status: { notIn: ['DRAFT', 'CANCELLED'] },
            invoiceDate: { lte: asOf },
        },
        select: {
            id: true, invoiceNumber: true, invoiceDate: true, dueDate: true, TotalAmount: true,
            customer: { select: { name: true } },
            contact: { select: { id: true, firstName: true, lastName: true, organisation: true } },
            payments: { where: { isVoided: false, received_on: { lte: asOf } }, select: { amount: true } },
        },
    });
    const invoiceIds = invoices.map((i) => i.id);
    const creditNoteByInvoice = invoiceIds.length > 0
        ? (0, aging_1.creditNoteTotalsByInvoice)(await prisma_1.prisma.creditNote.findMany({
            where: { userId, isDeleted: false, invoiceId: { in: invoiceIds }, creditNoteDate: { lte: asOf } },
            select: { invoiceId: true, totalAmount: true },
        }))
        : new Map();
    const items = [];
    for (const inv of invoices) {
        const paid = inv.payments.reduce((a, p) => a.add(new client_1.Prisma.Decimal(p.amount.toString())), new client_1.Prisma.Decimal(0));
        const cn = creditNoteByInvoice.get(inv.id) ?? new client_1.Prisma.Decimal(0);
        const outstanding = (0, aging_1.netInvoiceOutstanding)(inv.TotalAmount, paid, cn);
        if (outstanding.lte(0))
            continue;
        const partyName = (inv.contact ? (0, contactIdentity_1.resolveDisplayName)(inv.contact) : '') || inv.customer?.name || '';
        items.push({
            id: inv.id,
            label: `${inv.invoiceNumber ?? inv.id} / ${partyName}`.trim(),
            amount: outstanding.toString(),
            dueDate: inv.dueDate ?? inv.invoiceDate,
        });
    }
    return (0, aging_1.bucketAging)(items, asOf);
}
async function buildApAging(userId, asOf) {
    if (await ledgerLive(userId)) {
        const sub = await (0, agingSubLedger_1.loadApSubLedger)(prisma_1.prisma, userId, asOf);
        if (sub.available) {
            return (0, aging_1.buildSubLedgerAging)(sub.lines, asOf, {
                nature: 'credit',
                docs: sub.docs,
                unappliedLabel: 'Unapplied debits / opening balance',
            });
        }
    }
    const purchases = await prisma_1.prisma.purchase.findMany({
        where: {
            userId, isDeleted: false,
            status: { not: 'cancelled' },
            purchaseDate: { lte: asOf },
        },
        select: {
            id: true, purchaseId: true, dueDate: true, balanceAmount: true,
            supplier: { select: { supplier_name: true } },
            contact: { select: { id: true, firstName: true, lastName: true, organisation: true } },
            supplierPayments: { where: { isVoided: false, paymentDate: { gt: asOf } }, select: { amount: true } },
        },
    });
    const items = [];
    for (const p of purchases) {
        const laterPaid = p.supplierPayments.reduce((a, sp) => a.add(new client_1.Prisma.Decimal(sp.amount.toString())), new client_1.Prisma.Decimal(0));
        const outstanding = new client_1.Prisma.Decimal(p.balanceAmount.toString()).add(laterPaid);
        if (outstanding.lte(0))
            continue;
        const partyName = (p.contact ? (0, contactIdentity_1.resolveDisplayName)(p.contact) : '') || p.supplier?.supplier_name || '';
        items.push({
            id: p.id,
            label: `${p.purchaseId ?? p.id} / ${partyName}`.trim(),
            amount: outstanding.toString(),
            dueDate: p.dueDate,
        });
    }
    return (0, aging_1.bucketAging)(items, asOf);
}
async function exportJournalEntries(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { columns, rows } = await buildJournalEntries(userId);
        sendCsv(res, 'journal-entries.csv', (0, csv_1.toCsv)(rows, columns));
    }
    catch (err) {
        handleError(res, err, 'journal entries');
    }
}
async function exportChartOfAccounts(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { columns, rows } = await buildChartOfAccounts(userId);
        sendCsv(res, 'chart-of-accounts.csv', (0, csv_1.toCsv)(rows, columns));
    }
    catch (err) {
        handleError(res, err, 'chart of accounts');
    }
}
async function exportInvoices(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { columns, rows } = await buildInvoices(userId);
        sendCsv(res, 'invoices.csv', (0, csv_1.toCsv)(rows, columns));
    }
    catch (err) {
        handleError(res, err, 'invoices');
    }
}
async function exportInvoiceItems(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { columns, rows } = await buildInvoiceItems(userId);
        sendCsv(res, 'invoice-items.csv', (0, csv_1.toCsv)(rows, columns));
    }
    catch (err) {
        handleError(res, err, 'invoice items');
    }
}
async function exportProducts(req, res) {
    try {
        (0, tenantScope_1.requireUserId)(req);
        const { columns, rows } = await buildProducts();
        sendCsv(res, 'products.csv', (0, csv_1.toCsv)(rows, columns));
    }
    catch (err) {
        handleError(res, err, 'products');
    }
}
async function exportBankTransactions(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { columns, rows } = await buildBankTransactions(userId);
        sendCsv(res, 'bank-transactions.csv', (0, csv_1.toCsv)(rows, columns));
    }
    catch (err) {
        handleError(res, err, 'bank transactions');
    }
}
async function exportCustomers(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { columns, rows } = await buildCustomers(userId);
        sendCsv(res, 'customers.csv', (0, csv_1.toCsv)(rows, columns));
    }
    catch (err) {
        handleError(res, err, 'customers');
    }
}
async function exportTrialBalance(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const asOf = (0, asOf_1.parseAsOf)(req.query.asOf);
        const { columns, rows } = await buildTrialBalance(userId, asOf);
        sendCsv(res, 'trial-balance.csv', (0, csv_1.toCsv)(rows, columns));
    }
    catch (err) {
        handleError(res, err, 'trial balance');
    }
}
async function exportBalanceSheet(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const asOf = (0, asOf_1.parseAsOf)(req.query.asOf);
        const { columns, rows } = await buildBalanceSheet(userId, asOf);
        sendCsv(res, 'balance-sheet.csv', (0, csv_1.toCsv)(rows, columns));
    }
    catch (err) {
        handleError(res, err, 'balance sheet');
    }
}
async function exportProfitAndLoss(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { fromDate, toDate } = dateRange(req);
        const { columns, rows } = await buildProfitAndLoss(userId, fromDate, toDate);
        sendCsv(res, 'profit-and-loss.csv', (0, csv_1.toCsv)(rows, columns));
    }
    catch (err) {
        handleError(res, err, 'profit and loss');
    }
}
async function exportArAging(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const asOf = (0, asOf_1.parseAsOf)(req.query.asOf);
        const result = await buildArAging(userId, asOf);
        const { columns, rows } = agingRowsToCsv(result);
        sendCsv(res, 'ar-aging.csv', (0, csv_1.toCsv)(rows, columns));
    }
    catch (err) {
        handleError(res, err, 'AR aging');
    }
}
async function exportApAging(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const asOf = (0, asOf_1.parseAsOf)(req.query.asOf);
        const result = await buildApAging(userId, asOf);
        const { columns, rows } = agingRowsToCsv(result);
        sendCsv(res, 'ap-aging.csv', (0, csv_1.toCsv)(rows, columns));
    }
    catch (err) {
        handleError(res, err, 'AP aging');
    }
}
async function exportBackupZip(req, res) {
    let userId;
    try {
        userId = (0, tenantScope_1.requireUserId)(req);
    }
    catch (err) {
        handleError(res, err, 'backup');
        return;
    }
    const tables = [
        { name: 'chart-of-accounts', build: () => buildChartOfAccounts(userId) },
        { name: 'journal-entries', build: () => buildJournalEntries(userId) },
        { name: 'invoices', build: () => buildInvoices(userId) },
        { name: 'invoice-items', build: () => buildInvoiceItems(userId) },
        { name: 'invoice-payments', build: () => buildInvoicePayments(userId) },
        { name: 'credit-notes', build: () => buildCreditNotes(userId) },
        { name: 'debit-notes', build: () => buildDebitNotes(userId) },
        { name: 'purchases', build: () => buildPurchases(userId) },
        { name: 'expenses', build: () => buildExpenses(userId) },
        { name: 'products', build: () => buildProducts() },
        { name: 'customers', build: () => buildCustomers(userId) },
        { name: 'contacts', build: () => buildContacts(userId) },
        { name: 'bank-transactions', build: () => buildBankTransactions(userId) },
        { name: 'projects', build: () => buildProjects(userId) },
        { name: 'timesheets', build: () => buildTimeEntries(userId) },
        { name: 'leave-requests', build: () => buildLeaveRequests(userId) },
    ];
    const stamp = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="kanakku-backup-${stamp}.zip"`);
    const archive = (0, archiver_1.default)('zip', { zlib: { level: 9 } });
    archive.on('error', (err) => {
        console.error('export backup archive error:', err);
        if (!res.headersSent)
            res.status(500).json({ success: false, message: 'Failed to build backup' });
        else
            res.destroy(err);
    });
    archive.pipe(res);
    const manifest = { exportedAt: new Date().toISOString(), tenantId: userId, appVersion: APP_VERSION, tables: {} };
    try {
        for (const t of tables) {
            const { columns, rows } = await t.build();
            manifest.tables[t.name] = rows.length;
            archive.append((0, csv_1.toCsv)(rows, columns), { name: `${t.name}.csv` });
        }
        archive.append(JSON.stringify(manifest, null, 2), { name: 'manifest.json' });
        await archive.finalize();
    }
    catch (err) {
        console.error('export backup build error:', err);
        archive.abort();
        if (!res.headersSent)
            res.status(500).json({ success: false, message: 'Failed to build backup' });
    }
}
const handlers = {
    exportJournalEntries,
    exportChartOfAccounts,
    exportInvoices,
    exportInvoiceItems,
    exportProducts,
    exportBankTransactions,
    exportCustomers,
    exportTrialBalance,
    exportBalanceSheet,
    exportProfitAndLoss,
    exportArAging,
    exportApAging,
    exportBackupZip,
};
module.exports = handlers;
module.exports.default = handlers;
//# sourceMappingURL=exportController.js.map