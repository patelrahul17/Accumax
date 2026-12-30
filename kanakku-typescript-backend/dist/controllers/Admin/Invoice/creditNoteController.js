"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createCreditNote = createCreditNote;
exports.getAllCreditNotes = getAllCreditNotes;
exports.getCreditNoteById = getCreditNoteById;
exports.updateCreditNote = updateCreditNote;
exports.deleteCreditNote = deleteCreditNote;
const client_1 = require("@prisma/client");
const express_validator_1 = require("express-validator");
const contactIdentity_1 = require("../../../lib/contacts/contactIdentity");
const prisma_1 = require("../../../lib/prisma");
const tenantScope_1 = require("../../../lib/tenantScope");
const documentNumbering_1 = require("../../../lib/documentNumbering");
const applyTreatment_1 = require("../../../lib/tax/applyTreatment");
const taxTreatment_1 = require("../../../lib/tax/taxTreatment");
async function resolveDefaultCurrencyCode() {
    const defaultCurrency = await prisma_1.prisma.currency.findFirst({
        where: { isDefault: true, isDeleted: false },
        select: { code: true },
    });
    return defaultCurrency?.code ?? null;
}
const httpErrors_1 = require("../../../lib/httpErrors");
const ledgerPosting_1 = require("../../../lib/ledger/ledgerPosting");
const money_1 = require("../../../lib/ledger/money");
const invoiceOutstanding_1 = require("../../../lib/invoiceOutstanding");
const stockAdjust_1 = require("../../../lib/inventory/stockAdjust");
const documentTotals_1 = require("../../../lib/documentTotals");
const mailerModule = require('../../../utils/mailer');
const VALID_STATUSES = new Set(['PENDING', 'PAID', 'CANCELLED']);
function handleUnauthorized(res, err) {
    if (err instanceof tenantScope_1.UnauthorizedError) {
        res.status(err.status).json({ success: false, message: err.message });
        return true;
    }
    return false;
}
function safeDate(value) {
    if (!value)
        return null;
    const d = new Date(String(value));
    return Number.isNaN(d.getTime()) ? null : d;
}
function toDecimal(value, fallback = 0) {
    return new client_1.Prisma.Decimal(typeof value === 'number' || typeof value === 'string' ? value : fallback);
}
function asNumber(value, fallback = 0) {
    if (value === null || value === undefined)
        return fallback;
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
}
function buildBaseUrl(req) {
    return `${req.protocol}://${req.get('host')}/`;
}
function formatDateShort(d) {
    if (!d)
        return null;
    const day = d.getDate().toString().padStart(2, '0');
    const month = d.toLocaleString('default', { month: 'short' });
    return `${day}, ${month} ${d.getFullYear()}`;
}
function normaliseItems(raw) {
    if (!Array.isArray(raw))
        return [];
    return raw.map((item) => ({
        id: item.id,
        name: item.name ?? '',
        unit: item.unit ?? '',
        qty: asNumber(item.qty, 0),
        rate: asNumber(item.rate, 0),
        discount: asNumber(item.discount, 0),
        tax: asNumber(item.tax, 0),
        tax_group_id: item.tax_group_id,
        amount: asNumber(item.amount, asNumber(item.rate, 0) * asNumber(item.qty, 0)),
        discount_type: item.discount_type,
        discount_value: asNumber(item.discount_value, 0),
    }));
}
function generateNextCreditNoteNumber(tx, userId) {
    return (0, documentNumbering_1.nextDocumentNumber)({
        model: tx.creditNote,
        field: 'creditNoteNumber',
        prefix: 'CN-',
        tenantWhere: { userId },
    });
}
async function createCreditNote(req, res) {
    const errors = (0, express_validator_1.validationResult)(req);
    if (!errors.isEmpty()) {
        res.status(400).json({ errors: errors.array() });
        return;
    }
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const body = req.body;
        const items = normaliseItems(body.items);
        const invoiceId = body.invoiceId;
        const billFromId = body.billFrom;
        const incomingContactId = typeof body.contactId === 'string' && body.contactId ? body.contactId : null;
        const legacyBillToId = body.billTo ?? null;
        if (!incomingContactId && !legacyBillToId) {
            res.status(400).json({ success: false, message: 'A contact (or billTo for legacy) is required' });
            return;
        }
        const cdb = () => prisma_1.prisma;
        let resolvedContactId = incomingContactId;
        let resolvedBillToContactId = incomingContactId;
        let resolvedCustomerId = null;
        let resolvedBillTo = null;
        let billToCustomer = null;
        let contactDefaultTaxTreatment = null;
        if (incomingContactId) {
            const ownedContact = (await cdb().contact.findFirst({
                where: { id: incomingContactId, userId, isDeleted: false },
                select: { id: true, defaultTaxTreatment: true },
            }));
            if (!ownedContact) {
                res.status(404).json({ success: false, message: 'Contact not found' });
                return;
            }
            contactDefaultTaxTreatment = ownedContact.defaultTaxTreatment;
        }
        else if (legacyBillToId) {
            const legacyCustomer = await prisma_1.prisma.customer.findFirst({ where: { id: legacyBillToId, userId } });
            if (!legacyCustomer) {
                res.status(404).json({ message: 'Bill To customer not found' });
                return;
            }
            billToCustomer = { id: legacyCustomer.id, name: legacyCustomer.name, email: legacyCustomer.email, phone: legacyCustomer.phone };
            resolvedCustomerId = legacyBillToId;
            resolvedBillTo = legacyBillToId;
            const contactRow = (await cdb().contact.findFirst({
                where: { legacyCustomerId: legacyBillToId, userId, isDeleted: false },
                select: { id: true, defaultTaxTreatment: true },
            }));
            if (contactRow) {
                resolvedContactId = contactRow.id;
                resolvedBillToContactId = contactRow.id;
                contactDefaultTaxTreatment = contactRow.defaultTaxTreatment;
            }
            else {
                resolvedContactId = null;
                resolvedBillToContactId = null;
            }
        }
        const [invoice, billFromUser] = await Promise.all([
            invoiceId ? prisma_1.prisma.invoice.findFirst({ where: { id: invoiceId, userId } }) : Promise.resolve(null),
            prisma_1.prisma.user.findUnique({ where: { id: billFromId } }),
        ]);
        if (!invoice) {
            res.status(404).json({ message: 'Invoice not found' });
            return;
        }
        if (!billFromUser) {
            res.status(404).json({ message: 'Bill From user not found' });
            return;
        }
        const signType = body.sign_type ?? 'none';
        let signatureImage = null;
        let signatureId = null;
        if (signType === 'eSignature' && req.file)
            signatureImage = req.file.path;
        if (signType === 'digitalSignature' && body.signatureId)
            signatureId = body.signatureId;
        const status = (body.status ?? 'PENDING');
        if (!VALID_STATUSES.has(status)) {
            res.status(400).json({ message: `Invalid status: ${status}` });
            return;
        }
        const docCurrencyCode = (typeof body.currencyCode === 'string' && body.currencyCode ? body.currencyCode : null) ??
            invoice.currencyCode ??
            (await resolveDefaultCurrencyCode());
        const docTreatment = (0, taxTreatment_1.parseTaxTreatment)(body.taxTreatment) ?? contactDefaultTaxTreatment ?? 'STANDARD';
        const itemsWithRates = await (0, documentTotals_1.resolveItemTaxRates)(prisma_1.prisma, items);
        const serverTotals = (0, documentTotals_1.computeDocumentTotals)(itemsWithRates);
        (0, documentTotals_1.warnOnTotalsDivergence)('creditNote', 'new', asNumber(body.grandTotal, NaN), serverTotals.grandTotal);
        const finalTaxable = serverTotals.subTotal;
        const finalDiscount = serverTotals.totalDiscount;
        const finalVat = serverTotals.totalTax;
        const enforcedCN = (0, applyTreatment_1.applyDocumentTreatment)(docTreatment, finalVat, items);
        const enforcedVat = enforcedCN.tax;
        const enforcedItems = enforcedCN.items;
        const enforcedTotal = docTreatment === 'STANDARD' ? serverTotals.grandTotal : finalTaxable + enforcedVat - finalDiscount;
        const creditNote = await (0, documentNumbering_1.withDocumentNumberRetry)('creditNoteNumber', () => prisma_1.prisma.$transaction(async (tx) => {
            const creditNoteNumber = await generateNextCreditNoteNumber(tx, userId);
            const created = await tx.creditNote.create({
                data: {
                    creditNoteNumber,
                    invoiceId,
                    customerId: resolvedCustomerId,
                    ...(resolvedContactId ? { contactId: resolvedContactId } : {}),
                    ...(resolvedBillToContactId ? { billToContactId: resolvedBillToContactId } : {}),
                    creditNoteDate: safeDate(body.creditNoteDate) ?? new Date(),
                    referenceNo: body.referenceNo ?? '',
                    reason: (body.reason ?? 'OTHER'),
                    description: body.description ?? '',
                    items: enforcedItems,
                    status,
                    refund_method: (body.refund_method ?? 'CREDIT_TO_ACCOUNT'),
                    taxableAmount: toDecimal(finalTaxable),
                    totalAmount: toDecimal(enforcedTotal),
                    vat: toDecimal(enforcedVat),
                    totalDiscount: toDecimal(finalDiscount),
                    roundOff: Boolean(body.roundOff),
                    bankId: body.bank || null,
                    notes: body.notes ?? '',
                    termsAndCondition: body.termsAndCondition ?? '',
                    sign_type: signType,
                    signatureName: signType === 'eSignature' ? (body.signatureName ?? null) : null,
                    signatureImage,
                    signatureId,
                    billFrom: billFromId,
                    billTo: resolvedBillTo,
                    userId,
                    taxTreatment: docTreatment,
                    ...(docCurrencyCode ? { currencyCode: docCurrencyCode } : {}),
                    appliedToInvoice: invoiceId,
                    appliedDate: new Date(),
                },
            });
            let totalReturnCost = money_1.ZERO;
            for (const item of items) {
                const productId = item.id;
                if (!productId || !item.qty)
                    continue;
                const product = await tx.product.findUnique({
                    where: { id: productId },
                    select: { item_type: true },
                });
                if (product?.item_type === 'Service')
                    continue;
                const inv = await tx.inventory.findFirst({ where: { productId, userId, isDeleted: false } });
                if (inv) {
                    const returnCost = inv.avgCost.times(new client_1.Prisma.Decimal(item.qty));
                    totalReturnCost = totalReturnCost.plus(returnCost);
                }
                const restockUnitCost = await (0, stockAdjust_1.resolveRestockUnitCost)(tx, { productId, userId });
                await (0, stockAdjust_1.applyStockAdjustment)(tx, {
                    productId,
                    userId: (0, tenantScope_1.requireUserId)(req),
                    qtyDelta: item.qty,
                    type: 'stock_in',
                    referenceType: 'sales_return',
                    referenceId: created.id,
                    unitCost: restockUnitCost,
                });
            }
            const cnExchangeRate = docCurrencyCode && invoice.currencyCode && docCurrencyCode === invoice.currencyCode
                ? invoice.exchangeRate ?? undefined
                : undefined;
            await (0, ledgerPosting_1.postCreditNoteIssued)(tx, {
                userId,
                creditNoteId: created.id,
                date: created.creditNoteDate ?? new Date(),
                total: String(created.totalAmount),
                tax: String(created.vat ?? 0),
                ...(docCurrencyCode ? { currencyCode: docCurrencyCode } : {}),
                ...(cnExchangeRate != null ? { exchangeRate: cnExchangeRate } : {}),
            });
            await (0, ledgerPosting_1.postReturnCogs)(tx, {
                userId,
                creditNoteId: created.id,
                date: created.creditNoteDate ?? new Date(),
                cost: totalReturnCost.toString(),
            });
            await (0, invoiceOutstanding_1.recomputeInvoiceStatus)(tx, invoiceId, userId);
            return created;
        }));
        res.status(201).json({ message: 'Credit note created successfully', data: creditNote });
        if (billToCustomer && billToCustomer.email && process.env.SMTP_EMAIL) {
            try {
                await mailerModule.sendMail({
                    to: billToCustomer.email,
                    subject: `Credit Note Issued (Ref: ${creditNote.creditNoteNumber})`,
                    html: `
            <h3>Hello ${billToCustomer.name},</h3>
            <p>A new credit note has been issued.</p>
            <p><strong>Credit Note:</strong> ${creditNote.creditNoteNumber}</p>
            <p><strong>Total Amount:</strong> ${creditNote.totalAmount}</p>
            <p><strong>Reason:</strong> ${creditNote.reason}</p>
            <p><strong>Status:</strong> ${creditNote.status}</p>
          `,
                });
            }
            catch (emailErr) {
                console.error('Credit note email send failed:', emailErr);
            }
        }
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        if ((0, httpErrors_1.handleLedgerError)(res, err))
            return;
        if ((0, documentNumbering_1.handleNumberConflict)(res, err, 'creditNoteNumber'))
            return;
        console.error('Create credit note error:', err);
        res.status(500).json({ message: 'Error creating credit note', error: err instanceof Error ? err.message : String(err) });
    }
}
async function getAllCreditNotes(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { page = '1', limit = '10', status, search = '', customerId, invoiceId, startDate, endDate, refund_method } = req.query;
        const pageN = Number(page);
        const limitN = Number(limit);
        const skip = (pageN - 1) * limitN;
        const where = { userId, isDeleted: false };
        if (status && VALID_STATUSES.has(status))
            where.status = status;
        if (customerId)
            where.customerId = customerId;
        if (invoiceId)
            where.invoiceId = invoiceId;
        if (refund_method)
            where.refund_method = refund_method;
        if (startDate || endDate) {
            where.creditNoteDate = {};
            if (startDate)
                where.creditNoteDate.gte = new Date(startDate);
            if (endDate)
                where.creditNoteDate.lte = new Date(endDate);
        }
        if (search) {
            where.OR = [
                { creditNoteNumber: { contains: search } },
                { referenceNo: { contains: search } },
                { description: { contains: search } },
                { notes: { contains: search } },
                { customer: { name: { contains: search } } },
            ];
        }
        const baseUrl = buildBaseUrl(req);
        const [total, rows] = await Promise.all([
            prisma_1.prisma.creditNote.count({ where }),
            prisma_1.prisma.creditNote.findMany({
                where,
                include: {
                    invoice: { select: { id: true, invoiceNumber: true, invoiceDate: true, TotalAmount: true, status: true } },
                    customer: { select: { id: true, name: true, email: true, phone: true, image: true, billingAddress: true } },
                    billFromUser: { select: { id: true, firstName: true, lastName: true, email: true, phone: true, profileImage: true, address: true } },
                    billToCustomer: { select: { id: true, name: true, email: true, phone: true, billingAddress: true, shippingAddress: true, image: true } },
                    contact: { select: { id: true, firstName: true, lastName: true, organisation: true, email: true, mobile: true } },
                    billToContact: { select: { id: true, firstName: true, lastName: true, organisation: true, email: true, mobile: true } },
                    appliedToInvoiceRel: { select: { id: true, invoiceNumber: true, invoiceDate: true } },
                    bank: { select: { id: true, accountHoldername: true, bankName: true, branchName: true, accountNumber: true, IFSCCode: true } },
                },
                orderBy: { createdAt: 'desc' },
                skip,
                take: limitN,
            }),
        ]);
        const last = await prisma_1.prisma.creditNote.findFirst({
            where: { creditNoteNumber: { not: null }, userId },
            orderBy: { creditNoteNumber: 'desc' },
            select: { creditNoteNumber: true },
        });
        let nextCreditNoteNumber = 'CN-000001';
        if (last?.creditNoteNumber) {
            const m = last.creditNoteNumber.match(/(\D*)(\d+)$/);
            if (m)
                nextCreditNoteNumber = `${m[1]}${String(parseInt(m[2], 10) + 1).padStart(6, '0')}`;
        }
        const formatted = rows.map((note) => {
            const customer = note.contact
                ? {
                    id: note.contact.id,
                    name: (0, contactIdentity_1.resolveDisplayName)(note.contact),
                    email: note.contact.email ?? null,
                    phone: note.contact.mobile ?? null,
                    billingAddress: null,
                    image: '',
                }
                : note.customer
                    ? {
                        id: note.customer.id,
                        name: note.customer.name || '',
                        email: note.customer.email || null,
                        phone: note.customer.phone || null,
                        billingAddress: note.customer.billingAddress || null,
                        image: note.customer.image ? `${baseUrl}${note.customer.image.replace(/\\/g, '/')}` : '',
                    }
                    : null;
            const billFrom = note.billFromUser
                ? {
                    id: note.billFromUser.id,
                    name: `${note.billFromUser.firstName || ''} ${note.billFromUser.lastName || ''}`.trim(),
                    email: note.billFromUser.email || null,
                    phone: note.billFromUser.phone || null,
                    address: note.billFromUser.address || null,
                    image: note.billFromUser.profileImage ? `${baseUrl}${note.billFromUser.profileImage.replace(/\\/g, '/')}` : '',
                }
                : null;
            const billTo = note.billToContact
                ? {
                    id: note.billToContact.id,
                    name: (0, contactIdentity_1.resolveDisplayName)(note.billToContact),
                    email: note.billToContact.email ?? null,
                    phone: note.billToContact.mobile ?? null,
                    billingAddress: null,
                    shippingAddress: null,
                    image: '',
                }
                : note.billToCustomer
                    ? {
                        id: note.billToCustomer.id,
                        name: note.billToCustomer.name || '',
                        email: note.billToCustomer.email || null,
                        phone: note.billToCustomer.phone || null,
                        billingAddress: note.billToCustomer.billingAddress || null,
                        shippingAddress: note.billToCustomer.shippingAddress || null,
                        image: note.billToCustomer.image ? `${baseUrl}${note.billToCustomer.image.replace(/\\/g, '/')}` : '',
                    }
                    : null;
            const invoice = note.invoice
                ? {
                    id: note.invoice.id,
                    invoiceNumber: note.invoice.invoiceNumber,
                    invoiceDate: formatDateShort(note.invoice.invoiceDate),
                    totalAmount: note.invoice.TotalAmount,
                    status: note.invoice.status,
                }
                : null;
            const appliedToInvoice = note.appliedToInvoiceRel
                ? {
                    id: note.appliedToInvoiceRel.id,
                    invoiceNumber: note.appliedToInvoiceRel.invoiceNumber,
                    invoiceDate: formatDateShort(note.appliedToInvoiceRel.invoiceDate),
                }
                : null;
            const bank = note.bank
                ? {
                    accountHoldername: note.bank.accountHoldername || '',
                    bankName: note.bank.bankName || '',
                    branchName: note.bank.branchName || '',
                    accountNumber: note.bank.accountNumber || '',
                    IFSCCode: note.bank.IFSCCode || '',
                }
                : null;
            let signature = null;
            if (note.sign_type === 'eSignature') {
                signature = {
                    name: note.signatureName || null,
                    image: note.signatureImage ? `${baseUrl}${note.signatureImage.replace(/\\/g, '/')}` : null,
                };
            }
            else if (note.sign_type === 'digitalSignature') {
                signature = { signatureId: note.signatureId || null };
            }
            const itemsCount = Array.isArray(note.items) ? note.items.length : 0;
            return {
                id: note.id,
                creditNoteNumber: note.creditNoteNumber,
                referenceNo: note.referenceNo,
                reason: note.reason,
                description: note.description,
                creditNoteDate: formatDateShort(note.creditNoteDate),
                status: note.status,
                refund_method: note.refund_method,
                taxableAmount: note.taxableAmount,
                totalDiscount: note.totalDiscount,
                vat: note.vat,
                totalAmount: note.totalAmount,
                roundOff: note.roundOff,
                items: note.items,
                itemsCount,
                customer,
                contactId: note.contactId ?? null,
                billToContactId: note.billToContactId ?? null,
                invoice,
                billFrom,
                billTo,
                appliedToInvoice,
                appliedDate: formatDateShort(note.appliedDate),
                bank,
                notes: note.notes,
                termsAndCondition: note.termsAndCondition,
                sign_type: note.sign_type,
                signature,
                currencyCode: note.currencyCode ?? null,
                taxTreatment: note.taxTreatment ?? null,
                createdAt: formatDateShort(note.createdAt),
                updatedAt: formatDateShort(note.updatedAt),
            };
        });
        res.status(200).json({
            success: true,
            message: 'Credit notes retrieved successfully',
            data: {
                creditNotes: formatted,
                nextCreditNoteNumber,
                pagination: {
                    total,
                    page: pageN,
                    limit: limitN,
                    totalPages: Math.ceil(total / limitN),
                },
            },
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('List credit notes error:', err);
        res.status(500).json({
            success: false,
            message: 'Error fetching credit notes',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function getCreditNoteById(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const baseUrl = buildBaseUrl(req);
        const note = await prisma_1.prisma.creditNote.findFirst({
            where: { id, userId },
            include: {
                invoice: {
                    select: {
                        id: true,
                        invoiceNumber: true,
                        invoiceDate: true,
                        dueDate: true,
                        TotalAmount: true,
                        taxableAmount: true,
                        vat: true,
                        totalDiscount: true,
                        items: true,
                        status: true,
                    },
                },
                customer: { select: { id: true, name: true, email: true, phone: true, billingAddress: true, shippingAddress: true, image: true } },
                billFromUser: { select: { id: true, firstName: true, lastName: true, email: true, phone: true, profileImage: true, address: true } },
                billToCustomer: { select: { id: true, name: true, email: true, phone: true, billingAddress: true, shippingAddress: true, image: true } },
                contact: { select: { id: true, firstName: true, lastName: true, organisation: true, email: true, mobile: true, vatRegNumber: true, gstin: true } },
                billToContact: { select: { id: true, firstName: true, lastName: true, organisation: true, email: true, mobile: true, vatRegNumber: true, gstin: true } },
                appliedToInvoiceRel: { select: { id: true, invoiceNumber: true, invoiceDate: true, TotalAmount: true } },
                bank: { select: { id: true, accountHoldername: true, bankName: true, branchName: true, accountNumber: true, IFSCCode: true } },
                signature: { select: { id: true, signatureName: true, signatureImage: true, createdAt: true } },
                user: { select: { id: true, firstName: true, lastName: true, email: true } },
            },
        });
        if (!note || note.isDeleted) {
            res.status(404).json({ success: false, message: 'Credit note not found' });
            return;
        }
        let signature = null;
        if (note.sign_type === 'eSignature') {
            signature = {
                name: note.signatureName || null,
                image: note.signatureImage ? `${baseUrl}${note.signatureImage.replace(/\\/g, '/')}` : null,
            };
        }
        else if (note.sign_type === 'digitalSignature' && note.signature) {
            signature = {
                id: note.signature.id,
                name: note.signature.signatureName || null,
                image: note.signature.signatureImage ? `${baseUrl}${note.signature.signatureImage.replace(/\\/g, '/')}` : null,
                createdAt: formatDateShort(note.signature.createdAt),
            };
        }
        const response = {
            id: note.id,
            creditNoteNumber: note.creditNoteNumber,
            referenceNo: note.referenceNo,
            reason: note.reason,
            description: note.description,
            creditNoteDate: note.creditNoteDate,
            status: note.status,
            refund_method: note.refund_method,
            taxableAmount: note.taxableAmount,
            totalDiscount: note.totalDiscount,
            vat: note.vat,
            totalAmount: note.totalAmount,
            roundOff: note.roundOff,
            items: note.items,
            itemsCount: Array.isArray(note.items) ? note.items.length : 0,
            customer: note.contact
                ? {
                    id: note.contact.id,
                    name: (0, contactIdentity_1.resolveDisplayName)(note.contact),
                    email: note.contact.email ?? null,
                    phone: note.contact.mobile ?? null,
                    image: '',
                    billingAddress: null,
                    vatRegNumber: note.contact.vatRegNumber ?? null,
                    gstin: note.contact.gstin ?? null,
                }
                : note.customer,
            contactId: note.contactId ?? null,
            invoice: note.invoice,
            billFrom: note.billFromUser,
            billTo: note.billToContact
                ? {
                    id: note.billToContact.id,
                    name: (0, contactIdentity_1.resolveDisplayName)(note.billToContact),
                    email: note.billToContact.email ?? null,
                    phone: note.billToContact.mobile ?? null,
                    image: '',
                    billingAddress: null,
                    vatRegNumber: note.billToContact.vatRegNumber ?? null,
                    gstin: note.billToContact.gstin ?? null,
                }
                : note.billToCustomer,
            billToContactId: note.billToContactId ?? null,
            appliedToInvoice: note.appliedToInvoiceRel,
            appliedDate: note.appliedDate,
            bank: note.bank,
            notes: note.notes,
            termsAndCondition: note.termsAndCondition,
            sign_type: note.sign_type,
            signature,
            currencyCode: note.currencyCode ?? null,
            taxTreatment: note.taxTreatment ?? null,
            createdBy: note.user,
            createdAt: note.createdAt,
            updatedAt: note.updatedAt,
        };
        res.status(200).json({ success: true, message: 'Credit note retrieved successfully', data: response });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('Get credit note by ID error:', err);
        res.status(500).json({
            success: false,
            message: 'Error fetching credit note details',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function updateCreditNote(req, res) {
    const errors = (0, express_validator_1.validationResult)(req);
    if (!errors.isEmpty()) {
        res.status(400).json({ errors: errors.array() });
        return;
    }
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const body = req.body;
        const existing = await prisma_1.prisma.creditNote.findFirst({ where: { id, userId } });
        if (!existing) {
            res.status(404).json({ message: 'Credit Note not found' });
            return;
        }
        const cdbCN = () => prisma_1.prisma;
        const cnContactId = existing.contactId;
        let cnContactDefaultTreatment = null;
        if (cnContactId) {
            const contactRow = (await cdbCN().contact.findFirst({
                where: { id: cnContactId, userId, isDeleted: false },
                select: { defaultTaxTreatment: true },
            }));
            if (contactRow)
                cnContactDefaultTreatment = contactRow.defaultTaxTreatment;
        }
        const docTreatment = (0, taxTreatment_1.parseTaxTreatment)(body.taxTreatment) ??
            existing.taxTreatment ??
            cnContactDefaultTreatment ??
            'STANDARD';
        if (body.billFrom) {
            const billFromUser = await prisma_1.prisma.user.findUnique({ where: { id: body.billFrom } });
            if (!billFromUser) {
                res.status(404).json({ message: 'Bill From user not found' });
                return;
            }
        }
        const partyUpdate = {};
        {
            const incomingContactId = typeof body.contactId === 'string' && body.contactId ? body.contactId : null;
            const incomingBillToContactId = typeof body.billToContactId === 'string' && body.billToContactId ? body.billToContactId : null;
            const incomingLegacyCustomerId = (typeof body.billTo === 'string' && body.billTo ? body.billTo : null) ??
                (typeof body.customerId === 'string' && body.customerId ? body.customerId : null);
            if (incomingContactId) {
                const ownedContact = (await cdbCN().contact.findFirst({
                    where: { id: incomingContactId, userId, isDeleted: false },
                    select: { id: true },
                }));
                if (!ownedContact) {
                    res.status(404).json({ success: false, message: 'Contact not found' });
                    return;
                }
                const billToContactId = incomingBillToContactId ?? incomingContactId;
                if (incomingBillToContactId && incomingBillToContactId !== incomingContactId) {
                    const ownedBillTo = (await cdbCN().contact.findFirst({
                        where: { id: incomingBillToContactId, userId, isDeleted: false },
                        select: { id: true },
                    }));
                    if (!ownedBillTo) {
                        res.status(404).json({ success: false, message: 'Contact not found' });
                        return;
                    }
                }
                partyUpdate.contactId = incomingContactId;
                partyUpdate.billToContactId = billToContactId;
                partyUpdate.customerId = null;
                partyUpdate.billTo = null;
            }
            else if (incomingLegacyCustomerId) {
                const contactRow = (await cdbCN().contact.findFirst({
                    where: {
                        userId,
                        isDeleted: false,
                        OR: [
                            { legacyCustomerId: incomingLegacyCustomerId },
                            { id: incomingLegacyCustomerId },
                        ],
                    },
                    select: { id: true },
                }));
                if (contactRow) {
                    partyUpdate.contactId = contactRow.id;
                    partyUpdate.billToContactId = contactRow.id;
                    partyUpdate.customerId = null;
                    partyUpdate.billTo = null;
                }
                else {
                    const ownedCustomer = (await cdbCN().customer.findFirst({
                        where: { id: incomingLegacyCustomerId, userId },
                        select: { id: true },
                    }));
                    if (!ownedCustomer) {
                        res.status(400).json({ success: false, message: 'Customer or contact not found for the selected party.' });
                        return;
                    }
                    partyUpdate.customerId = incomingLegacyCustomerId;
                    partyUpdate.billTo = incomingLegacyCustomerId;
                    partyUpdate.contactId = null;
                    partyUpdate.billToContactId = null;
                }
            }
        }
        const data = { user: { connect: { id: userId } } };
        if (body.creditNoteDate !== undefined)
            data.creditNoteDate = safeDate(body.creditNoteDate) ?? existing.creditNoteDate;
        if (body.referenceNo !== undefined)
            data.referenceNo = body.referenceNo ?? existing.referenceNo;
        if (body.reason !== undefined)
            data.reason = body.reason;
        if (body.description !== undefined)
            data.description = body.description ?? existing.description;
        {
            const haveItems = body.items !== undefined;
            const items = haveItems ? normaliseItems(body.items) : normaliseItems(existing.items);
            const itemsWithRates = await (0, documentTotals_1.resolveItemTaxRates)(prisma_1.prisma, items);
            const serverTotals = (0, documentTotals_1.computeDocumentTotals)(itemsWithRates);
            (0, documentTotals_1.warnOnTotalsDivergence)('creditNote', id, asNumber(body.grandTotal, NaN), serverTotals.grandTotal);
            const suppliedTaxable = serverTotals.subTotal;
            const suppliedDiscount = serverTotals.totalDiscount;
            const suppliedVat = serverTotals.totalTax;
            const enforcedCN = (0, applyTreatment_1.applyDocumentTreatment)(docTreatment, suppliedVat, items);
            const enforcedVat = enforcedCN.tax;
            const enforcedTotal = docTreatment === 'STANDARD' ? serverTotals.grandTotal : suppliedTaxable + enforcedVat - suppliedDiscount;
            data.items = enforcedCN.items;
            data.taxableAmount = toDecimal(suppliedTaxable);
            data.totalDiscount = toDecimal(suppliedDiscount);
            data.vat = toDecimal(enforcedVat);
            data.totalAmount = toDecimal(enforcedTotal);
        }
        if (body.refund_method !== undefined)
            data.refund_method = body.refund_method;
        if (body.roundOff !== undefined)
            data.roundOff = Boolean(body.roundOff);
        if (body.bank !== undefined) {
            if (body.bank)
                data.bank = { connect: { id: body.bank } };
            else
                data.bank = { disconnect: true };
        }
        if (body.notes !== undefined)
            data.notes = body.notes ?? '';
        if (body.termsAndCondition !== undefined)
            data.termsAndCondition = body.termsAndCondition ?? '';
        if (body.sign_type !== undefined)
            data.sign_type = body.sign_type;
        if (body.billFrom !== undefined)
            data.billFromUser = { connect: { id: body.billFrom } };
        if (body.status !== undefined) {
            const next = body.status;
            if (VALID_STATUSES.has(next))
                data.status = next;
        }
        if (body.sign_type === 'eSignature' && req.file) {
            data.signatureImage = req.file.path;
            data.signatureName = body.signatureName ?? null;
            data.signature = { disconnect: true };
        }
        else if (body.sign_type === 'digitalSignature' && body.signatureId) {
            data.signature = { connect: { id: body.signatureId } };
            data.signatureImage = null;
            data.signatureName = null;
        }
        data.taxTreatment = docTreatment;
        if (body.currencyCode !== undefined) {
            data.currencyCode = typeof body.currencyCode === 'string' && body.currencyCode ? body.currencyCode : null;
        }
        data.appliedToInvoiceRel = { connect: { id: existing.invoiceId } };
        data.appliedDate = existing.appliedDate ?? new Date();
        if (partyUpdate.contactId !== undefined)
            data.contact = partyUpdate.contactId ? { connect: { id: partyUpdate.contactId } } : { disconnect: true };
        if (partyUpdate.billToContactId !== undefined)
            data.billToContact = partyUpdate.billToContactId ? { connect: { id: partyUpdate.billToContactId } } : { disconnect: true };
        if (partyUpdate.customerId !== undefined)
            data.customer = partyUpdate.customerId ? { connect: { id: partyUpdate.customerId } } : { disconnect: true };
        if (partyUpdate.billTo !== undefined)
            data.billToCustomer = partyUpdate.billTo ? { connect: { id: partyUpdate.billTo } } : { disconnect: true };
        const updated = await prisma_1.prisma.$transaction(async (tx) => {
            const upd = await tx.creditNote.update({
                where: { id },
                data,
            });
            await (0, ledgerPosting_1.voidDocument)(tx, {
                userId,
                sourceType: 'CreditNote',
                sourceId: id,
                event: 'issued',
            });
            const linkedInvoice = await tx.invoice.findFirst({
                where: { id: existing.invoiceId, userId },
                select: { currencyCode: true, exchangeRate: true },
            });
            const updExchangeRate = upd.currencyCode && linkedInvoice?.currencyCode && upd.currencyCode === linkedInvoice.currencyCode
                ? linkedInvoice.exchangeRate ?? undefined
                : undefined;
            await (0, ledgerPosting_1.postCreditNoteIssued)(tx, {
                userId,
                creditNoteId: id,
                date: upd.creditNoteDate ?? new Date(),
                total: String(upd.totalAmount),
                tax: String(upd.vat ?? 0),
                ...(upd.currencyCode ? { currencyCode: upd.currencyCode } : {}),
                ...(updExchangeRate != null ? { exchangeRate: updExchangeRate } : {}),
            });
            await (0, ledgerPosting_1.voidDocument)(tx, {
                userId,
                sourceType: 'CreditNote',
                sourceId: id,
                event: 'cogs',
            });
            {
                const updatedItems = normaliseItems(upd.items);
                let returnCost = new client_1.Prisma.Decimal(0);
                for (const item of updatedItems) {
                    const productId = item.id;
                    if (!productId || !item.qty)
                        continue;
                    const product = await tx.product.findUnique({
                        where: { id: productId },
                        select: { item_type: true },
                    });
                    if (product?.item_type === 'Service')
                        continue;
                    const inv = await tx.inventory.findFirst({ where: { productId, userId, isDeleted: false } });
                    if (!inv)
                        continue;
                    returnCost = returnCost.plus(inv.avgCost.times(new client_1.Prisma.Decimal(item.qty)));
                }
                await (0, ledgerPosting_1.postReturnCogs)(tx, {
                    userId,
                    creditNoteId: id,
                    date: upd.creditNoteDate ?? new Date(),
                    cost: returnCost.toString(),
                });
            }
            await (0, invoiceOutstanding_1.recomputeInvoiceStatus)(tx, existing.invoiceId, userId);
            return upd;
        });
        res.status(200).json({ message: 'Credit note updated successfully', data: updated });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        if ((0, httpErrors_1.handleLedgerError)(res, err))
            return;
        console.error('Update credit note error:', err);
        res.status(500).json({
            message: 'Error updating credit note',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function deleteCreditNote(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const existing = await prisma_1.prisma.creditNote.findFirst({ where: { id, userId } });
        if (!existing) {
            res.status(404).json({ message: 'Credit Note not found' });
            return;
        }
        await prisma_1.prisma.$transaction(async (tx) => {
            await (0, ledgerPosting_1.reverseDocument)(tx, {
                userId,
                sourceType: 'CreditNote',
                sourceId: id,
                event: 'issued',
            });
            await (0, ledgerPosting_1.reverseDocument)(tx, {
                userId,
                sourceType: 'CreditNote',
                sourceId: id,
                event: 'cogs',
            });
            const items = normaliseItems(existing.items);
            for (const item of items) {
                const productId = item.id;
                if (!productId || !item.qty)
                    continue;
                const product = await tx.product.findUnique({
                    where: { id: productId },
                    select: { item_type: true },
                });
                if (product?.item_type === 'Service')
                    continue;
                const inv = await tx.inventory.findFirst({
                    where: { productId, userId, isDeleted: false },
                });
                await (0, stockAdjust_1.applyStockAdjustment)(tx, {
                    productId,
                    userId,
                    qtyDelta: -item.qty,
                    type: 'stock_out',
                    referenceType: 'sales_return',
                    referenceId: id,
                    unitCost: inv ? inv.avgCost.toNumber() : 0,
                });
            }
            await tx.creditNote.delete({ where: { id } });
            await (0, invoiceOutstanding_1.recomputeInvoiceStatus)(tx, existing.invoiceId, userId);
        });
        res.status(200).json({ message: 'Credit note deleted successfully', id });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        if ((0, httpErrors_1.handleLedgerError)(res, err))
            return;
        console.error('Delete credit note error:', err);
        res.status(500).json({
            message: 'Error deleting credit note',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
void tenantScope_1.tenantScope;
module.exports = {
    createCreditNote,
    getAllCreditNotes,
    getCreditNoteById,
    updateCreditNote,
    deleteCreditNote,
};
module.exports.createCreditNote = createCreditNote;
module.exports.getAllCreditNotes = getAllCreditNotes;
module.exports.getCreditNoteById = getCreditNoteById;
module.exports.updateCreditNote = updateCreditNote;
module.exports.deleteCreditNote = deleteCreditNote;
//# sourceMappingURL=creditNoteController.js.map