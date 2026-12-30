"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.validateContactBody = validateContactBody;
exports.listContacts = listContacts;
exports.getContact = getContact;
exports.createContact = createContact;
exports.createMinimalContact = createMinimalContact;
exports.updateContact = updateContact;
exports.deleteContact = deleteContact;
exports.getContactSummary = getContactSummary;
exports.getContactStatement = getContactStatement;
exports.getContactHistory = getContactHistory;
exports.getContactVCard = getContactVCard;
exports.contactImportPreview = contactImportPreview;
exports.contactImportConfirm = contactImportConfirm;
exports.getContactsExport = getContactsExport;
const sync_1 = require("csv-parse/sync");
const prisma_1 = require("../lib/prisma");
const tenantScope_1 = require("../lib/tenantScope");
const contactIdentity_1 = require("../lib/contacts/contactIdentity");
const euVat_1 = require("../lib/euVat");
const vies_1 = require("../lib/vies");
const contactRole_1 = require("../lib/contacts/contactRole");
const contactSummary_1 = require("../lib/contacts/contactSummary");
const cdb = () => prisma_1.prisma;
function validateContactBody(b) {
    const id = (0, contactIdentity_1.validateContactIdentity)(b);
    if (!id.ok)
        return { ok: false, errors: { identity: id.error } };
    if (b.defaultPaymentTermDays != null && Number(b.defaultPaymentTermDays) < 0) {
        return { ok: false, errors: { defaultPaymentTermDays: 'Payment term must be zero or more days.' } };
    }
    if (typeof b.vatNumber === 'string' && b.vatNumber.trim() !== '' && !(0, euVat_1.parseVatNumber)(b.vatNumber).valid) {
        return { ok: false, errors: { vatNumber: 'Invalid VAT number format.' } };
    }
    return { ok: true };
}
const VALID_VIEWS = ['all-active', 'clients', 'suppliers', 'clients-open-invoices', 'suppliers-open-bills', 'hidden', 'all'];
async function listContacts(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const view = req.query.view || 'all-active';
        const safeView = VALID_VIEWS.includes(view) ? view : 'all-active';
        const page = Math.max(1, Number(req.query.page) || 1);
        const pageSize = Math.min(100, Number(req.query.pageSize) || 20);
        const q = req.query.q?.trim();
        const where = (0, contactRole_1.contactViewWhere)(userId, safeView);
        if (q) {
            const searchOr = [
                { organisation: { contains: q } },
                { firstName: { contains: q } },
                { lastName: { contains: q } },
                { email: { contains: q } },
            ];
            if (where['OR']) {
                where['AND'] = [{ OR: where['OR'] }, { OR: searchOr }];
                delete where['OR'];
            }
            else {
                where['OR'] = searchOr;
            }
        }
        const [rows, total] = await Promise.all([
            cdb().contact.findMany({ where, orderBy: { organisation: 'asc' }, skip: (page - 1) * pageSize, take: pageSize }),
            cdb().contact.count({ where }),
        ]);
        const data = rows.map((c) => ({ ...c, displayName: (0, contactIdentity_1.resolveDisplayName)(c) }));
        res.json({ success: true, data, pagination: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) } });
    }
    catch (err) {
        const status = err.status ?? 500;
        res.status(status).json({ success: false, message: err.message });
    }
}
async function getContact(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const c = (await cdb().contact.findFirst({ where: { id: req.params.id, userId, isDeleted: false } }));
        if (!c) {
            res.status(404).json({ success: false, message: 'Contact not found.' });
            return;
        }
        res.json({ success: true, data: { ...c, displayName: (0, contactIdentity_1.resolveDisplayName)(c) } });
    }
    catch (err) {
        const status = err.status ?? 500;
        res.status(status).json({ success: false, message: err.message });
    }
}
function dataFromBody(userId, b) {
    return {
        userId,
        firstName: b.firstName ?? null, lastName: b.lastName ?? null, organisation: b.organisation ?? null,
        showNameOnInvoice: b.showNameOnInvoice ?? false,
        email: b.email ?? null, billingEmail: b.billingEmail ?? null, telephone: b.telephone ?? null, mobile: b.mobile ?? null,
        addressLine1: b.addressLine1 ?? null, addressLine2: b.addressLine2 ?? null, addressLine3: b.addressLine3 ?? null,
        town: b.town ?? null, region: b.region ?? null, postcode: b.postcode ?? null, countryId: b.countryId ?? null,
        defaultPaymentTermDays: b.defaultPaymentTermDays ?? null, useContactEmailSettings: b.useContactEmailSettings ?? false,
        invoiceSequencePrefix: b.invoiceSequencePrefix ?? null,
        defaultTaxTreatment: (['STANDARD', 'ZERO_RATED', 'EXEMPT', 'REVERSE_CHARGE', 'OUT_OF_SCOPE'].includes(b.defaultTaxTreatment) ? b.defaultTaxTreatment : 'STANDARD'), vatRegNumber: b.vatRegNumber ?? null, vatNumber: b.vatNumber ?? null, country: b.country ?? null, gstin: b.gstin ?? null, invoiceLanguage: b.invoiceLanguage ?? null,
        currencyCode: b.currencyCode ?? null, bankDetails: b.bankDetails ?? null, notes: b.notes ?? null, image: b.image ?? null,
        status: b.status === 'HIDDEN' ? 'HIDDEN' : 'ACTIVE',
    };
}
async function applyViesValidation(userId, vatNumber, data) {
    const vat = (vatNumber ?? '').trim();
    if (vat === '')
        return data;
    const parsed = (0, euVat_1.parseVatNumber)(vat);
    if (!(0, euVat_1.isEuMember)(parsed.country))
        return data;
    const settings = await prisma_1.prisma.companySettings.findFirst({
        where: { userId },
        select: { viesValidationEnabled: true },
    });
    if (!settings?.viesValidationEnabled)
        return data;
    const result = await (0, vies_1.validateVatOnline)(vat);
    if (result.checked) {
        data.viesValid = result.valid;
        data.viesCheckedAt = new Date();
    }
    return data;
}
async function createContact(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const b = req.body;
        const v = validateContactBody(b);
        if (!v.ok) {
            res.status(400).json({ success: false, message: 'Validation failed.', errors: v.errors });
            return;
        }
        const data = await applyViesValidation(userId, b.vatNumber, dataFromBody(userId, b));
        const c = await cdb().contact.create({ data });
        res.status(201).json({ success: true, data: c });
    }
    catch (err) {
        const status = err.status ?? 500;
        res.status(status).json({ success: false, message: err.message });
    }
}
async function createMinimalContact(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const b = req.body;
        const v = validateContactBody(b);
        if (!v.ok) {
            res.status(400).json({ success: false, message: 'Validation failed.', errors: v.errors });
            return;
        }
        const data = await applyViesValidation(userId, b.vatNumber, dataFromBody(userId, b));
        const c = await cdb().contact.create({ data });
        res.status(201).json({ success: true, data: c });
    }
    catch (err) {
        const status = err.status ?? 500;
        res.status(status).json({ success: false, message: err.message });
    }
}
async function updateContact(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const existing = (await cdb().contact.findFirst({ where: { id: req.params.id, userId, isDeleted: false } }));
        if (!existing) {
            res.status(404).json({ success: false, message: 'Contact not found.' });
            return;
        }
        const b = req.body;
        const v = validateContactBody(b);
        if (!v.ok) {
            res.status(400).json({ success: false, message: 'Validation failed.', errors: v.errors });
            return;
        }
        const data = await applyViesValidation(userId, b.vatNumber, dataFromBody(userId, b));
        const c = await cdb().contact.update({ where: { id: req.params.id }, data });
        res.json({ success: true, data: c });
    }
    catch (err) {
        const status = err.status ?? 500;
        res.status(status).json({ success: false, message: err.message });
    }
}
async function deleteContact(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const existing = (await cdb().contact.findFirst({ where: { id: req.params.id, userId, isDeleted: false } }));
        if (!existing) {
            res.status(404).json({ success: false, message: 'Contact not found.' });
            return;
        }
        await cdb().contact.update({ where: { id: req.params.id }, data: { isDeleted: true } });
        res.json({ success: true, message: 'Contact deleted successfully.' });
    }
    catch (err) {
        const status = err.status ?? 500;
        res.status(status).json({ success: false, message: err.message });
    }
}
async function getContactSummary(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const id = req.params.id;
        const c = (await cdb().contact.findFirst({ where: { id, userId, isDeleted: false } }));
        if (!c) {
            res.status(404).json({ success: false, message: 'Contact not found.' });
            return;
        }
        const invPays = (await prisma_1.prisma.invoicePayment.findMany({
            where: { invoice: { contactId: id }, isVoided: false },
            select: { amount: true, received_on: true },
        }));
        const supPays = (await prisma_1.prisma.supplierPayment.findMany({
            where: { contactId: id, isVoided: false },
            select: { amount: true, paymentDate: true },
        }));
        const rows = [
            ...invPays.map((p) => ({ date: p.received_on ?? new Date(), received: Number(p.amount), paid: 0 })),
            ...supPays.map((p) => ({ date: p.paymentDate ?? new Date(), received: 0, paid: Number(p.amount) })),
        ];
        const summary = (0, contactSummary_1.buildContactSummary)(rows, new Date());
        const invoices = (await prisma_1.prisma.invoice.findMany({
            where: { contactId: id, isDeleted: false, status: { notIn: ['DRAFT', 'CANCELLED'] } },
            select: { TotalAmount: true },
        }));
        const purchases = (await prisma_1.prisma.purchase.findMany({
            where: { contactId: id, isDeleted: false, status: { not: 'cancelled' } },
            select: { balanceAmount: true },
        }));
        const debitNotes = (await prisma_1.prisma.debitNote.findMany({
            where: { contactId: id, isDeleted: false },
            select: { totalAmount: true },
        }));
        const invoiced = invoices.reduce((s, i) => s + Number(i.TotalAmount ?? 0), 0);
        const outstandingPayable = purchases.reduce((s, p) => s + Number(p.balanceAmount ?? 0), 0);
        const debitNoteTotal = debitNotes.reduce((s, d) => s + Number(d.totalAmount ?? 0), 0);
        summary.theyOwe = Math.max(invoiced - summary.totalReceived, 0);
        summary.youOwe = Math.max(outstandingPayable - debitNoteTotal, 0);
        res.json({ success: true, data: { contact: { ...c, displayName: (0, contactIdentity_1.resolveDisplayName)(c) }, ...summary } });
    }
    catch (err) {
        const status = err.status ?? 500;
        res.status(status).json({ success: false, message: err.message });
    }
}
async function getContactStatement(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const id = req.params.id;
        const from = req.query.from;
        const to = req.query.to;
        const c = (await cdb().contact.findFirst({ where: { id, userId, isDeleted: false } }));
        if (!c) {
            res.status(404).json({ success: false, message: 'Contact not found.' });
            return;
        }
        const toDate = to ? new Date(to) : new Date();
        const fromDate = from ? new Date(from) : new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
        toDate.setHours(23, 59, 59, 999);
        fromDate.setHours(0, 0, 0, 0);
        const contactCurrency = c.currencyCode ?? null;
        const defaultCurrencyRow = await prisma_1.prisma.currency.findFirst({ where: { isDefault: true, isDeleted: false }, select: { code: true } });
        const companyDefault = defaultCurrencyRow?.code ?? null;
        const effCur = (code) => code ?? contactCurrency ?? companyDefault ?? 'UNKNOWN';
        const allInvoices = await prisma_1.prisma.invoice.findMany({
            where: { contactId: id, userId, isDeleted: false, invoiceType: 'INVOICE', invoiceDate: { lte: toDate } },
            select: { id: true, invoiceNumber: true, invoiceDate: true, TotalAmount: true, status: true, currencyCode: true },
            orderBy: { invoiceDate: 'asc' },
        });
        const allPayments = (await prisma_1.prisma.invoicePayment.findMany({
            where: { invoice: { contactId: id, userId, isDeleted: false }, received_on: { lte: toDate }, isVoided: false },
            select: {
                id: true, invoiceId: true, amount: true, received_on: true, notes: true,
                invoice: { select: { invoiceNumber: true, currencyCode: true } },
            },
            orderBy: { received_on: 'asc' },
        }));
        const allPurchases = await prisma_1.prisma.purchase.findMany({
            where: { contactId: id, userId, isDeleted: false, status: { notIn: ['new', 'cancelled'] }, purchaseDate: { lte: toDate } },
            select: { id: true, purchaseId: true, purchaseDate: true, totalAmount: true, status: true, currencyCode: true },
            orderBy: { purchaseDate: 'asc' },
        });
        const allSupplierPayments = (await prisma_1.prisma.supplierPayment.findMany({
            where: { purchase: { contactId: id, userId, isDeleted: false }, isVoided: false, isDeleted: false, paymentDate: { lte: toDate } },
            select: {
                id: true, purchaseId: true, paidAmount: true, paymentDate: true, notes: true, referenceNumber: true,
                purchase: { select: { purchaseId: true, currencyCode: true } },
            },
            orderBy: { paymentDate: 'asc' },
        }));
        const allPurchaseDebitNotes = await prisma_1.prisma.debitNote.findMany({
            where: { contactId: id, userId, isDeleted: false, status: { notIn: ['new', 'cancelled'] }, debitNoteDate: { lte: toDate } },
            select: { id: true, debitNoteId: true, debitNoteDate: true, totalAmount: true, status: true, currencyCode: true },
            orderBy: { debitNoteDate: 'asc' },
        });
        const buckets = new Map();
        const getBucket = (cur) => {
            let b = buckets.get(cur);
            if (!b) {
                b = { currencyCode: cur, openingBalance: 0, lines: [] };
                buckets.set(cur, b);
            }
            return b;
        };
        for (const inv of allInvoices) {
            const b = getBucket(effCur(inv.currencyCode));
            const amt = Number(inv.TotalAmount ?? 0);
            if (inv.invoiceDate < fromDate) {
                b.openingBalance += amt;
            }
            else {
                b.lines.push({ date: inv.invoiceDate, kind: 'INVOICE', reference: inv.invoiceNumber ?? inv.id.slice(0, 8), description: `Invoice (${inv.status})`, debit: amt, credit: 0 });
            }
        }
        for (const p of allPayments) {
            const b = getBucket(effCur(p.invoice?.currencyCode));
            const amt = Number(p.amount ?? 0);
            if (p.received_on < fromDate) {
                b.openingBalance -= amt;
            }
            else {
                b.lines.push({ date: p.received_on, kind: 'PAYMENT', reference: p.invoice?.invoiceNumber ?? p.invoiceId.slice(0, 8), description: p.notes || 'Payment received', debit: 0, credit: amt });
            }
        }
        for (const pur of allPurchases) {
            const b = getBucket(effCur(pur.currencyCode));
            const amt = Number(pur.totalAmount ?? 0);
            if (pur.purchaseDate < fromDate) {
                b.openingBalance -= amt;
            }
            else {
                b.lines.push({ date: pur.purchaseDate, kind: 'BILL', reference: pur.purchaseId ?? pur.id.slice(0, 8), description: `Bill (${pur.status})`, debit: 0, credit: amt });
            }
        }
        for (const sp of allSupplierPayments) {
            const b = getBucket(effCur(sp.purchase?.currencyCode));
            const amt = Number(sp.paidAmount ?? 0);
            if (sp.paymentDate < fromDate) {
                b.openingBalance += amt;
            }
            else {
                b.lines.push({ date: sp.paymentDate, kind: 'SUPPLIER_PAYMENT', reference: sp.purchase?.purchaseId ?? sp.purchaseId.slice(0, 8), description: sp.notes || 'Payment made', debit: amt, credit: 0 });
            }
        }
        for (const dn of allPurchaseDebitNotes) {
            const b = getBucket(effCur(dn.currencyCode));
            const amt = Number(dn.totalAmount ?? 0);
            if (dn.debitNoteDate < fromDate) {
                b.openingBalance += amt;
            }
            else {
                b.lines.push({ date: dn.debitNoteDate, kind: 'DEBIT_NOTE', reference: dn.debitNoteId ?? dn.id.slice(0, 8), description: `Debit note (${dn.status ?? 'issued'})`, debit: amt, credit: 0 });
            }
        }
        const byCurrency = Array.from(buckets.values()).map((b) => {
            b.lines.sort((a, z) => a.date.getTime() - z.date.getTime());
            const totalDebit = b.lines.reduce((s, l) => s + l.debit, 0);
            const totalCredit = b.lines.reduce((s, l) => s + l.credit, 0);
            return { currencyCode: b.currencyCode, openingBalance: b.openingBalance, lines: b.lines, totals: { debit: totalDebit, credit: totalCredit }, closingBalance: b.openingBalance + totalDebit - totalCredit };
        });
        byCurrency.sort((a, z) => {
            if (a.currencyCode === contactCurrency)
                return -1;
            if (z.currencyCode === contactCurrency)
                return 1;
            return a.currencyCode.localeCompare(z.currencyCode);
        });
        if (byCurrency.length === 0 && contactCurrency) {
            byCurrency.push({ currencyCode: contactCurrency, openingBalance: 0, lines: [], totals: { debit: 0, credit: 0 }, closingBalance: 0 });
        }
        res.json({ success: true, data: { contact: { ...c, displayName: (0, contactIdentity_1.resolveDisplayName)(c) }, period: { from: fromDate, to: toDate }, byCurrency } });
    }
    catch (err) {
        const status = err.status ?? 500;
        res.status(status).json({ success: false, message: err.message });
    }
}
async function getContactHistory(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const id = req.params.id;
        const c = (await cdb().contact.findFirst({ where: { id, userId, isDeleted: false } }));
        if (!c) {
            res.status(404).json({ success: false, message: 'Contact not found.' });
            return;
        }
        const [invoices, quotations, purchases, debitNotes] = await Promise.all([
            prisma_1.prisma.invoice.findMany({
                where: { contactId: id, userId, isDeleted: false },
                select: { id: true, invoiceNumber: true, invoiceDate: true, TotalAmount: true, isRecurring: true, referenceNo: true, notes: true, currencyCode: true, status: true },
                orderBy: { invoiceDate: 'desc' },
            }),
            prisma_1.prisma.quotation.findMany({
                where: { contactId: id, userId, isDeleted: false },
                select: { id: true, quotationId: true, quotationDate: true, TotalAmount: true, referenceNo: true, notes: true, currencyCode: true, status: true },
                orderBy: { quotationDate: 'desc' },
            }),
            prisma_1.prisma.purchase.findMany({
                where: { contactId: id, userId, isDeleted: false },
                select: { id: true, purchaseId: true, purchaseDate: true, totalAmount: true, referenceNo: true, notes: true, currencyCode: true, status: true },
                orderBy: { purchaseDate: 'desc' },
            }),
            prisma_1.prisma.debitNote.findMany({
                where: { contactId: id, userId, isDeleted: false },
                select: { id: true, debitNoteId: true, debitNoteDate: true, totalAmount: true, referenceNo: true, notes: true, currencyCode: true, status: true },
                orderBy: { debitNoteDate: 'desc' },
            }),
        ]);
        const items = [
            ...invoices.map((d) => ({
                id: d.id,
                type: d.isRecurring ? 'RECURRING_INVOICE' : 'INVOICE',
                reference: d.invoiceNumber,
                description: d.referenceNo || d.notes || null,
                date: d.invoiceDate,
                amount: Number(d.TotalAmount ?? 0),
                currencyCode: d.currencyCode ?? null,
                status: d.status ?? null,
            })),
            ...quotations.map((d) => ({
                id: d.id,
                type: 'ESTIMATE',
                reference: d.quotationId,
                description: d.referenceNo || d.notes || null,
                date: d.quotationDate,
                amount: Number(d.TotalAmount ?? 0),
                currencyCode: d.currencyCode ?? null,
                status: d.status ?? null,
            })),
            ...purchases.map((d) => ({
                id: d.id,
                type: 'BILL',
                reference: d.purchaseId,
                description: d.referenceNo || d.notes || null,
                date: d.purchaseDate,
                amount: Number(d.totalAmount ?? 0),
                currencyCode: d.currencyCode ?? null,
                status: d.status ?? null,
            })),
            ...debitNotes.map((d) => ({
                id: d.id,
                type: 'DEBIT_NOTE',
                reference: d.debitNoteId,
                description: d.referenceNo || d.notes || null,
                date: d.debitNoteDate,
                amount: Number(d.totalAmount ?? 0),
                currencyCode: d.currencyCode ?? null,
                status: d.status ?? null,
            })),
        ];
        items.sort((a, b) => b.date.getTime() - a.date.getTime());
        res.json({ success: true, data: { contact: { ...c, displayName: (0, contactIdentity_1.resolveDisplayName)(c) }, items } });
    }
    catch (err) {
        const status = err.status ?? 500;
        res.status(status).json({ success: false, message: err.message });
    }
}
async function getContactVCard(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const id = req.params.id;
        const c = (await cdb().contact.findFirst({ where: { id, userId, isDeleted: false } }));
        if (!c) {
            res.status(404).json({ success: false, message: 'Contact not found.' });
            return;
        }
        const displayName = (0, contactIdentity_1.resolveDisplayName)(c);
        const lines = ['BEGIN:VCARD', 'VERSION:3.0'];
        lines.push(`FN:${displayName}`);
        if (c.organisation)
            lines.push(`ORG:${String(c.organisation)}`);
        if (c.email)
            lines.push(`EMAIL;TYPE=INTERNET:${String(c.email)}`);
        if (c.billingEmail)
            lines.push(`EMAIL;TYPE=INTERNET,BILLING:${String(c.billingEmail)}`);
        if (c.telephone)
            lines.push(`TEL;TYPE=WORK,VOICE:${String(c.telephone)}`);
        if (c.mobile)
            lines.push(`TEL;TYPE=CELL:${String(c.mobile)}`);
        const adrParts = [
            '',
            '',
            [c.addressLine1, c.addressLine2, c.addressLine3].filter(Boolean).join(', '),
            c.town ?? '',
            c.region ?? '',
            c.postcode ?? '',
            c.countryId ?? '',
        ].map((v) => String(v ?? ''));
        lines.push(`ADR;TYPE=WORK:${adrParts.join(';')}`);
        lines.push('END:VCARD');
        const vcard = lines.join('\r\n') + '\r\n';
        const slug = displayName.replace(/[^a-z0-9]/gi, '_').toLowerCase() || 'contact';
        res.setHeader('Content-Type', 'text/vcard; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="${slug}.vcf"`);
        res.send(vcard);
    }
    catch (err) {
        const status = err.status ?? 500;
        res.status(status).json({ success: false, message: err.message });
    }
}
async function contactImportPreview(req, res) {
    try {
        (0, tenantScope_1.requireUserId)(req);
        const file = req.file;
        if (!file) {
            res.status(400).json({ success: false, message: 'CSV file required' });
            return;
        }
        const csvText = file.buffer.toString('utf-8');
        let records;
        try {
            records = (0, sync_1.parse)(csvText, {
                columns: true,
                skip_empty_lines: true,
                trim: true,
            });
        }
        catch (e) {
            res.status(400).json({
                success: false,
                message: `CSV parse error: ${e instanceof Error ? e.message : String(e)}`,
            });
            return;
        }
        const previewRows = records.map((row, idx) => {
            const organisation = row.organisation || row.Organisation || row.company || row.Company || '';
            const firstName = row.firstName || row.first_name || row.FirstName || '';
            const lastName = row.lastName || row.last_name || row.LastName || '';
            const email = row.email || row.Email || '';
            const telephone = row.telephone || row.Telephone || row.phone || row.Phone || '';
            const town = row.town || row.Town || row.city || row.City || '';
            const region = row.region || row.Region || row.state || row.State || '';
            const postcode = row.postcode || row.Postcode || row.zip || row.Zip || '';
            const currencyCode = row.currencyCode || row.currency_code || row.Currency || '';
            const errors = [];
            const idResult = (0, contactIdentity_1.validateContactIdentity)({ organisation, firstName, lastName });
            if (!idResult.ok)
                errors.push(idResult.error);
            return {
                rowIndex: idx,
                organisation,
                firstName,
                lastName,
                email,
                telephone,
                town,
                region,
                postcode,
                currencyCode,
                ...(errors.length ? { error: errors.join('; ') } : {}),
            };
        });
        res.json({
            success: true,
            data: {
                previewRows,
                validCount: previewRows.filter((r) => !r.error).length,
                invalidCount: previewRows.filter((r) => r.error).length,
            },
        });
    }
    catch (err) {
        const status = err.status ?? 500;
        res.status(status).json({ success: false, message: err.message });
    }
}
async function contactImportConfirm(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const body = req.body;
        if (!Array.isArray(body.rows) || body.rows.length === 0) {
            res.status(400).json({ success: false, message: 'Non-empty rows[] required' });
            return;
        }
        const results = [];
        for (let i = 0; i < body.rows.length; i++) {
            const row = body.rows[i];
            const idResult = (0, contactIdentity_1.validateContactIdentity)({
                organisation: row.organisation,
                firstName: row.firstName,
                lastName: row.lastName,
            });
            if (!idResult.ok) {
                results.push({ rowIndex: i, status: 'SKIPPED', error: idResult.error });
                continue;
            }
            try {
                const c = (await cdb().contact.create({
                    data: {
                        userId,
                        organisation: row.organisation ?? null,
                        firstName: row.firstName ?? null,
                        lastName: row.lastName ?? null,
                        email: row.email ?? null,
                        telephone: row.telephone ?? null,
                        town: row.town ?? null,
                        region: row.region ?? null,
                        postcode: row.postcode ?? null,
                        currencyCode: row.currencyCode ?? null,
                        status: 'ACTIVE',
                    },
                }));
                results.push({ rowIndex: i, status: 'CREATED', id: c.id });
            }
            catch (e) {
                results.push({
                    rowIndex: i,
                    status: 'SKIPPED',
                    error: e instanceof Error ? e.message : String(e),
                });
            }
        }
        res.status(201).json({
            success: true,
            message: `Processed ${body.rows.length} rows`,
            data: {
                results,
                createdCount: results.filter((r) => r.status === 'CREATED').length,
                skippedCount: results.filter((r) => r.status === 'SKIPPED').length,
            },
        });
    }
    catch (err) {
        const status = err.status ?? 500;
        res.status(status).json({ success: false, message: err.message });
    }
}
async function getContactsExport(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const rows = (await cdb().contact.findMany({
            where: { userId, isDeleted: false },
            orderBy: { organisation: 'asc' },
            select: {
                id: true,
                organisation: true,
                firstName: true,
                lastName: true,
                email: true,
                billingEmail: true,
                telephone: true,
                mobile: true,
                addressLine1: true,
                addressLine2: true,
                addressLine3: true,
                town: true,
                region: true,
                postcode: true,
                currencyCode: true,
                status: true,
                createdAt: true,
            },
        }));
        const headers = [
            'id', 'organisation', 'firstName', 'lastName', 'email', 'billingEmail',
            'telephone', 'mobile', 'addressLine1', 'addressLine2', 'addressLine3',
            'town', 'region', 'postcode', 'currencyCode', 'status', 'createdAt',
        ];
        const escapeCsv = (v) => {
            const s = v == null ? '' : String(v);
            if (s.includes(',') || s.includes('"') || s.includes('\n')) {
                return `"${s.replace(/"/g, '""')}"`;
            }
            return s;
        };
        const lines = [headers.join(',')];
        for (const row of rows) {
            lines.push(headers.map((h) => escapeCsv(row[h])).join(','));
        }
        const csv = lines.join('\n');
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', 'attachment; filename="contacts.csv"');
        res.send(csv);
    }
    catch (err) {
        const status = err.status ?? 500;
        res.status(status).json({ success: false, message: err.message });
    }
}
//# sourceMappingURL=contactController.js.map