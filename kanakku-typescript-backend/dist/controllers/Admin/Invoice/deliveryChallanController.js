"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createDeliveryChallan = createDeliveryChallan;
exports.updateDeliveryStatus = updateDeliveryStatus;
exports.updateDeliveryChallan = updateDeliveryChallan;
exports.getDeliveryChallans = getDeliveryChallans;
exports.getDeliveryChallanById = getDeliveryChallanById;
exports.deleteDeliveryChallan = deleteDeliveryChallan;
const client_1 = require("@prisma/client");
const express_validator_1 = require("express-validator");
const prisma_1 = require("../../../lib/prisma");
const tenantScope_1 = require("../../../lib/tenantScope");
const contactIdentity_1 = require("../../../lib/contacts/contactIdentity");
const applyTreatment_1 = require("../../../lib/tax/applyTreatment");
const taxTreatment_1 = require("../../../lib/tax/taxTreatment");
async function resolveDefaultCurrencyCode() {
    const defaultCurrency = await prisma_1.prisma.currency.findFirst({
        where: { isDefault: true, isDeleted: false },
        select: { code: true },
    });
    return defaultCurrency?.code ?? null;
}
const VALID_STATUSES = new Set(['PENDING', 'DELIVERED', 'CANCELLED', 'DRAFT']);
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
        tax_group_id: item.tax_group_id ?? undefined,
        amount: asNumber(item.amount, asNumber(item.rate, 0) * asNumber(item.qty, 0)),
        discount_type: item.discount_type ?? 'Fixed',
        discount_value: asNumber(item.discount_value, 0),
    }));
}
async function generateNextChallanNumber(tx) {
    const last = await tx.deliveryChallan.findFirst({
        where: { challanNumber: { not: null } },
        orderBy: { createdAt: 'desc' },
        select: { challanNumber: true },
    });
    let lastNumber = 0;
    if (last?.challanNumber) {
        const match = last.challanNumber.match(/\d+$/);
        if (match)
            lastNumber = parseInt(match[0], 10);
    }
    return `DC-${String(lastNumber + 1).padStart(6, '0')}`;
}
async function createDeliveryChallan(req, res) {
    const errors = (0, express_validator_1.validationResult)(req);
    if (!errors.isEmpty()) {
        res.status(400).json({ errors: errors.array() });
        return;
    }
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const body = req.body;
        const items = normaliseItems(body.items);
        const billFromId = body.billFrom;
        const incomingContactId = typeof body.contactId === 'string' && body.contactId ? body.contactId : null;
        const legacyCustomerId = body.billTo ?? body.customerId ?? null;
        if (!incomingContactId && !legacyCustomerId) {
            res.status(400).json({ success: false, message: 'A contactId or a customer (billTo/customerId) is required.' });
            return;
        }
        let resolvedContactId = incomingContactId;
        let resolvedBillToContactId = incomingContactId;
        let resolvedCustomerId = null;
        let resolvedBillTo = null;
        let contactDefaultTaxTreatment = null;
        const cdb = () => prisma_1.prisma;
        if (incomingContactId) {
            const ownedContact = await cdb().contact.findFirst({
                where: { id: incomingContactId, userId, isDeleted: false },
                select: { id: true, defaultTaxTreatment: true },
            });
            if (!ownedContact) {
                res.status(404).json({ success: false, message: 'Contact not found' });
                return;
            }
            contactDefaultTaxTreatment = ownedContact.defaultTaxTreatment;
        }
        else if (legacyCustomerId) {
            resolvedCustomerId = legacyCustomerId;
            resolvedBillTo = legacyCustomerId;
            const contactRow = await cdb().contact.findFirst({
                where: { legacyCustomerId, userId, isDeleted: false },
                select: { id: true, defaultTaxTreatment: true },
            });
            if (contactRow) {
                resolvedContactId = contactRow.id;
                resolvedBillToContactId = contactRow.id;
                contactDefaultTaxTreatment = contactRow.defaultTaxTreatment;
            }
        }
        const user = await prisma_1.prisma.user.findUnique({ where: { id: userId } });
        if (!user) {
            res.status(404).json({ message: 'User not found' });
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
            (await resolveDefaultCurrencyCode());
        const docTreatment = (0, taxTreatment_1.parseTaxTreatment)(body.taxTreatment) ?? contactDefaultTaxTreatment ?? 'STANDARD';
        const finalTaxable = asNumber(body.subTotal, asNumber(body.taxableAmount, 0));
        const finalDiscount = asNumber(body.totalDiscount, 0);
        const finalVat = asNumber(body.totalTax, asNumber(body.vat, 0));
        const finalTotal = asNumber(body.grandTotal, asNumber(body.totalAmount, 0));
        const enforcedChallan = (0, applyTreatment_1.applyDocumentTreatment)(docTreatment, finalVat, items);
        const enforcedVat = enforcedChallan.tax;
        const enforcedItems = enforcedChallan.items;
        const enforcedTotal = docTreatment === 'STANDARD' ? finalTotal : finalTaxable + enforcedVat - finalDiscount;
        const challan = await prisma_1.prisma.$transaction(async (tx) => {
            const challanNumber = await generateNextChallanNumber(tx);
            return tx.deliveryChallan.create({
                data: {
                    challanNumber,
                    invoiceId: body.invoiceId || null,
                    customerId: resolvedCustomerId,
                    ...(resolvedContactId ? { contactId: resolvedContactId } : {}),
                    ...(resolvedBillToContactId ? { billToContactId: resolvedBillToContactId } : {}),
                    challanDate: safeDate(body.challanDate) ?? new Date(),
                    referenceNo: body.referenceNo ?? '',
                    items: enforcedItems,
                    status,
                    bankId: body.bank || null,
                    taxableAmount: toDecimal(finalTaxable),
                    totalAmount: toDecimal(enforcedTotal),
                    vat: toDecimal(enforcedVat),
                    totalDiscount: toDecimal(finalDiscount),
                    roundOff: Boolean(body.roundOff),
                    notes: body.notes ?? '',
                    termsAndCondition: body.termsAndCondition ?? '',
                    sign_type: signType,
                    signatureName: signType === 'eSignature' ? (body.signatureName ?? null) : null,
                    signatureImage,
                    signatureId,
                    receivedBy: body.receivedBy ?? '',
                    userId,
                    billFrom: billFromId,
                    billTo: resolvedBillTo,
                    taxTreatment: docTreatment,
                    ...(docCurrencyCode ? { currencyCode: docCurrencyCode } : {}),
                },
            });
        });
        res.status(201).json({ message: 'Delivery challan created successfully', data: challan });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('Create delivery challan error:', err);
        res.status(500).json({
            message: 'Error creating delivery challan',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function updateDeliveryStatus(req, res) {
    const errors = (0, express_validator_1.validationResult)(req);
    if (!errors.isEmpty()) {
        res.status(400).json({ errors: errors.array() });
        return;
    }
    try {
        const { id } = req.params;
        const { status, receivedBy, receivedDate } = req.body;
        const existing = await prisma_1.prisma.deliveryChallan.findUnique({ where: { id } });
        if (!existing) {
            res.status(404).json({ message: 'Delivery challan not found' });
            return;
        }
        const next = (status ?? '').toUpperCase();
        if (!VALID_STATUSES.has(next)) {
            res.status(400).json({ message: `Invalid status: ${status}` });
            return;
        }
        const data = { status: next };
        if (next === 'DELIVERED') {
            data.receivedBy = receivedBy ?? '';
            data.receivedDate = safeDate(receivedDate) ?? new Date();
        }
        else if (next === 'CANCELLED') {
            data.receivedBy = '';
            data.receivedDate = null;
        }
        const updated = await prisma_1.prisma.deliveryChallan.update({ where: { id }, data });
        res.status(200).json({ message: 'Delivery status updated successfully', data: updated });
    }
    catch (err) {
        console.error('Update delivery status error:', err);
        res.status(500).json({
            message: 'Error updating delivery status',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function updateDeliveryChallan(req, res) {
    const errors = (0, express_validator_1.validationResult)(req);
    if (!errors.isEmpty()) {
        res.status(400).json({ errors: errors.array() });
        return;
    }
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const body = req.body;
        const existing = await prisma_1.prisma.deliveryChallan.findUnique({ where: { id } });
        if (!existing) {
            res.status(404).json({ message: 'Delivery challan not found' });
            return;
        }
        const cdbDC = () => prisma_1.prisma;
        const dcContactId = existing.contactId;
        let dcContactDefaultTreatment = null;
        if (dcContactId) {
            const contactRow = (await cdbDC().contact.findFirst({
                where: { id: dcContactId, userId, isDeleted: false },
                select: { defaultTaxTreatment: true },
            }));
            if (contactRow)
                dcContactDefaultTreatment = contactRow.defaultTaxTreatment;
        }
        const docTreatment = (0, taxTreatment_1.parseTaxTreatment)(body.taxTreatment) ??
            existing.taxTreatment ??
            dcContactDefaultTreatment ??
            'STANDARD';
        let signatureImage = existing.signatureImage;
        let signatureId = existing.signatureId;
        if (body.sign_type === 'eSignature' && req.file) {
            signatureImage = req.file.path;
            signatureId = null;
        }
        else if (body.sign_type === 'digitalSignature' && body.signatureId) {
            signatureId = body.signatureId;
            signatureImage = null;
        }
        const data = {};
        if (body.invoiceId !== undefined) {
            if (body.invoiceId)
                data.invoice = { connect: { id: body.invoiceId } };
            else
                data.invoice = { disconnect: true };
        }
        const partyUpdate = {};
        {
            const incomingContactId = typeof body.contactId === 'string' && body.contactId ? body.contactId : null;
            const incomingBillToContactId = typeof body.billToContactId === 'string' && body.billToContactId ? body.billToContactId : null;
            const incomingLegacyCustomerId = (typeof body.billTo === 'string' && body.billTo ? body.billTo : null) ??
                (typeof body.customerId === 'string' && body.customerId ? body.customerId : null);
            if (incomingContactId) {
                const ownedContact = (await cdbDC().contact.findFirst({
                    where: { id: incomingContactId, userId, isDeleted: false },
                    select: { id: true },
                }));
                if (!ownedContact) {
                    res.status(404).json({ success: false, message: 'Contact not found' });
                    return;
                }
                const billToContactId = incomingBillToContactId ?? incomingContactId;
                if (incomingBillToContactId && incomingBillToContactId !== incomingContactId) {
                    const ownedBillTo = (await cdbDC().contact.findFirst({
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
                const contactRow = (await cdbDC().contact.findFirst({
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
                    const ownedCustomer = (await cdbDC().customer.findFirst({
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
        if (body.billFrom !== undefined)
            data.billFromUser = { connect: { id: body.billFrom } };
        if (body.challanDate !== undefined)
            data.challanDate = safeDate(body.challanDate) ?? existing.challanDate;
        if (body.referenceNo !== undefined)
            data.referenceNo = body.referenceNo ?? '';
        {
            const haveItems = body.items !== undefined;
            const haveVat = body.totalTax !== undefined || body.vat !== undefined;
            const haveTotal = body.grandTotal !== undefined || body.totalAmount !== undefined;
            const haveTaxable = body.subTotal !== undefined || body.taxableAmount !== undefined;
            const items = haveItems ? normaliseItems(body.items) : null;
            const suppliedVat = haveVat
                ? asNumber(body.totalTax, asNumber(body.vat, Number(existing.vat ?? 0)))
                : Number(existing.vat ?? 0);
            const suppliedTotal = haveTotal
                ? asNumber(body.grandTotal, asNumber(body.totalAmount, Number(existing.totalAmount ?? 0)))
                : Number(existing.totalAmount ?? 0);
            const suppliedTaxable = haveTaxable
                ? asNumber(body.subTotal, asNumber(body.taxableAmount, Number(existing.taxableAmount ?? 0)))
                : Number(existing.taxableAmount ?? 0);
            const suppliedDiscount = body.totalDiscount !== undefined
                ? asNumber(body.totalDiscount, Number(existing.totalDiscount ?? 0))
                : Number(existing.totalDiscount ?? 0);
            const effectiveItems = items ?? existing.items ?? [];
            const enforcedDC = (0, applyTreatment_1.applyDocumentTreatment)(docTreatment, suppliedVat, effectiveItems);
            const enforcedVat = enforcedDC.tax;
            const enforcedTotal = docTreatment === 'STANDARD' ? suppliedTotal : suppliedTaxable + enforcedVat - suppliedDiscount;
            if (haveItems)
                data.items = enforcedDC.items;
            if (haveTaxable)
                data.taxableAmount = toDecimal(suppliedTaxable);
            if (haveVat || docTreatment !== 'STANDARD')
                data.vat = toDecimal(enforcedVat);
            if (haveTotal || docTreatment !== 'STANDARD')
                data.totalAmount = toDecimal(enforcedTotal);
            if (body.totalDiscount !== undefined)
                data.totalDiscount = toDecimal(suppliedDiscount);
        }
        if (body.status !== undefined) {
            const next = body.status;
            if (VALID_STATUSES.has(next))
                data.status = next;
        }
        if (body.bank !== undefined) {
            if (body.bank)
                data.bank = { connect: { id: body.bank } };
            else
                data.bank = { disconnect: true };
        }
        if (body.roundOff !== undefined)
            data.roundOff = Boolean(body.roundOff);
        if (body.notes !== undefined)
            data.notes = body.notes ?? '';
        if (body.termsAndCondition !== undefined)
            data.termsAndCondition = body.termsAndCondition ?? '';
        if (body.sign_type !== undefined)
            data.sign_type = body.sign_type;
        data.signatureName = body.sign_type === 'eSignature' ? (body.signatureName ?? null) : null;
        data.signatureImage = signatureImage;
        if (signatureId)
            data.signature = { connect: { id: signatureId } };
        else if (body.sign_type === 'eSignature')
            data.signature = { disconnect: true };
        if (body.receivedBy !== undefined)
            data.receivedBy = body.receivedBy ?? '';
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
        const updated = await prisma_1.prisma.deliveryChallan.update({
            where: { id },
            data,
        });
        res.status(200).json({ message: 'Delivery challan updated successfully', data: updated });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('Update delivery challan error:', err);
        res.status(500).json({
            message: 'Error updating delivery challan',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function getDeliveryChallans(req, res) {
    try {
        const { page = '1', limit = '10', status, search = '', customerId, startDate, endDate } = req.query;
        const pageN = Number(page);
        const limitN = Number(limit);
        const skip = (pageN - 1) * limitN;
        const where = { isDeleted: false };
        if (status && VALID_STATUSES.has(status))
            where.status = status;
        if (customerId)
            where.customerId = customerId;
        if (startDate || endDate) {
            where.challanDate = {};
            if (startDate)
                where.challanDate.gte = new Date(startDate);
            if (endDate)
                where.challanDate.lte = new Date(endDate);
        }
        if (search) {
            where.OR = [
                { challanNumber: { contains: search } },
                { notes: { contains: search } },
                { referenceNo: { contains: search } },
                { customer: { name: { contains: search } } },
            ];
        }
        const baseUrl = buildBaseUrl(req);
        const contactSelect = { select: { id: true, firstName: true, lastName: true, organisation: true, email: true, mobile: true } };
        const [total, rows] = await Promise.all([
            prisma_1.prisma.deliveryChallan.count({ where }),
            prisma_1.prisma.deliveryChallan.findMany({
                where,
                include: {
                    customer: { select: { id: true, name: true, email: true, phone: true, image: true, billingAddress: true } },
                    billFromUser: { select: { id: true, firstName: true, lastName: true, email: true, phone: true, profileImage: true, address: true } },
                    billToCustomer: { select: { id: true, name: true, email: true, phone: true, billingAddress: true, shippingAddress: true, image: true } },
                    contact: contactSelect,
                    billToContact: contactSelect,
                    invoice: { select: { id: true, invoiceNumber: true, invoiceDate: true, TotalAmount: true, status: true } },
                },
                orderBy: { createdAt: 'desc' },
                skip,
                take: limitN,
            }),
        ]);
        const formatted = rows.map((challan) => {
            const contactForDisplay = challan.contact
                ? {
                    id: challan.contact.id,
                    name: (0, contactIdentity_1.resolveDisplayName)(challan.contact),
                    email: challan.contact.email ?? null,
                    phone: challan.contact.mobile ?? null,
                    image: '',
                    billingAddress: null,
                }
                : null;
            const customer = contactForDisplay ?? (challan.customer
                ? {
                    id: challan.customer.id,
                    name: challan.customer.name || '',
                    email: challan.customer.email || null,
                    phone: challan.customer.phone || null,
                    billingAddress: challan.customer.billingAddress || null,
                    image: challan.customer.image ? `${baseUrl}${challan.customer.image.replace(/\\/g, '/')}` : '',
                }
                : null);
            const billFrom = challan.billFromUser
                ? {
                    id: challan.billFromUser.id,
                    name: `${challan.billFromUser.firstName || ''} ${challan.billFromUser.lastName || ''}`.trim(),
                    email: challan.billFromUser.email || null,
                    phone: challan.billFromUser.phone || null,
                    address: challan.billFromUser.address || null,
                    image: challan.billFromUser.profileImage ? `${baseUrl}${challan.billFromUser.profileImage.replace(/\\/g, '/')}` : '',
                }
                : null;
            const billToContactForDisplay = challan.billToContact
                ? {
                    id: challan.billToContact.id,
                    name: (0, contactIdentity_1.resolveDisplayName)(challan.billToContact),
                    email: challan.billToContact.email ?? null,
                    phone: challan.billToContact.mobile ?? null,
                    image: '',
                    billingAddress: null,
                }
                : null;
            const billTo = billToContactForDisplay ?? (challan.billToCustomer
                ? {
                    id: challan.billToCustomer.id,
                    name: challan.billToCustomer.name || '',
                    email: challan.billToCustomer.email || null,
                    phone: challan.billToCustomer.phone || null,
                    billingAddress: challan.billToCustomer.billingAddress || null,
                    shippingAddress: challan.billToCustomer.shippingAddress || null,
                    image: challan.billToCustomer.image ? `${baseUrl}${challan.billToCustomer.image.replace(/\\/g, '/')}` : '',
                }
                : null);
            const invoice = challan.invoice
                ? {
                    id: challan.invoice.id,
                    invoiceNumber: challan.invoice.invoiceNumber,
                    invoiceDate: formatDateShort(challan.invoice.invoiceDate),
                    totalAmount: challan.invoice.TotalAmount,
                    status: challan.invoice.status,
                }
                : null;
            const itemsCount = Array.isArray(challan.items) ? challan.items.length : 0;
            return {
                id: challan.id,
                challanNumber: challan.challanNumber,
                referenceNo: challan.referenceNo,
                challanDate: challan.challanDate,
                status: challan.status,
                notes: challan.notes,
                taxableAmount: challan.taxableAmount,
                totalDiscount: challan.totalDiscount,
                vat: challan.vat,
                totalAmount: challan.totalAmount,
                items: challan.items,
                itemsCount,
                contactId: challan.contactId ?? null,
                customer,
                billFrom,
                billTo,
                invoice,
                currencyCode: challan.currencyCode ?? null,
                taxTreatment: challan.taxTreatment ?? null,
                createdAt: challan.createdAt,
                updatedAt: challan.updatedAt,
            };
        });
        res.status(200).json({
            success: true,
            message: 'Delivery challans retrieved successfully',
            data: {
                deliveryChallans: formatted,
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
        console.error('Get delivery challans error:', err);
        res.status(500).json({
            success: false,
            message: 'Error fetching delivery challans',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function getDeliveryChallanById(req, res) {
    try {
        const { id } = req.params;
        const baseUrl = buildBaseUrl(req);
        const contactSelectById = { select: { id: true, firstName: true, lastName: true, organisation: true, email: true, mobile: true } };
        const challan = await prisma_1.prisma.deliveryChallan.findUnique({
            where: { id },
            include: {
                customer: { select: { id: true, name: true, email: true, phone: true, billingAddress: true, shippingAddress: true, image: true } },
                billFromUser: { select: { id: true, firstName: true, lastName: true, email: true, phone: true, profileImage: true, address: true } },
                billToCustomer: { select: { id: true, name: true, email: true, phone: true, billingAddress: true, shippingAddress: true, image: true } },
                contact: contactSelectById,
                billToContact: contactSelectById,
                invoice: { select: { id: true, invoiceNumber: true, invoiceDate: true, TotalAmount: true, status: true } },
                bank: { select: { id: true, accountHoldername: true, bankName: true, branchName: true, accountNumber: true, IFSCCode: true } },
                signature: { select: { id: true, signatureName: true, signatureImage: true, createdAt: true } },
            },
        });
        if (!challan || challan.isDeleted) {
            res.status(404).json({ success: false, message: 'Delivery challan not found' });
            return;
        }
        const customerForDisplay = challan.contact
            ? {
                id: challan.contact.id,
                name: (0, contactIdentity_1.resolveDisplayName)(challan.contact),
                email: challan.contact.email ?? null,
                phone: challan.contact.mobile ?? null,
                image: '',
                billingAddress: null,
                shippingAddress: null,
            }
            : challan.customer ?? null;
        const billToForDisplay = challan.billToContact
            ? {
                id: challan.billToContact.id,
                name: (0, contactIdentity_1.resolveDisplayName)(challan.billToContact),
                email: challan.billToContact.email ?? null,
                phone: challan.billToContact.mobile ?? null,
                image: '',
                billingAddress: null,
                shippingAddress: null,
            }
            : challan.billToCustomer ?? null;
        let signature = null;
        if (challan.sign_type === 'eSignature') {
            signature = {
                name: challan.signatureName || null,
                image: challan.signatureImage ? `${baseUrl}${challan.signatureImage.replace(/\\/g, '/')}` : null,
            };
        }
        else if (challan.sign_type === 'digitalSignature' && challan.signature) {
            signature = {
                id: challan.signature.id,
                name: challan.signature.signatureName || null,
                image: challan.signature.signatureImage ? `${baseUrl}${challan.signature.signatureImage.replace(/\\/g, '/')}` : null,
                createdAt: formatDateShort(challan.signature.createdAt),
            };
        }
        res.status(200).json({
            success: true,
            message: 'Delivery challan retrieved successfully',
            data: {
                id: challan.id,
                challanNumber: challan.challanNumber,
                referenceNo: challan.referenceNo,
                challanDate: formatDateShort(challan.challanDate),
                status: challan.status,
                notes: challan.notes || '',
                termsAndCondition: challan.termsAndCondition || '',
                items: challan.items || [],
                itemsCount: Array.isArray(challan.items) ? challan.items.length : 0,
                contactId: challan.contactId ?? null,
                customer: customerForDisplay,
                billFrom: challan.billFromUser,
                billTo: billToForDisplay,
                invoice: challan.invoice,
                bank: challan.bank,
                sign_type: challan.sign_type,
                signature,
                taxableAmount: challan.taxableAmount,
                totalAmount: challan.totalAmount,
                totalDiscount: challan.totalDiscount,
                vat: challan.vat || '',
                currencyCode: challan.currencyCode ?? null,
                taxTreatment: challan.taxTreatment ?? null,
                createdAt: challan.createdAt,
                updatedAt: challan.updatedAt,
            },
        });
    }
    catch (err) {
        console.error('Get delivery challan error:', err);
        res.status(500).json({
            success: false,
            message: 'Error fetching delivery challan details',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function deleteDeliveryChallan(req, res) {
    try {
        const { id } = req.params;
        const existing = await prisma_1.prisma.deliveryChallan.findUnique({ where: { id } });
        if (!existing || existing.isDeleted) {
            res.status(404).json({ message: 'Delivery challan not found' });
            return;
        }
        await prisma_1.prisma.deliveryChallan.update({ where: { id }, data: { isDeleted: true } });
        res.status(200).json({ message: 'Delivery challan deleted successfully' });
    }
    catch (err) {
        console.error('Delete delivery challan error:', err);
        res.status(500).json({
            message: 'Error deleting delivery challan',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
module.exports = {
    createDeliveryChallan,
    updateDeliveryStatus,
    updateDeliveryChallan,
    getDeliveryChallans,
    getDeliveryChallanById,
    deleteDeliveryChallan,
};
module.exports.createDeliveryChallan = createDeliveryChallan;
module.exports.updateDeliveryStatus = updateDeliveryStatus;
module.exports.updateDeliveryChallan = updateDeliveryChallan;
module.exports.getDeliveryChallans = getDeliveryChallans;
module.exports.getDeliveryChallanById = getDeliveryChallanById;
module.exports.deleteDeliveryChallan = deleteDeliveryChallan;
//# sourceMappingURL=deliveryChallanController.js.map