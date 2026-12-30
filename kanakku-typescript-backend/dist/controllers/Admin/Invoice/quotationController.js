"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || function (mod) {
    if (mod && mod.__esModule) return mod;
    var result = {};
    if (mod != null) for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
    __setModuleDefault(result, mod);
    return result;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.createQuotation = createQuotation;
exports.getQuotationById = getQuotationById;
exports.updateQuotation = updateQuotation;
exports.deleteQuotation = deleteQuotation;
exports.listQuotations = listQuotations;
exports.listQuotationsMinimal = listQuotationsMinimal;
exports.getAllCustomers = getAllCustomers;
exports.updateQuotationStatus = updateQuotationStatus;
exports.sendQuotationEmailAndUpdateStatus = sendQuotationEmailAndUpdateStatus;
const client_1 = require("@prisma/client");
const prisma_1 = require("../../../lib/prisma");
const tenantScope_1 = require("../../../lib/tenantScope");
const contactIdentity_1 = require("../../../lib/contacts/contactIdentity");
const applyTreatment_1 = require("../../../lib/tax/applyTreatment");
const documentTotals_1 = require("../../../lib/documentTotals");
const taxTreatment_1 = require("../../../lib/tax/taxTreatment");
async function resolveDefaultCurrencyCode() {
    const defaultCurrency = await prisma_1.prisma.currency.findFirst({
        where: { isDefault: true, isDeleted: false },
        select: { code: true },
    });
    return defaultCurrency?.code ?? null;
}
const mailerModule = require('../../../utils/mailer');
const VALID_STATUSES = new Set(['draft', 'sent', 'accepted', 'declined']);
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
function normaliseItems(raw) {
    if (!Array.isArray(raw))
        return [];
    return raw.map((item) => ({
        id: item.id,
        name: item.name ?? '',
        unit: item.unit,
        qty: asNumber(item.qty, 0),
        rate: asNumber(item.rate, 0),
        discount: asNumber(item.discount, 0),
        tax: asNumber(item.tax, 0),
        tax_group_id: item.tax_group_id,
        discount_type: item.discount_type,
        discount_value: asNumber(item.discount_value, 0),
        amount: asNumber(item.amount, asNumber(item.rate, 0) * asNumber(item.qty, 0)),
    }));
}
async function generateNextQuotationId(tx, prefix = 'QT-') {
    const last = await tx.quotation.findFirst({
        where: { quotationId: { not: null } },
        orderBy: { createdAt: 'desc' },
        select: { quotationId: true },
    });
    let lastNumber = 0;
    if (last?.quotationId) {
        const match = last.quotationId.match(/\d+$/);
        if (match)
            lastNumber = parseInt(match[0], 10);
    }
    return `${prefix}${String(lastNumber + 1).padStart(6, '0')}`;
}
function formatDateLong(date) {
    if (!date)
        return null;
    const day = date.getDate().toString().padStart(2, '0');
    const month = (date.getMonth() + 1).toString().padStart(2, '0');
    return `${day}/${month}/${date.getFullYear()}`;
}
function formatDateShort(date) {
    if (!date)
        return null;
    const day = date.getDate().toString().padStart(2, '0');
    const month = date.toLocaleString('default', { month: 'short' });
    return `${day}, ${month} ${date.getFullYear()}`;
}
async function createQuotation(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const body = req.body;
        const items = normaliseItems(body.items);
        const billFromId = body.billFrom;
        const cdb = () => prisma_1.prisma;
        const incomingContactId = typeof body.contactId === 'string' && body.contactId ? body.contactId : null;
        const incomingBillToContactId = typeof body.billToContactId === 'string' && body.billToContactId ? body.billToContactId : null;
        const legacyCustomerId = body.billTo ?? body.customerId ?? null;
        if (!incomingContactId && !legacyCustomerId) {
            res.status(400).json({ success: false, message: 'A contactId or a customer (billTo/customerId) is required.' });
            return;
        }
        let resolvedContactId = incomingContactId;
        let resolvedBillToContactId = incomingBillToContactId ?? incomingContactId;
        let resolvedCustomerId = null;
        let resolvedBillTo = null;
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
            if (incomingBillToContactId && incomingBillToContactId !== incomingContactId) {
                const ownedBillTo = (await cdb().contact.findFirst({
                    where: { id: incomingBillToContactId, userId, isDeleted: false },
                    select: { id: true },
                }));
                if (!ownedBillTo) {
                    res.status(404).json({ success: false, message: 'Contact not found' });
                    return;
                }
            }
        }
        else if (legacyCustomerId) {
            resolvedCustomerId = legacyCustomerId;
            resolvedBillTo = legacyCustomerId;
            const contactRow = (await cdb().contact.findFirst({
                where: { legacyCustomerId, userId, isDeleted: false },
                select: { id: true, defaultTaxTreatment: true },
            }));
            if (contactRow) {
                resolvedContactId = contactRow.id;
                resolvedBillToContactId = contactRow.id;
                contactDefaultTaxTreatment = contactRow.defaultTaxTreatment;
            }
        }
        const [user, billFrom] = await Promise.all([
            prisma_1.prisma.user.findUnique({ where: { id: userId } }),
            prisma_1.prisma.user.findUnique({ where: { id: billFromId } }),
        ]);
        const billToCustomer = resolvedCustomerId
            ? await prisma_1.prisma.customer.findUnique({ where: { id: resolvedCustomerId } })
            : null;
        if (!user)
            throw new Error('Invalid user ID');
        if (!billFrom)
            throw new Error('Invalid bill from user ID');
        const signType = body.sign_type ?? 'none';
        if (!['none', 'digitalSignature', 'eSignature'].includes(signType)) {
            throw new Error('Invalid signature type');
        }
        if (signType === 'eSignature') {
            if (!req.file)
                throw new Error('Signature image is required for eSignature');
            if (!body.signatureName)
                throw new Error('Signature name is required for eSignature');
        }
        const itemsWithRates = await (0, documentTotals_1.resolveItemTaxRates)(prisma_1.prisma, items);
        const serverTotals = (0, documentTotals_1.computeDocumentTotals)(itemsWithRates);
        (0, documentTotals_1.warnOnTotalsDivergence)('quotation', 'new', asNumber(body.grandTotal, asNumber(body.TotalAmount, NaN)), serverTotals.grandTotal);
        const status = (body.status ?? 'draft');
        if (!VALID_STATUSES.has(status)) {
            throw new Error(`Invalid status: ${status}`);
        }
        const docCurrencyCode = (typeof body.currencyCode === 'string' && body.currencyCode ? body.currencyCode : null) ??
            (await resolveDefaultCurrencyCode());
        const docTreatment = (0, taxTreatment_1.parseTaxTreatment)(body.taxTreatment) ?? contactDefaultTaxTreatment ?? 'STANDARD';
        const finalTaxable = serverTotals.subTotal;
        const finalDiscount = serverTotals.totalDiscount;
        const finalVat = serverTotals.totalTax;
        const finalTotal = serverTotals.grandTotal;
        const enforcedQuotation = (0, applyTreatment_1.applyDocumentTreatment)(docTreatment, finalVat, items);
        const enforcedVat = enforcedQuotation.tax;
        const enforcedItems = enforcedQuotation.items;
        const enforcedTotal = docTreatment === 'STANDARD' ? finalTotal : finalTaxable + enforcedVat - finalDiscount;
        const quotation = await prisma_1.prisma.$transaction(async (tx) => {
            const quotationId = await generateNextQuotationId(tx);
            return tx.quotation.create({
                data: {
                    quotationId,
                    customerId: resolvedCustomerId,
                    ...(resolvedContactId ? { contactId: resolvedContactId } : {}),
                    ...(resolvedBillToContactId ? { billToContactId: resolvedBillToContactId } : {}),
                    quotationDate: safeDate(body.quotationDate) ?? new Date(),
                    expiryDate: safeDate(body.expiryDate),
                    referenceNo: body.referenceNo ?? '',
                    items: enforcedItems,
                    status,
                    paymentTerms: body.paymentTerms ?? '',
                    taxableAmount: toDecimal(finalTaxable),
                    totalDiscount: toDecimal(finalDiscount),
                    vat: toDecimal(enforcedVat),
                    roundOff: Boolean(body.roundOff),
                    TotalAmount: toDecimal(enforcedTotal),
                    notes: body.notes ?? '',
                    termsAndCondition: body.termsAndCondition ?? '',
                    sign_type: signType,
                    signatureId: signType === 'digitalSignature' ? (body.signatureId || null) : null,
                    signatureImage: signType === 'eSignature' && req.file ? req.file.path : null,
                    signatureName: signType === 'eSignature' ? (body.signatureName ?? null) : null,
                    userId,
                    salesPerson: body.salesPerson || null,
                    billFrom: billFromId,
                    billTo: resolvedBillTo,
                    bankId: body.bank || null,
                    convert_type: (body.convert_type ?? 'quotation'),
                    taxTreatment: docTreatment,
                    ...(docCurrencyCode ? { currencyCode: docCurrencyCode } : {}),
                },
            });
        });
        if (quotation.status === 'sent' && billToCustomer?.email && process.env.SMTP_EMAIL && process.env.SMTP_PASSWORD) {
            try {
                const fromName = `${billFrom.firstName ?? ''} ${billFrom.lastName ?? ''}`.trim() || 'Your Company';
                await mailerModule.sendMail({
                    to: billToCustomer.email,
                    subject: 'New Quotation Sent',
                    html: `
            <h3>Hello ${billToCustomer.name},</h3>
            <p>A new quotation has been sent to you.</p>
            <p><strong>Reference No:</strong> ${quotation.referenceNo}</p>
            <p><strong>Total Amount:</strong> ${quotation.TotalAmount}</p>
            <p><strong>Status:</strong> ${quotation.status}</p>
            <p><strong>Quotation Date:</strong> ${new Date(quotation.quotationDate).toLocaleDateString()}</p>
            <p><strong>Expiry Date:</strong> ${quotation.expiryDate ? new Date(quotation.expiryDate).toLocaleDateString() : ''}</p>
            <br>
            <p>Best Regards,<br>${fromName}</p>
          `,
                });
            }
            catch (emailErr) {
                console.error('Failed to send quotation email:', emailErr instanceof Error ? emailErr.message : emailErr);
            }
        }
        res.status(200).json({
            success: true,
            message: 'Quotation created successfully',
            data: quotation,
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('Create quotation error:', err);
        res.status(500).json({
            success: false,
            message: 'Error creating quotation',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function getQuotationById(req, res) {
    try {
        const { id } = req.params;
        const baseUrl = buildBaseUrl(req);
        const quotation = await prisma_1.prisma.quotation.findFirst({
            where: { id, isDeleted: false },
            include: {
                contact: { select: { id: true, firstName: true, lastName: true, organisation: true, email: true, mobile: true, vatRegNumber: true, gstin: true } },
                billToContact: { select: { id: true, firstName: true, lastName: true, organisation: true, email: true, mobile: true, vatRegNumber: true, gstin: true } },
                customer: { select: { id: true, name: true, email: true, phone: true, image: true, billingAddress: true } },
                user: { select: { id: true, firstName: true, lastName: true, email: true, phone: true, profileImage: true, address: true } },
                billFromUser: { select: { id: true, firstName: true, lastName: true, email: true, phone: true, profileImage: true, address: true, user_type: true } },
                billToCustomer: { select: { id: true, name: true, email: true, phone: true, image: true, billingAddress: true } },
                signature: { select: { id: true, signatureName: true, signatureImage: true } },
                bank: { select: { id: true, accountHoldername: true, bankName: true, branchName: true, accountNumber: true, IFSCCode: true } },
            },
        });
        if (!quotation) {
            res.status(404).json({ success: false, message: 'Quotation not found or unauthorized' });
            return;
        }
        const contactForDisplay = quotation.contact
            ? {
                id: quotation.contact.id,
                name: (0, contactIdentity_1.resolveDisplayName)(quotation.contact),
                email: quotation.contact.email ?? null,
                phone: quotation.contact.mobile ?? null,
                image: '',
                billingAddress: null,
                vatRegNumber: quotation.contact.vatRegNumber ?? null,
                gstin: quotation.contact.gstin ?? null,
            }
            : null;
        const customer = contactForDisplay ?? (quotation.customer
            ? {
                id: quotation.customer.id,
                name: quotation.customer.name || '',
                email: quotation.customer.email || null,
                phone: quotation.customer.phone || null,
                image: quotation.customer.image ? `${baseUrl}${quotation.customer.image.replace(/\\/g, '/')}` : '',
                billingAddress: quotation.customer.billingAddress || null,
            }
            : null);
        const billFrom = quotation.billFromUser
            ? {
                id: quotation.billFromUser.id,
                name: `${quotation.billFromUser.firstName || ''} ${quotation.billFromUser.lastName || ''}`.trim(),
                email: quotation.billFromUser.email || null,
                phone: quotation.billFromUser.phone || null,
                profileImage: quotation.billFromUser.profileImage
                    ? `${baseUrl}${quotation.billFromUser.profileImage.replace(/\\/g, '/')}`
                    : '',
                address: quotation.billFromUser.address || null,
                user_type: quotation.billFromUser.user_type || 1,
            }
            : null;
        const billToContactForDisplay = quotation.billToContact
            ? {
                id: quotation.billToContact.id,
                name: (0, contactIdentity_1.resolveDisplayName)(quotation.billToContact),
                email: quotation.billToContact.email ?? null,
                phone: quotation.billToContact.mobile ?? null,
                image: '',
                billingAddress: null,
                vatRegNumber: quotation.billToContact.vatRegNumber ?? null,
                gstin: quotation.billToContact.gstin ?? null,
            }
            : null;
        const billTo = billToContactForDisplay ?? (quotation.billToCustomer
            ? {
                id: quotation.billToCustomer.id,
                name: quotation.billToCustomer.name || '',
                email: quotation.billToCustomer.email || null,
                phone: quotation.billToCustomer.phone || null,
                image: quotation.billToCustomer.image
                    ? `${baseUrl}${quotation.billToCustomer.image.replace(/\\/g, '/')}`
                    : '',
                billingAddress: quotation.billToCustomer.billingAddress || null,
            }
            : null);
        const bank = quotation.bank
            ? {
                id: quotation.bank.id,
                accountHoldername: quotation.bank.accountHoldername || '',
                bankName: quotation.bank.bankName || '',
                branchName: quotation.bank.branchName || '',
                accountNumber: quotation.bank.accountNumber || '',
                IFSCCode: quotation.bank.IFSCCode || '',
            }
            : null;
        const signatureImage = quotation.signatureImage
            ? `${baseUrl}${quotation.signatureImage.replace(/\\/g, '/')}`
            : null;
        let signature = null;
        if (quotation.sign_type === 'eSignature') {
            signature = { name: quotation.signatureName || null, image: signatureImage };
        }
        else if (quotation.signature) {
            signature = {
                id: quotation.signature.id,
                name: quotation.signature.signatureName || null,
                image: quotation.signature.signatureImage
                    ? `${baseUrl}${quotation.signature.signatureImage.replace(/\\/g, '/')}`
                    : null,
            };
        }
        const items = Array.isArray(quotation.items) ? quotation.items : [];
        const formattedItems = items.map((item) => ({
            id: item.id ?? item.productId ?? null,
            productId: item.id ?? item.productId ?? null,
            name: item.name || item.productName || '',
            unit: item.unit || '',
            qty: asNumber(item.qty, 0),
            rate: asNumber(item.rate, 0),
            discount: asNumber(item.discount, 0),
            tax: asNumber(item.tax ?? item.totalTax, 0),
            tax_group_id: item.tax_group_id || null,
            discount_type: item.discount_type || 'Fixed',
            discount_value: asNumber(item.discount_value, 0),
            amount: asNumber(item.amount ?? item.lineTotal, 0),
        }));
        res.status(200).json({
            success: true,
            message: 'Quotation retrieved successfully',
            data: {
                id: quotation.id,
                quotationId: quotation.quotationId,
                salesPerson: quotation.salesPerson,
                contactId: quotation.contactId ?? null,
                billToContactId: quotation.billToContactId ?? null,
                customer,
                quotationDate: quotation.quotationDate,
                expiryDate: quotation.expiryDate,
                referenceNo: quotation.referenceNo,
                status: quotation.status,
                paymentTerms: quotation.paymentTerms,
                taxableAmount: quotation.taxableAmount,
                totalDiscount: quotation.totalDiscount,
                vat: quotation.vat,
                roundOff: quotation.roundOff,
                TotalAmount: quotation.TotalAmount,
                items: formattedItems,
                billFrom,
                billTo,
                bank,
                notes: quotation.notes,
                termsAndCondition: quotation.termsAndCondition,
                sign_type: quotation.sign_type,
                signature,
                convert_type: quotation.convert_type,
                currencyCode: quotation.currencyCode ?? null,
                taxTreatment: quotation.taxTreatment ?? null,
                createdAt: formatDateLong(quotation.createdAt),
                updatedAt: formatDateLong(quotation.updatedAt),
            },
        });
    }
    catch (err) {
        console.error('Get quotation by ID error:', err);
        res.status(500).json({
            success: false,
            message: 'Error retrieving quotation',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function updateQuotation(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const body = req.body;
        const existing = await prisma_1.prisma.quotation.findUnique({ where: { id } });
        if (!existing) {
            res.status(404).json({ message: 'Quotation not found' });
            return;
        }
        const cdb = () => prisma_1.prisma;
        const effectiveContactId = existing.contactId;
        let contactDefaultTaxTreatment = null;
        if (effectiveContactId) {
            const contactRow = (await cdb().contact.findFirst({
                where: { id: effectiveContactId, userId, isDeleted: false },
                select: { defaultTaxTreatment: true },
            }));
            if (contactRow)
                contactDefaultTaxTreatment = contactRow.defaultTaxTreatment;
        }
        const docTreatment = (0, taxTreatment_1.parseTaxTreatment)(body.taxTreatment) ??
            existing.taxTreatment ??
            contactDefaultTaxTreatment ??
            'STANDARD';
        const data = {};
        const partyUpdate = {};
        {
            const incomingContactId = typeof body.contactId === 'string' && body.contactId ? body.contactId : null;
            const incomingBillToContactId = typeof body.billToContactId === 'string' && body.billToContactId ? body.billToContactId : null;
            const incomingLegacyCustomerId = (typeof body.billTo === 'string' && body.billTo ? body.billTo : null) ??
                (typeof body.customerId === 'string' && body.customerId ? body.customerId : null);
            if (incomingContactId) {
                const ownedContact = (await cdb().contact.findFirst({
                    where: { id: incomingContactId, userId, isDeleted: false },
                    select: { id: true },
                }));
                if (!ownedContact) {
                    res.status(404).json({ success: false, message: 'Contact not found' });
                    return;
                }
                const billToContactId = incomingBillToContactId ?? incomingContactId;
                if (incomingBillToContactId && incomingBillToContactId !== incomingContactId) {
                    const ownedBillTo = (await cdb().contact.findFirst({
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
                const contactRow = (await cdb().contact.findFirst({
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
                    const ownedCustomer = (await cdb().customer.findFirst({
                        where: { id: incomingLegacyCustomerId },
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
        if (body.quotationDate !== undefined)
            data.quotationDate = safeDate(body.quotationDate) ?? existing.quotationDate;
        if (body.salesPerson !== undefined) {
            if (body.salesPerson)
                data.salesPersonUser = { connect: { id: body.salesPerson } };
            else
                data.salesPersonUser = { disconnect: true };
        }
        if (body.expiryDate !== undefined)
            data.expiryDate = safeDate(body.expiryDate);
        if (body.referenceNo !== undefined)
            data.referenceNo = body.referenceNo ?? '';
        if (body.status !== undefined) {
            const next = body.status;
            if (!VALID_STATUSES.has(next)) {
                res.status(400).json({ message: `Invalid status: ${next}` });
                return;
            }
            data.status = next;
        }
        if (body.paymentTerms !== undefined)
            data.paymentTerms = body.paymentTerms ?? '';
        if (body.notes !== undefined)
            data.notes = body.notes ?? '';
        if (body.termsAndCondition !== undefined)
            data.termsAndCondition = body.termsAndCondition ?? '';
        if (body.sign_type !== undefined)
            data.sign_type = body.sign_type ?? 'none';
        if (body.signatureId !== undefined) {
            if (body.signatureId)
                data.signature = { connect: { id: body.signatureId } };
            else
                data.signature = { disconnect: true };
        }
        if (body.convert_type !== undefined)
            data.convert_type = body.convert_type ?? 'quotation';
        if (body.bank !== undefined) {
            if (body.bank)
                data.bank = { connect: { id: body.bank } };
            else
                data.bank = { disconnect: true };
        }
        if (body.sign_type === 'eSignature' && req.file) {
            data.signatureImage = req.file.path;
            data.signatureName = body.signatureName ?? null;
        }
        if (body.items !== undefined) {
            const items = normaliseItems(body.items);
            const itemsWithRates = await (0, documentTotals_1.resolveItemTaxRates)(prisma_1.prisma, items);
            const serverTotals = (0, documentTotals_1.computeDocumentTotals)(itemsWithRates);
            (0, documentTotals_1.warnOnTotalsDivergence)('quotation', id, asNumber(body.grandTotal, asNumber(body.TotalAmount, NaN)), serverTotals.grandTotal);
            const finalTaxable = serverTotals.subTotal;
            const finalDiscount = serverTotals.totalDiscount;
            const finalVat = serverTotals.totalTax;
            const finalTotal = serverTotals.grandTotal;
            const enforcedQ = (0, applyTreatment_1.applyDocumentTreatment)(docTreatment, finalVat, items);
            const enforcedVat = enforcedQ.tax;
            const enforcedItems = enforcedQ.items;
            const enforcedTotal = docTreatment === 'STANDARD' ? finalTotal : finalTaxable + enforcedVat - finalDiscount;
            data.items = enforcedItems;
            data.taxableAmount = toDecimal(finalTaxable);
            data.totalDiscount = toDecimal(finalDiscount);
            data.vat = toDecimal(enforcedVat);
            data.TotalAmount = toDecimal(enforcedTotal);
        }
        data.taxTreatment = docTreatment;
        if (body.currencyCode !== undefined) {
            data.currencyCode = typeof body.currencyCode === 'string' && body.currencyCode ? body.currencyCode : null;
        }
        if (partyUpdate.contactId !== undefined)
            data.contact = partyUpdate.contactId ? { connect: { id: partyUpdate.contactId } } : { disconnect: true };
        if (partyUpdate.billToContactId !== undefined)
            data.billToContact = partyUpdate.billToContactId ? { connect: { id: partyUpdate.billToContactId } } : { disconnect: true };
        if (partyUpdate.customerId !== undefined)
            data.customer = partyUpdate.customerId ? { connect: { id: partyUpdate.customerId } } : { disconnect: true };
        if (partyUpdate.billTo !== undefined)
            data.billToCustomer = partyUpdate.billTo ? { connect: { id: partyUpdate.billTo } } : { disconnect: true };
        const updated = await prisma_1.prisma.quotation.update({
            where: { id },
            data,
        });
        res.status(200).json({ message: 'Quotation updated successfully', data: updated });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('Update quotation error:', err);
        res.status(500).json({ message: 'Error updating quotation', error: err instanceof Error ? err.message : String(err) });
    }
}
async function deleteQuotation(req, res) {
    try {
        const { id } = req.params;
        const existing = await prisma_1.prisma.quotation.findUnique({ where: { id } });
        if (!existing) {
            res.status(404).json({ message: 'Quotation not found' });
            return;
        }
        const updated = await prisma_1.prisma.quotation.update({
            where: { id },
            data: { isDeleted: true },
        });
        res.status(200).json({ message: 'Quotation deleted successfully', data: updated });
    }
    catch (err) {
        console.error('Delete quotation error:', err);
        res.status(500).json({ message: 'Error deleting quotation', error: err instanceof Error ? err.message : String(err) });
    }
}
async function listQuotations(req, res) {
    try {
        const scope = (0, tenantScope_1.tenantScope)(req);
        const { page = '1', limit = '10', status, search = '', customerId, startDate, endDate } = req.query;
        const pageN = Number(page);
        const limitN = Number(limit);
        const skip = (pageN - 1) * limitN;
        const where = { ...scope };
        if (status && VALID_STATUSES.has(status)) {
            where.status = status;
        }
        if (customerId)
            where.customerId = customerId;
        if (startDate || endDate) {
            where.quotationDate = {};
            if (startDate)
                where.quotationDate.gte = new Date(startDate);
            if (endDate)
                where.quotationDate.lte = new Date(endDate);
        }
        if (search) {
            where.OR = [
                { quotationId: { contains: search } },
                { referenceNo: { contains: search } },
                { notes: { contains: search } },
                { customer: { name: { contains: search } } },
            ];
        }
        const baseUrl = buildBaseUrl(req);
        const [total, rows] = await Promise.all([
            prisma_1.prisma.quotation.count({ where }),
            prisma_1.prisma.quotation.findMany({
                where,
                include: {
                    contact: { select: { id: true, firstName: true, lastName: true, organisation: true, email: true, mobile: true } },
                    billToContact: { select: { id: true, firstName: true, lastName: true, organisation: true, email: true, mobile: true } },
                    customer: { select: { id: true, name: true, email: true, phone: true, image: true } },
                    billToCustomer: { select: { id: true, name: true, email: true, phone: true, image: true, billingAddress: true } },
                    signature: { select: { id: true, signatureName: true } },
                    bank: { select: { id: true, accountHoldername: true, bankName: true, branchName: true, accountNumber: true, IFSCCode: true } },
                },
                orderBy: { createdAt: 'desc' },
                skip,
                take: limitN,
            }),
        ]);
        const lastQuotation = await prisma_1.prisma.quotation.findFirst({
            where: { quotationId: { not: null } },
            orderBy: { quotationId: 'desc' },
            select: { quotationId: true },
        });
        let nextQuotationId = 'QT-000001';
        if (lastQuotation?.quotationId) {
            const m = lastQuotation.quotationId.match(/(\D*)(\d+)$/);
            if (m) {
                nextQuotationId = `${m[1]}${String(parseInt(m[2], 10) + 1).padStart(6, '0')}`;
            }
        }
        const formatted = rows.map((quotation) => {
            const contactForDisplay = quotation.contact
                ? {
                    id: quotation.contact.id,
                    name: (0, contactIdentity_1.resolveDisplayName)(quotation.contact),
                    email: quotation.contact.email ?? null,
                    phone: quotation.contact.mobile ?? null,
                    image: '',
                }
                : null;
            const customer = contactForDisplay ?? (quotation.customer
                ? {
                    id: quotation.customer.id,
                    name: quotation.customer.name || '',
                    email: quotation.customer.email || null,
                    phone: quotation.customer.phone || null,
                    image: quotation.customer.image
                        ? `${baseUrl}${quotation.customer.image.replace(/\\/g, '/')}`
                        : '',
                }
                : null);
            const billToContactForDisplay = quotation.billToContact
                ? {
                    id: quotation.billToContact.id,
                    name: (0, contactIdentity_1.resolveDisplayName)(quotation.billToContact),
                    email: quotation.billToContact.email ?? null,
                    phone: quotation.billToContact.mobile ?? null,
                    image: '',
                    billingAddress: null,
                }
                : null;
            const billTo = billToContactForDisplay ?? (quotation.billToCustomer
                ? {
                    id: quotation.billToCustomer.id,
                    name: quotation.billToCustomer.name || '',
                    email: quotation.billToCustomer.email || null,
                    phone: quotation.billToCustomer.phone || null,
                    image: quotation.billToCustomer.image
                        ? `${baseUrl}${quotation.billToCustomer.image.replace(/\\/g, '/')}`
                        : '',
                    billingAddress: quotation.billToCustomer.billingAddress || null,
                }
                : null);
            const bank = quotation.bank
                ? {
                    accountHoldername: quotation.bank.accountHoldername || '',
                    bankName: quotation.bank.bankName || '',
                    branchName: quotation.bank.branchName || '',
                    accountNumber: quotation.bank.accountNumber || '',
                    IFSCCode: quotation.bank.IFSCCode || '',
                }
                : null;
            const signatureImage = quotation.signatureImage
                ? `${baseUrl}${quotation.signatureImage.replace(/\\/g, '/')}`
                : null;
            let signature = null;
            if (quotation.sign_type === 'eSignature') {
                signature = { name: quotation.signatureName || null, image: signatureImage };
            }
            else if (quotation.signature) {
                signature = { id: quotation.signature.id, name: quotation.signature.signatureName || null };
            }
            const itemsCount = Array.isArray(quotation.items) ? quotation.items.length : 0;
            return {
                id: quotation.id,
                quotationId: quotation.quotationId,
                customer,
                quotationDate: formatDateShort(quotation.quotationDate),
                expiryDate: formatDateShort(quotation.expiryDate),
                referenceNo: quotation.referenceNo,
                status: quotation.status,
                paymentTerms: quotation.paymentTerms,
                taxableAmount: quotation.taxableAmount,
                totalDiscount: quotation.totalDiscount,
                vat: quotation.vat,
                TotalAmount: quotation.TotalAmount,
                itemsCount,
                contactId: quotation.contactId ?? null,
                billToContactId: quotation.billToContactId ?? null,
                billFrom: quotation.billFrom,
                billTo,
                bank,
                notes: quotation.notes,
                sign_type: quotation.sign_type,
                signature,
                convert_type: quotation.convert_type,
                invoiceId: quotation.invoiceId ?? null,
                currencyCode: quotation.currencyCode ?? null,
                taxTreatment: quotation.taxTreatment ?? null,
                createdAt: formatDateShort(quotation.createdAt),
                updatedAt: formatDateShort(quotation.updatedAt),
            };
        });
        res.status(200).json({
            success: true,
            message: 'Quotations retrieved successfully',
            data: {
                quotations: formatted,
                nextQuotationId,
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
        console.error('List quotations error:', err);
        res.status(500).json({
            success: false,
            message: 'Error fetching quotations',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function listQuotationsMinimal(req, res) {
    try {
        const scope = (0, tenantScope_1.tenantScope)(req);
        const { search = '' } = req.query;
        const where = { ...scope };
        if (search) {
            where.OR = [
                { quotationId: { contains: search } },
                { referenceNo: { contains: search } },
                { customer: { name: { contains: search } } },
                { contact: { organisation: { contains: search } } },
                { contact: { firstName: { contains: search } } },
                { contact: { lastName: { contains: search } } },
            ];
        }
        const quotations = await prisma_1.prisma.quotation.findMany({
            where,
            select: {
                id: true,
                quotationId: true,
                referenceNo: true,
                quotationDate: true,
                status: true,
                TotalAmount: true,
                contactId: true,
                contact: { select: { id: true, firstName: true, lastName: true, organisation: true } },
                customer: { select: { id: true, name: true } },
            },
            orderBy: { quotationDate: 'desc' },
            take: search ? undefined : 20,
        });
        const formatted = quotations.map((q) => {
            const partyDisplay = q.contact
                ? { id: q.contact.id, name: (0, contactIdentity_1.resolveDisplayName)(q.contact) }
                : q.customer
                    ? { id: q.customer.id, name: q.customer.name }
                    : null;
            return {
                id: q.id,
                quotationId: q.quotationId,
                referenceNo: q.referenceNo,
                quotationDate: q.quotationDate,
                status: q.status,
                totalAmount: q.TotalAmount,
                contactId: q.contactId ?? null,
                customer: partyDisplay,
            };
        });
        res.status(200).json({
            success: true,
            message: search
                ? 'Search results for quotations retrieved successfully'
                : 'Last 20 quotations retrieved successfully',
            data: formatted,
            meta: { count: quotations.length, isSearchResult: Boolean(search) },
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('List minimal quotations error:', err);
        res.status(500).json({
            success: false,
            message: 'Error fetching quotations',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
function formatCustomerSummary(customer, baseUrl) {
    return {
        id: customer.id,
        name: customer.name,
        email: customer.email,
        phone: customer.phone,
        status: customer.status,
        image: customer.image ? `${baseUrl}${customer.image.replace(/\\/g, '/')}` : null,
        billingAddress: customer.billingAddress,
        shippingAddress: customer.shippingAddress,
        createdAt: customer.createdAt,
        updatedAt: customer.updatedAt,
    };
}
async function getAllCustomers(req, res) {
    try {
        const { search = '', status } = req.query;
        const baseUrl = buildBaseUrl(req);
        const where = { isDeleted: false };
        if (status === 'Active' || status === 'Inactive')
            where.status = status;
        if (search) {
            where.OR = [
                { name: { contains: search } },
                { email: { contains: search } },
                { phone: { contains: search } },
            ];
        }
        const customers = await prisma_1.prisma.customer.findMany({
            where,
            orderBy: { name: 'asc' },
        });
        res.status(200).json({
            success: true,
            message: 'Customers fetched successfully',
            data: {
                customers: customers.map((c) => formatCustomerSummary(c, baseUrl)),
                count: customers.length,
            },
        });
    }
    catch (err) {
        console.error('Error fetching customers:', err);
        res.status(500).json({
            success: false,
            message: 'Error fetching customers',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function updateQuotationStatus(req, res) {
    try {
        const { id } = req.params;
        const { status } = req.body;
        if (status !== 'accepted' && status !== 'declined') {
            res.status(400).json({
                success: false,
                message: "Invalid status. Allowed values: 'accepted' or 'declined'.",
            });
            return;
        }
        const existing = await prisma_1.prisma.quotation.findUnique({ where: { id } });
        if (!existing) {
            res.status(404).json({ success: false, message: 'Quotation not found.' });
            return;
        }
        const updated = await prisma_1.prisma.quotation.update({ where: { id }, data: { status } });
        res.status(200).json({
            success: true,
            message: `Quotation has been ${status}.`,
            data: updated,
        });
    }
    catch (err) {
        console.error('Error updating quotation status:', err);
        res.status(500).json({
            success: false,
            message: 'Internal Server Error',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function sendQuotationEmailAndUpdateStatus(req, res) {
    try {
        const { quotationId, to, cc, subject, htmlContent, status, sendAttachment = false, } = req.body;
        if (!quotationId || !to || !subject || !htmlContent || !status) {
            res.status(400).json({ message: 'Required fields missing' });
            return;
        }
        if (status !== 'sent') {
            res.status(400).json({ message: "Invalid status. Allowed values: 'sent'." });
            return;
        }
        const existing = await prisma_1.prisma.quotation.findUnique({ where: { id: quotationId } });
        if (!existing) {
            res.status(404).json({ message: 'Quotation not found' });
            return;
        }
        const terminalOrAdvanced = ['accepted', 'declined', 'expired'];
        const nextStatus = terminalOrAdvanced.includes(existing.status) ? existing.status : 'sent';
        const mailOptions = {
            to,
            cc: cc || undefined,
            subject,
            html: htmlContent,
        };
        if (sendAttachment) {
            const pdfPath = `${process.env.QUOTATION_UPLOAD_PATH || './uploads/quotations'}/${quotationId}.pdf`;
            const fs = await Promise.resolve().then(() => __importStar(require('fs')));
            if (fs.existsSync(pdfPath)) {
                mailOptions.attachments = [
                    {
                        filename: `Quotation-${quotationId}.pdf`,
                        path: pdfPath,
                    },
                ];
            }
            else {
                console.warn(`Quotation PDF not found at ${pdfPath}; sending email without attachment`);
            }
        }
        await mailerModule.sendMail(mailOptions);
        const updated = await prisma_1.prisma.quotation.update({
            where: { id: quotationId },
            data: { status: nextStatus },
        });
        res.status(200).json({
            success: true,
            message: `Quotation email sent successfully`,
            data: updated,
        });
    }
    catch (err) {
        console.error('Failed to send quotation email:', err instanceof Error ? err.message : err);
        if (err.code === 'EMAIL_NOT_CONFIGURED') {
            res.status(422).json({ success: false, message: err.message });
            return;
        }
        res.status(500).json({
            success: false,
            message: 'Failed to send quotation email or update status',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
module.exports = {
    createQuotation,
    getQuotationById,
    updateQuotation,
    deleteQuotation,
    listQuotations,
    listQuotationsMinimal,
    getAllCustomers,
    updateQuotationStatus,
    sendQuotationEmailAndUpdateStatus,
};
module.exports.createQuotation = createQuotation;
module.exports.getQuotationById = getQuotationById;
module.exports.updateQuotation = updateQuotation;
module.exports.deleteQuotation = deleteQuotation;
module.exports.listQuotations = listQuotations;
module.exports.listQuotationsMinimal = listQuotationsMinimal;
module.exports.getAllCustomers = getAllCustomers;
module.exports.updateQuotationStatus = updateQuotationStatus;
module.exports.sendQuotationEmailAndUpdateStatus = sendQuotationEmailAndUpdateStatus;
//# sourceMappingURL=quotationController.js.map