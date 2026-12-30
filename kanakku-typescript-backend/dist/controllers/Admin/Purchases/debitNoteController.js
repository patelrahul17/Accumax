"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.validateReturnQuantities = validateReturnQuantities;
exports.createDebitNote = createDebitNote;
exports.getAllDebitNotes = getAllDebitNotes;
exports.getDebitNoteById = getDebitNoteById;
exports.updateDebitNoteStatus = updateDebitNoteStatus;
exports.deleteDebitNote = deleteDebitNote;
const client_1 = require("@prisma/client");
const express_validator_1 = require("express-validator");
const prisma_1 = require("../../../lib/prisma");
const tenantScope_1 = require("../../../lib/tenantScope");
const documentNumbering_1 = require("../../../lib/documentNumbering");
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
const httpErrors_1 = require("../../../lib/httpErrors");
const ledgerPosting_1 = require("../../../lib/ledger/ledgerPosting");
const stockAdjust_1 = require("../../../lib/inventory/stockAdjust");
const mailerModule = require('../../../utils/mailer');
const VALID_STATUSES = new Set([
    'new',
    'pending',
    'completed',
    'cancelled',
    'partially_paid',
    'paid',
]);
const VALID_SIGN_TYPES = new Set(['none', 'digitalSignature', 'eSignature']);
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
    return raw.map((item) => {
        const quantity = asNumber(item.qty ?? item.quantity, 0);
        const rate = asNumber(item.rate, 0);
        return {
            productId: item.id ?? item.productId,
            name: item.name ?? '',
            unit: item.unit ?? '',
            quantity,
            rate,
            discount: asNumber(item.discount, 0),
            tax: asNumber(item.tax, 0),
            tax_group_id: item.tax_group_id,
            discount_type: item.discount_type,
            discount_value: asNumber(item.discount_value, 0),
            amount: asNumber(item.amount, rate * quantity),
            reason: item.reason,
        };
    });
}
function validateReturnQuantities(items, purchasedQtyByProduct) {
    for (const item of items) {
        const pid = item.productId;
        if (!pid || !item.quantity)
            continue;
        const purchasedQty = purchasedQtyByProduct.get(pid);
        if (purchasedQty === undefined) {
            return { ok: false, message: `Item ${item.name || pid} is not part of the source purchase` };
        }
        if (item.quantity > purchasedQty) {
            return {
                ok: false,
                message: `Returned quantity (${item.quantity}) exceeds purchased quantity (${purchasedQty}) for item ${item.name || pid}`,
            };
        }
    }
    return { ok: true };
}
function generateNextDebitNoteNumber(tx, userId) {
    return (0, documentNumbering_1.nextDocumentNumber)({
        model: tx.debitNote,
        field: 'debitNoteId',
        prefix: 'DN-',
        tenantWhere: { userId },
    });
}
async function createDebitNote(req, res) {
    const errors = (0, express_validator_1.validationResult)(req);
    if (!errors.isEmpty()) {
        res.status(400).json({ errors: errors.array() });
        return;
    }
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const body = req.body;
        const purchaseId = body.purchaseId;
        const billFromId = body.billFrom;
        const billToId = body.billTo;
        const incomingBillToContactId = typeof body.billToContactId === 'string' && body.billToContactId ? body.billToContactId : null;
        const createdById = body.createdBy || userId;
        const purchase = await prisma_1.prisma.purchase.findFirst({
            where: { id: purchaseId, userId },
            select: { id: true, supplierId: true, contactId: true, items: true },
        });
        if (!purchase) {
            res.status(404).json({ message: 'Purchase not found' });
            return;
        }
        const purchasedQtyByProduct = new Map();
        {
            const purchaseItems = Array.isArray(purchase.items)
                ? purchase.items
                : [];
            for (const pItem of purchaseItems) {
                const pid = pItem.productId ?? pItem.id;
                if (!pid)
                    continue;
                const pQty = asNumber(pItem.qty ?? pItem.quantity, 0);
                purchasedQtyByProduct.set(pid, (purchasedQtyByProduct.get(pid) ?? 0) + pQty);
            }
        }
        let resolvedVendorContactId = null;
        let supplierConnect;
        let contactDefaultTaxTreatment = null;
        if (purchase.contactId) {
            resolvedVendorContactId = purchase.contactId;
            const contactRow = await prisma_1.prisma.contact.findFirst({
                where: { id: purchase.contactId, userId, isDeleted: false },
                select: { defaultTaxTreatment: true },
            });
            if (contactRow) {
                contactDefaultTaxTreatment = contactRow.defaultTaxTreatment;
            }
        }
        else if (purchase.supplierId) {
            const supplier = await prisma_1.prisma.supplier.findFirst({
                where: { id: purchase.supplierId, isDeleted: false },
            });
            if (!supplier) {
                res.status(422).json({ message: 'Invalid supplier ID from purchase' });
                return;
            }
            supplierConnect = { connect: { id: purchase.supplierId } };
            const contactRow = await prisma_1.prisma.contact.findFirst({
                where: { legacySupplierId: purchase.supplierId, userId, isDeleted: false },
                select: { id: true, defaultTaxTreatment: true },
            });
            if (contactRow) {
                resolvedVendorContactId = contactRow.id;
                contactDefaultTaxTreatment = contactRow.defaultTaxTreatment;
            }
        }
        else {
            res.status(422).json({ message: 'No vendor party found on purchase' });
            return;
        }
        const billFromUser = await prisma_1.prisma.user.findUnique({ where: { id: billFromId } });
        if (!billFromUser) {
            res.status(422).json({ message: 'Invalid bill from user ID' });
            return;
        }
        let resolvedBillToContactId = incomingBillToContactId;
        let resolvedBillToSupplierId = null;
        let billToSupplier = null;
        if (incomingBillToContactId) {
            const ownedContact = await prisma_1.prisma.contact.findFirst({
                where: { id: incomingBillToContactId, userId, isDeleted: false },
                select: { id: true },
            });
            if (!ownedContact) {
                res.status(404).json({ success: false, message: 'Bill-to contact not found' });
                return;
            }
        }
        else if (billToId) {
            resolvedBillToSupplierId = billToId;
            billToSupplier = await prisma_1.prisma.supplier.findFirst({
                where: { id: billToId, isDeleted: false },
            });
            if (!billToSupplier) {
                res.status(422).json({ message: 'Invalid bill to supplier ID' });
                return;
            }
            const contactRow = await prisma_1.prisma.contact.findFirst({
                where: { legacySupplierId: billToId, userId, isDeleted: false },
                select: { id: true },
            });
            if (contactRow) {
                resolvedBillToContactId = contactRow.id;
            }
        }
        const signType = (body.sign_type ?? 'none');
        if (!VALID_SIGN_TYPES.has(signType)) {
            res.status(400).json({ message: 'Invalid signature type' });
            return;
        }
        if (signType === 'eSignature') {
            if (!req.file) {
                res.status(400).json({ message: 'Signature image is required for eSignature' });
                return;
            }
            if (!body.signatureName) {
                res.status(400).json({ message: 'Signature name is required for eSignature' });
                return;
            }
        }
        const status = (body.status ?? 'new');
        if (!VALID_STATUSES.has(status)) {
            res.status(400).json({ message: 'Invalid status' });
            return;
        }
        const items = normaliseItems(body.items);
        const qtyCheck = validateReturnQuantities(items, purchasedQtyByProduct);
        if (!qtyCheck.ok) {
            res.status(422).json({ message: qtyCheck.message });
            return;
        }
        const itemsWithRates = await (0, documentTotals_1.resolveItemTaxRates)(prisma_1.prisma, items);
        const serverTotals = (0, documentTotals_1.computeDocumentTotals)(itemsWithRates);
        const paidAmount = asNumber(body.paidAmount, 0);
        (0, documentTotals_1.warnOnTotalsDivergence)('debitNote', 'new', asNumber(body.grandTotal, NaN), serverTotals.grandTotal);
        const finalTaxable = serverTotals.subTotal;
        const finalDiscount = serverTotals.totalDiscount;
        const finalTax = serverTotals.totalTax;
        const finalTotal = serverTotals.grandTotal;
        const docCurrencyCode = (typeof body.currencyCode === 'string' && body.currencyCode ? body.currencyCode : null) ??
            (await resolveDefaultCurrencyCode());
        const docTreatment = (0, taxTreatment_1.parseTaxTreatment)(body.taxTreatment) ?? contactDefaultTaxTreatment ?? 'STANDARD';
        const enforcedDN = (0, applyTreatment_1.applyDocumentTreatment)(docTreatment, finalTax, items);
        const enforcedTax = enforcedDN.tax;
        const enforcedItems = enforcedDN.items;
        const enforcedTotal = docTreatment === 'STANDARD' ? finalTotal : finalTaxable + enforcedTax - finalDiscount;
        const signatureImage = signType === 'eSignature' && req.file ? req.file.path : null;
        const signatureName = signType === 'eSignature' ? (body.signatureName ?? null) : null;
        const signatureId = body.signatureId || null;
        const debitNote = await (0, documentNumbering_1.withDocumentNumberRetry)('debitNoteId', () => prisma_1.prisma.$transaction(async (tx) => {
            const debitNoteNumber = await generateNextDebitNoteNumber(tx, userId);
            const debitNoteDate = safeDate(body.debitNoteDate) ?? new Date();
            const created = await tx.debitNote.create({
                data: {
                    debitNoteId: debitNoteNumber,
                    purchase: { connect: { id: purchaseId } },
                    ...(supplierConnect ? { supplier: supplierConnect } : {}),
                    ...(resolvedVendorContactId ? { contact: { connect: { id: resolvedVendorContactId } } } : {}),
                    debitNoteDate,
                    dueDate: debitNoteDate,
                    referenceNo: body.referenceNo ?? '',
                    items: enforcedItems,
                    status,
                    paymentMode: body.paymentMode
                        ? { connect: { id: body.paymentMode } }
                        : undefined,
                    taxableAmount: toDecimal(finalTaxable),
                    totalDiscount: toDecimal(finalDiscount),
                    totalTax: toDecimal(enforcedTax),
                    totalAmount: toDecimal(enforcedTotal),
                    paidAmount: toDecimal(paidAmount),
                    balanceAmount: toDecimal(0),
                    bank: body.bank ? { connect: { id: body.bank } } : undefined,
                    notes: body.notes ?? '',
                    termsAndCondition: body.termsAndCondition ?? '',
                    sign_type: signType,
                    signature: signatureId ? { connect: { id: signatureId } } : undefined,
                    signatureImage,
                    signatureName,
                    checkNumber: body.checkNumber || null,
                    user: { connect: { id: userId } },
                    createdByUser: { connect: { id: createdById } },
                    billFromUser: { connect: { id: billFromId } },
                    ...(resolvedBillToSupplierId ? { billToSupplier: { connect: { id: resolvedBillToSupplierId } } } : {}),
                    ...(resolvedBillToContactId ? { billToContact: { connect: { id: resolvedBillToContactId } } } : {}),
                    taxTreatment: docTreatment,
                    ...(docCurrencyCode ? { currencyCode: docCurrencyCode } : {}),
                },
            });
            const stockAndGlActive = status !== 'new' && status !== 'cancelled';
            if (stockAndGlActive) {
                for (const item of items) {
                    const productId = item.productId;
                    if (!productId || !item.quantity)
                        continue;
                    const product = await tx.product.findUnique({
                        where: { id: productId },
                        select: { item_type: true },
                    });
                    if (product?.item_type === 'Service')
                        continue;
                    await (0, stockAdjust_1.applyStockAdjustment)(tx, {
                        productId,
                        userId: (0, tenantScope_1.requireUserId)(req),
                        qtyDelta: -item.quantity,
                        type: 'stock_out',
                        referenceType: 'purchase_return',
                        referenceId: created.id,
                    });
                }
            }
            if (stockAndGlActive) {
                const total = String(created.totalAmount);
                const tax = String(created.totalTax ?? 0);
                let inventoryNet = new client_1.Prisma.Decimal(0);
                for (const item of items) {
                    const productId = item.productId;
                    if (!productId)
                        continue;
                    const product = await tx.product.findUnique({
                        where: { id: productId },
                        select: { item_type: true },
                    });
                    if (product && product.item_type !== 'Service') {
                        inventoryNet = inventoryNet.plus(new client_1.Prisma.Decimal(asNumber(item.amount, 0)));
                    }
                }
                const totalDec = new client_1.Prisma.Decimal(String(created.totalAmount ?? 0));
                const taxDec = new client_1.Prisma.Decimal(String(created.totalTax ?? 0));
                const maxNet = totalDec.minus(taxDec);
                const clampedInv = inventoryNet.greaterThan(maxNet) ? maxNet : inventoryNet;
                const expenseNet = maxNet.minus(clampedInv);
                await (0, ledgerPosting_1.postDebitNoteIssued)(tx, {
                    userId,
                    debitNoteId: created.id,
                    date: created.debitNoteDate ?? new Date(),
                    total,
                    tax,
                    inventoryNet: clampedInv.toString(),
                    expenseNet: expenseNet.toString(),
                });
            }
            return created;
        }));
        res.status(201).json({
            message: 'Debit note created successfully',
            data: { debitNote },
        });
        if (billToSupplier?.supplier_email && process.env.SMTP_EMAIL && process.env.SMTP_PASSWORD) {
            try {
                const toName = billToSupplier?.supplier_name ?? '';
                await mailerModule.sendMail({
                    to: billToSupplier.supplier_email,
                    subject: 'New Debit Note Created',
                    html: `
            <h3>Hello ${toName},</h3>
            <p>A new debit note has been created for you.</p>
            <p><strong>Reference No:</strong> ${debitNote.referenceNo ?? ''}</p>
            <p><strong>Total Amount:</strong> ${debitNote.totalAmount}</p>
            <p>Debit Note Date: ${new Date(debitNote.debitNoteDate).toLocaleDateString()}</p>
            <br>
            <p>Best Regards,<br>Your Company</p>
          `,
                });
            }
            catch (emailErr) {
                console.error('Failed to send debit note email:', emailErr instanceof Error ? emailErr.message : emailErr);
            }
        }
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        if ((0, httpErrors_1.handleLedgerError)(res, err))
            return;
        if ((0, documentNumbering_1.handleNumberConflict)(res, err, 'debitNoteId'))
            return;
        console.error('Create debit note error:', err);
        res.status(500).json({
            message: 'Error creating debit note',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function getAllDebitNotes(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { page = '1', limit = '10', status, startDate, endDate, search = '', } = req.query;
        const pageN = Number(page);
        const limitN = Number(limit);
        const skip = (pageN - 1) * limitN;
        const where = { userId, isDeleted: false };
        if (status && VALID_STATUSES.has(status)) {
            where.status = status;
        }
        if (startDate || endDate) {
            where.debitNoteDate = {};
            if (startDate)
                where.debitNoteDate.gte = new Date(startDate);
            if (endDate)
                where.debitNoteDate.lte = new Date(endDate);
        }
        if (search) {
            where.OR = [
                { debitNoteId: { contains: search } },
                { referenceNo: { contains: search } },
                { notes: { contains: search } },
                { signatureName: { contains: search } },
            ];
        }
        const [total, rows] = await Promise.all([
            prisma_1.prisma.debitNote.count({ where }),
            prisma_1.prisma.debitNote.findMany({
                where,
                include: {
                    supplier: {
                        select: {
                            id: true,
                            supplier_name: true,
                            supplier_email: true,
                            supplier_phone: true,
                            profileImage: true,
                        },
                    },
                    contact: {
                        select: {
                            id: true,
                            firstName: true,
                            lastName: true,
                            organisation: true,
                            email: true,
                            mobile: true,
                        },
                    },
                    purchase: { select: { id: true, purchaseId: true, purchaseDate: true, totalAmount: true } },
                    createdByUser: { select: { id: true, firstName: true, lastName: true, profileImage: true } },
                    approvedByUser: { select: { id: true, firstName: true, lastName: true, profileImage: true } },
                    paymentMode: { select: { id: true, name: true, slug: true, status: true } },
                },
                orderBy: { debitNoteDate: 'desc' },
                skip,
                take: limitN,
            }),
        ]);
        const baseUrl = process.env.BASE_URL || '';
        const formattedDebitNotes = rows.map((note) => {
            const vendor = note.contact
                ? {
                    id: note.contact.id,
                    name: (0, contactIdentity_1.resolveDisplayName)(note.contact),
                    email: note.contact.email ?? null,
                    phone: note.contact.mobile ?? null,
                    profileImage: '',
                }
                : note.supplier
                    ? {
                        id: note.supplier.id,
                        name: note.supplier.supplier_name,
                        email: note.supplier.supplier_email || null,
                        phone: note.supplier.supplier_phone || null,
                        profileImage: note.supplier.profileImage ? `${baseUrl}/${note.supplier.profileImage}` : '',
                    }
                    : null;
            const purchase = note.purchase
                ? {
                    id: note.purchase.id,
                    purchaseId: note.purchase.purchaseId || null,
                    purchaseDate: formatDateShort(note.purchase.purchaseDate),
                    totalAmount: Number(note.purchase.totalAmount) || 0,
                }
                : null;
            const createdBy = note.createdByUser
                ? {
                    id: note.createdByUser.id,
                    name: `${note.createdByUser.firstName || ''} ${note.createdByUser.lastName || ''}`.trim(),
                    profileImage: note.createdByUser.profileImage ? `${baseUrl}${note.createdByUser.profileImage}` : null,
                }
                : null;
            const approvedBy = note.approvedByUser
                ? {
                    id: note.approvedByUser.id,
                    name: `${note.approvedByUser.firstName || ''} ${note.approvedByUser.lastName || ''}`.trim(),
                    profileImage: note.approvedByUser.profileImage ? `${baseUrl}${note.approvedByUser.profileImage}` : null,
                }
                : null;
            const paymentMode = note.paymentMode
                ? {
                    id: note.paymentMode.id,
                    name: note.paymentMode.name,
                    slug: note.paymentMode.slug,
                    status: note.paymentMode.status,
                }
                : null;
            return {
                id: note.id,
                debitNoteId: note.debitNoteId,
                referenceNo: note.referenceNo || null,
                vendor,
                purchase,
                debitNoteDate: formatDateShort(note.debitNoteDate),
                status: note.status,
                totalAmount: Number(note.totalAmount),
                paidAmount: Number(note.paidAmount ?? 0),
                balanceAmount: Number(note.balanceAmount ?? 0),
                paymentMode,
                sign_type: note.sign_type || 'none',
                signatureName: note.signatureName || null,
                signatureImage: note.signatureImage ? `${baseUrl}${note.signatureImage}` : null,
                notes: note.notes || null,
                currencyCode: note.currencyCode ?? null,
                taxTreatment: note.taxTreatment ?? null,
                createdBy,
                approvedBy,
                createdAt: formatDateShort(note.createdAt),
                updatedAt: formatDateShort(note.updatedAt),
            };
        });
        res.status(200).json({
            success: true,
            message: 'Debit notes retrieved successfully',
            data: {
                debitNotes: formattedDebitNotes,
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
        console.error('Get all debit notes error:', err);
        res.status(500).json({
            success: false,
            message: 'Error retrieving debit notes',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function getDebitNoteById(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const debitNote = await prisma_1.prisma.debitNote.findFirst({
            where: { id, userId },
            include: {
                supplier: {
                    select: {
                        id: true,
                        supplier_name: true,
                        supplier_email: true,
                        supplier_phone: true,
                    },
                },
                contact: {
                    select: {
                        id: true,
                        firstName: true,
                        lastName: true,
                        organisation: true,
                        email: true,
                        mobile: true,
                        vatRegNumber: true,
                        gstin: true,
                    },
                },
                purchase: { select: { id: true, purchaseId: true, purchaseDate: true, totalAmount: true } },
                createdByUser: { select: { id: true, firstName: true, lastName: true } },
                approvedByUser: { select: { id: true, firstName: true, lastName: true } },
                bank: { select: { id: true, bankName: true, accountNumber: true, branchName: true } },
                paymentMode: { select: { id: true, name: true, slug: true, status: true } },
            },
        });
        if (!debitNote || debitNote.isDeleted) {
            res.status(404).json({ success: false, message: 'Debit note not found' });
            return;
        }
        const baseUrl = process.env.BASE_URL || '';
        const vendor = debitNote.contact
            ? {
                id: debitNote.contact.id,
                name: (0, contactIdentity_1.resolveDisplayName)(debitNote.contact),
                email: debitNote.contact.email ?? null,
                phone: debitNote.contact.mobile ?? null,
                address: null,
                vatRegNumber: debitNote.contact.vatRegNumber ?? null,
                gstin: debitNote.contact.gstin ?? null,
            }
            : debitNote.supplier
                ? {
                    id: debitNote.supplier.id,
                    name: debitNote.supplier.supplier_name,
                    email: debitNote.supplier.supplier_email || null,
                    phone: debitNote.supplier.supplier_phone || null,
                    address: null,
                }
                : null;
        const purchase = debitNote.purchase
            ? {
                id: debitNote.purchase.id,
                purchaseId: debitNote.purchase.purchaseId || null,
                purchaseDate: formatDateShort(debitNote.purchase.purchaseDate),
                totalAmount: Number(debitNote.purchase.totalAmount) || 0,
            }
            : null;
        const bank = debitNote.bank
            ? {
                id: debitNote.bank.id,
                bankName: debitNote.bank.bankName || null,
                accountNumber: debitNote.bank.accountNumber || null,
                branch: debitNote.bank.branchName || null,
            }
            : null;
        const paymentMode = debitNote.paymentMode
            ? {
                id: debitNote.paymentMode.id,
                name: debitNote.paymentMode.name,
                slug: debitNote.paymentMode.slug,
                status: debitNote.paymentMode.status,
            }
            : null;
        const createdBy = debitNote.createdByUser
            ? {
                id: debitNote.createdByUser.id,
                name: `${debitNote.createdByUser.firstName || ''} ${debitNote.createdByUser.lastName || ''}`.trim(),
            }
            : null;
        const approvedBy = debitNote.approvedByUser
            ? {
                id: debitNote.approvedByUser.id,
                name: `${debitNote.approvedByUser.firstName || ''} ${debitNote.approvedByUser.lastName || ''}`.trim(),
            }
            : null;
        const rawItems = Array.isArray(debitNote.items) ? debitNote.items : [];
        const items = rawItems.map((item) => ({
            product: item.productId
                ? {
                    id: item.productId,
                    name: item.name || null,
                    sku: null,
                    barcode: null,
                }
                : null,
            quantity: item.quantity || 0,
            rate: item.rate || 0,
            discount: item.discount || 0,
            discount_type: item.discount_type || 'Fixed',
            discount_value: item.discount_value || 0,
            tax: item.tax || 0,
            amount: item.amount || 0,
            reason: item.reason || null,
            taxGroup: item.tax_group_id
                ? {
                    id: item.tax_group_id,
                    name: null,
                    rate: 0,
                }
                : null,
        }));
        const formattedDebitNote = {
            id: debitNote.id,
            debitNoteId: debitNote.debitNoteId,
            referenceNo: debitNote.referenceNo || null,
            vendor,
            purchase,
            debitNoteDate: formatDateShort(debitNote.debitNoteDate),
            dueDate: formatDateShort(debitNote.dueDate),
            status: debitNote.status || null,
            taxableAmount: Number(debitNote.taxableAmount) || 0,
            totalDiscount: Number(debitNote.totalDiscount ?? 0),
            totalTax: Number(debitNote.totalTax ?? 0),
            totalAmount: Number(debitNote.totalAmount) || 0,
            paidAmount: Number(debitNote.paidAmount ?? 0),
            balanceAmount: Number(debitNote.balanceAmount ?? 0),
            paymentMode,
            bank,
            notes: debitNote.notes || null,
            termsAndCondition: debitNote.termsAndCondition || null,
            sign_type: debitNote.sign_type || 'none',
            signatureId: debitNote.signatureId || null,
            signatureImage: debitNote.signatureImage ? `${baseUrl}${debitNote.signatureImage}` : null,
            signatureName: debitNote.signatureName || null,
            checkNumber: debitNote.checkNumber || null,
            currencyCode: debitNote.currencyCode ?? null,
            taxTreatment: debitNote.taxTreatment ?? null,
            items,
            createdBy,
            approvedBy,
            createdAt: formatDateShort(debitNote.createdAt),
            updatedAt: formatDateShort(debitNote.updatedAt),
        };
        res.status(200).json({
            success: true,
            message: 'Debit note retrieved successfully',
            data: formattedDebitNote,
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('Get debit note by ID error:', err);
        res.status(500).json({
            success: false,
            message: 'Error retrieving debit note',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function updateDebitNoteStatus(req, res) {
    const errors = (0, express_validator_1.validationResult)(req);
    if (!errors.isEmpty()) {
        res.status(400).json({ errors: errors.array() });
        return;
    }
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const body = req.body;
        const existing = await prisma_1.prisma.debitNote.findFirst({ where: { id, userId } });
        if (!existing || existing.isDeleted) {
            res.status(404).json({ success: false, message: 'Debit note not found' });
            return;
        }
        const status = body.status;
        if (!VALID_STATUSES.has(status)) {
            res.status(400).json({ success: false, message: 'Invalid status' });
            return;
        }
        const signType = body.sign_type;
        if (signType && !VALID_SIGN_TYPES.has(signType)) {
            res.status(400).json({ success: false, message: 'Invalid signature type' });
            return;
        }
        if (signType === 'eSignature') {
            if (!req.file && !existing.signatureImage) {
                res.status(400).json({ success: false, message: 'Signature image is required for eSignature' });
                return;
            }
            if (!body.signatureName) {
                res.status(400).json({ success: false, message: 'Signature name is required for eSignature' });
                return;
            }
        }
        let approvedByConnect;
        if (body.approvedBy || status === 'approved') {
            const approverId = body.approvedBy || userId;
            const approver = await prisma_1.prisma.user.findUnique({ where: { id: approverId } });
            if (!approver) {
                res.status(422).json({ success: false, message: 'Invalid approved by user ID' });
                return;
            }
            approvedByConnect = approverId;
        }
        const data = { status };
        if (signType)
            data.sign_type = signType;
        if (body.signatureName)
            data.signatureName = body.signatureName;
        if (body.signatureId)
            data.signature = { connect: { id: body.signatureId } };
        if (req.file)
            data.signatureImage = req.file.path;
        if (approvedByConnect)
            data.approvedByUser = { connect: { id: approvedByConnect } };
        const paidAmount = asNumber(body.paidAmount, 0);
        if (status === 'partially_paid' || status === 'paid') {
            data.paidAmount = toDecimal(paidAmount);
            const cdbDN = () => prisma_1.prisma;
            const dnContactId = existing.contactId;
            let dnContactDefaultTreatment = null;
            if (dnContactId) {
                const contactRow = (await cdbDN().contact.findFirst({
                    where: { id: dnContactId, userId, isDeleted: false },
                    select: { defaultTaxTreatment: true },
                }));
                if (contactRow)
                    dnContactDefaultTreatment = contactRow.defaultTaxTreatment;
            }
            const docTreatment = (0, taxTreatment_1.parseTaxTreatment)(body.taxTreatment) ??
                existing.taxTreatment ??
                dnContactDefaultTreatment ??
                'STANDARD';
            data.taxTreatment = docTreatment;
            const total = Number(existing.totalAmount);
            data.balanceAmount = toDecimal(total - paidAmount);
        }
        else if (body.taxTreatment !== undefined) {
            const cdbDN = () => prisma_1.prisma;
            const dnContactId = existing.contactId;
            let dnContactDefaultTreatment = null;
            if (dnContactId) {
                const contactRow = (await cdbDN().contact.findFirst({
                    where: { id: dnContactId, userId, isDeleted: false },
                    select: { defaultTaxTreatment: true },
                }));
                if (contactRow)
                    dnContactDefaultTreatment = contactRow.defaultTaxTreatment;
            }
            const docTreatment = (0, taxTreatment_1.parseTaxTreatment)(body.taxTreatment) ??
                existing.taxTreatment ??
                dnContactDefaultTreatment ??
                'STANDARD';
            data.taxTreatment = docTreatment;
        }
        if (body.currencyCode !== undefined) {
            data.currencyCode = typeof body.currencyCode === 'string' && body.currencyCode ? body.currencyCode : null;
        }
        const updated = await prisma_1.prisma.$transaction(async (tx) => {
            const upd = await tx.debitNote.update({
                where: { id },
                data,
                include: {
                    approvedByUser: { select: { id: true, firstName: true, lastName: true } },
                },
            });
            const prevStatus = existing.status ?? 'new';
            const wasStocked = prevStatus !== 'new' && prevStatus !== 'cancelled';
            const willBeStocked = status !== 'new' && status !== 'cancelled';
            const dnItems = Array.isArray(existing.items) ? existing.items : [];
            if (prevStatus !== status && !wasStocked && willBeStocked) {
                for (const item of dnItems) {
                    const productId = item.productId;
                    if (!productId || !item.quantity)
                        continue;
                    const product = await tx.product.findUnique({
                        where: { id: productId },
                        select: { item_type: true },
                    });
                    if (product?.item_type === 'Service')
                        continue;
                    await (0, stockAdjust_1.applyStockAdjustment)(tx, {
                        productId,
                        userId,
                        qtyDelta: -item.quantity,
                        type: 'stock_out',
                        referenceType: 'purchase_return',
                        referenceId: id,
                    });
                }
                const totalDec = new client_1.Prisma.Decimal(String(existing.totalAmount ?? 0));
                const taxDec = new client_1.Prisma.Decimal(String(existing.totalTax ?? 0));
                let inventoryNet = new client_1.Prisma.Decimal(0);
                for (const item of dnItems) {
                    const productId = item.productId;
                    if (!productId)
                        continue;
                    const product = await tx.product.findUnique({
                        where: { id: productId },
                        select: { item_type: true },
                    });
                    if (product && product.item_type !== 'Service') {
                        inventoryNet = inventoryNet.plus(new client_1.Prisma.Decimal(asNumber(item.amount, 0)));
                    }
                }
                const maxNet = totalDec.minus(taxDec);
                const clampedInv = inventoryNet.greaterThan(maxNet) ? maxNet : inventoryNet;
                const expenseNet = maxNet.minus(clampedInv);
                await (0, ledgerPosting_1.postDebitNoteIssued)(tx, {
                    userId,
                    debitNoteId: id,
                    date: existing.debitNoteDate ?? new Date(),
                    total: String(existing.totalAmount ?? 0),
                    tax: String(existing.totalTax ?? 0),
                    inventoryNet: clampedInv.toString(),
                    expenseNet: expenseNet.toString(),
                });
            }
            else if (prevStatus !== status && wasStocked && status === 'cancelled') {
                for (const item of dnItems) {
                    const productId = item.productId;
                    const qty = Number(item.quantity ?? 0);
                    if (!productId || !qty)
                        continue;
                    const product = await tx.product.findUnique({
                        where: { id: productId },
                        select: { item_type: true },
                    });
                    if (product?.item_type === 'Service')
                        continue;
                    const restockUnitCost = await (0, stockAdjust_1.resolveRestockUnitCost)(tx, { productId, userId });
                    await (0, stockAdjust_1.applyStockAdjustment)(tx, {
                        productId,
                        userId,
                        qtyDelta: qty,
                        type: 'stock_in',
                        referenceType: 'purchase_return',
                        referenceId: id,
                        unitCost: restockUnitCost,
                    });
                }
                await (0, ledgerPosting_1.voidDocument)(tx, {
                    userId,
                    sourceType: 'DebitNote',
                    sourceId: id,
                    event: 'issued',
                });
            }
            return upd;
        });
        const responseData = {
            id: updated.id,
            debitNoteId: updated.debitNoteId,
            status: updated.status,
            approvedBy: updated.approvedByUser
                ? {
                    id: updated.approvedByUser.id,
                    name: `${updated.approvedByUser.firstName || ''} ${updated.approvedByUser.lastName || ''}`.trim(),
                }
                : null,
            sign_type: updated.sign_type,
            signatureName: updated.signatureName,
            signatureImage: updated.signatureImage
                ? `${process.env.BASE_URL || 'http://127.0.0.1:5000'}/${updated.signatureImage.replace(/\\/g, '/')}`
                : null,
            updatedAt: updated.updatedAt,
        };
        res.status(200).json({
            success: true,
            message: 'Debit note status updated successfully',
            data: responseData,
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        if ((0, httpErrors_1.handleLedgerError)(res, err))
            return;
        console.error('Error updating debit note status:', err);
        res.status(500).json({
            success: false,
            message: 'Error updating debit note status',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function deleteDebitNote(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const existing = await prisma_1.prisma.debitNote.findFirst({
            where: { id, userId, isDeleted: false },
        });
        if (!existing) {
            res.status(404).json({ message: 'Debit note not found' });
            return;
        }
        const debitNote = await prisma_1.prisma.$transaction(async (tx) => {
            const stockWasApplied = existing.status !== 'new' && existing.status !== 'cancelled';
            if (stockWasApplied) {
                const existingItems = Array.isArray(existing.items)
                    ? existing.items
                    : [];
                for (const item of existingItems) {
                    const productId = item.productId;
                    const qty = Number(item.quantity ?? 0);
                    if (!productId || !qty)
                        continue;
                    const product = await tx.product.findUnique({
                        where: { id: productId },
                        select: { item_type: true },
                    });
                    if (product?.item_type === 'Service')
                        continue;
                    const restockUnitCost = await (0, stockAdjust_1.resolveRestockUnitCost)(tx, { productId, userId });
                    await (0, stockAdjust_1.applyStockAdjustment)(tx, {
                        productId,
                        userId,
                        qtyDelta: qty,
                        type: 'stock_in',
                        referenceType: 'purchase_return',
                        referenceId: id,
                        unitCost: restockUnitCost,
                    });
                }
            }
            await (0, ledgerPosting_1.reverseDocument)(tx, {
                userId,
                sourceType: 'DebitNote',
                sourceId: id,
                event: 'issued',
            });
            return tx.debitNote.update({
                where: { id },
                data: { isDeleted: true },
            });
        });
        res.status(200).json({
            message: 'Debit note deleted successfully',
            data: debitNote,
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        if ((0, httpErrors_1.handleLedgerError)(res, err))
            return;
        console.error('Delete debit note error:', err);
        res.status(500).json({
            message: 'Error deleting debit note',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
void tenantScope_1.tenantScope;
module.exports = {
    createDebitNote,
    getAllDebitNotes,
    getDebitNoteById,
    updateDebitNoteStatus,
    deleteDebitNote,
};
module.exports.createDebitNote = createDebitNote;
module.exports.getAllDebitNotes = getAllDebitNotes;
module.exports.getDebitNoteById = getDebitNoteById;
module.exports.updateDebitNoteStatus = updateDebitNoteStatus;
module.exports.deleteDebitNote = deleteDebitNote;
//# sourceMappingURL=debitNoteController.js.map