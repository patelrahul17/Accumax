"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createPurchase = createPurchase;
exports.createPurchaseFromPO = createPurchaseFromPO;
exports.updatePurchase = updatePurchase;
exports.getAllPurchases = getAllPurchases;
exports.listPurchasesMinimal = listPurchasesMinimal;
exports.listPurchasesPending = listPurchasesPending;
exports.getPurchaseById = getPurchaseById;
exports.updatePurchaseStatus = updatePurchaseStatus;
exports.deletePurchase = deletePurchase;
exports.createSupplierPayment = createSupplierPayment;
exports.getSupplierPayments = getSupplierPayments;
exports.approvePurchase = approvePurchase;
exports.rejectPurchase = rejectPurchase;
exports.sendPurchaseEmail = sendPurchaseEmail;
const client_1 = require("@prisma/client");
const express_validator_1 = require("express-validator");
const contactIdentity_1 = require("../../../lib/contacts/contactIdentity");
const applyTreatment_1 = require("../../../lib/tax/applyTreatment");
const documentTotals_1 = require("../../../lib/documentTotals");
const taxTreatment_1 = require("../../../lib/tax/taxTreatment");
const mailerModule = require('../../../utils/mailer');
const prisma_1 = require("../../../lib/prisma");
const tenantScope_1 = require("../../../lib/tenantScope");
const httpErrors_1 = require("../../../lib/httpErrors");
const documentNumbering_1 = require("../../../lib/documentNumbering");
const ledgerPosting_1 = require("../../../lib/ledger/ledgerPosting");
const inventoryValuation_1 = require("../../../lib/ledger/inventoryValuation");
const voidPaymentEffects_1 = require("../../../lib/ledger/voidPaymentEffects");
const explainedBankFields_1 = require("../../../lib/moneyFlow/explainedBankFields");
const stockAdjust_1 = require("../../../lib/inventory/stockAdjust");
const approvals_1 = require("../../../lib/ledger/approvals");
const VALID_STATUSES = new Set([
    'new',
    'pending',
    'completed',
    'cancelled',
    'partially_paid',
    'paid',
]);
const VALID_SIGN_TYPES = new Set([
    'none',
    'digitalSignature',
    'eSignature',
]);
function handleUnauthorized(res, err) {
    if (err instanceof tenantScope_1.UnauthorizedError) {
        res.status(err.status).json({ success: false, message: err.message });
        return true;
    }
    return false;
}
class PendingApprovalError extends Error {
    status = 409;
    constructor(message) {
        super(message);
        this.name = 'PendingApprovalError';
    }
}
function handlePendingApproval(res, err) {
    if (err instanceof PendingApprovalError) {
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
    if (value === null || value === undefined || value === '')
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
        id: item.id ?? item.productId,
        productId: item.productId ?? item.id,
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
        taxes: Array.isArray(item.taxes)
            ? item.taxes.map((t) => ({ ...t, percent: asNumber(t.percent, 0), amount: asNumber(t.amount, 0) }))
            : undefined,
        totalTax: item.totalTax !== undefined ? asNumber(item.totalTax, 0) : undefined,
    }));
}
function generateNextPurchaseId(tx, userId) {
    return (0, documentNumbering_1.nextDocumentNumber)({
        model: tx.purchase,
        field: 'purchaseId',
        prefix: 'PUR-',
        tenantWhere: { userId },
    });
}
async function insertCustomFieldValues(tx, purchaseId, userId, customFieldsRaw, files) {
    let customFields = customFieldsRaw;
    if (typeof customFields === 'string') {
        try {
            customFields = JSON.parse(customFields);
        }
        catch {
            return;
        }
    }
    if (!Array.isArray(customFields) || customFields.length === 0)
        return;
    const records = customFields.map((field) => {
        const f = field;
        let value = f.value ?? '';
        const fileMatch = files.find((file) => file.fieldname === `customField_${f.fieldId}`);
        if (fileMatch)
            value = fileMatch.path;
        return {
            customFieldId: f.fieldId,
            module: 'purchase',
            recordId: purchaseId,
            value,
            createdBy: userId,
        };
    });
    await tx.customFieldValue.createMany({ data: records });
}
function buildContactAddressLine(c) {
    if (!c)
        return '';
    return [c.addressLine1, c.addressLine2, c.addressLine3, c.town, c.region, c.postcode, c.country]
        .map((p) => (typeof p === 'string' ? p.trim() : ''))
        .filter((p) => p.length > 0)
        .join(', ');
}
function formatSupplierParty(s, baseUrl, withAddress = false) {
    if (!s)
        return null;
    return {
        id: s.id,
        name: s.supplier_name || '',
        email: s.supplier_email || null,
        phone: s.supplier_phone || null,
        ...(withAddress ? { address: null } : {}),
        profileImage: s.profileImage
            ? `${baseUrl}${s.profileImage.replace(/\\/g, '/')}`
            : '',
    };
}
function formatUser(u) {
    if (!u)
        return null;
    return {
        id: u.id,
        name: `${u.firstName || ''} ${u.lastName || ''}`.trim(),
        email: u.email || null,
        phone: u.phone || null,
    };
}
function formatPartyDetails(u, baseUrl, withAddress = false) {
    if (!u)
        return null;
    return {
        id: u.id,
        name: `${u.firstName || ''} ${u.lastName || ''}`.trim(),
        email: u.email || null,
        phone: u.phone || null,
        ...(withAddress ? { address: u.address ?? null } : {}),
        profileImage: u.profileImage
            ? `${baseUrl}${u.profileImage.replace(/\\/g, '/')}`
            : '',
    };
}
function formatBank(b, withBranch = false) {
    if (!b)
        return null;
    return {
        id: b.id,
        name: b.bankName || null,
        accountNumber: b.accountNumber || null,
        accountHolderName: b.accountHoldername || null,
        ifscCode: b.IFSCCode || null,
        ...(withBranch ? { branchName: b.branchName ?? null } : {}),
    };
}
function formatPaymentMode(p) {
    if (!p)
        return null;
    return {
        id: p.id,
        name: p.name || null,
        slug: p.slug || null,
        status: p.status ?? null,
    };
}
async function postPurchaseLedger(tx, purchase, userId) {
    const items = normaliseItems(purchase.items);
    const total = String(purchase.totalAmount);
    const tax = String(purchase.totalTax ?? 0);
    let inventoryNet = new client_1.Prisma.Decimal(0);
    for (const item of items) {
        const productId = item.productId ?? item.id;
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
    const totalDec = new client_1.Prisma.Decimal(String(purchase.totalAmount ?? 0));
    const taxDec = new client_1.Prisma.Decimal(String(purchase.totalTax ?? 0));
    const maxNet = totalDec.minus(taxDec);
    const clampedInv = inventoryNet.greaterThan(maxNet) ? maxNet : inventoryNet;
    const expenseNet = maxNet.minus(clampedInv);
    await (0, ledgerPosting_1.postPurchaseReceived)(tx, {
        userId,
        purchaseId: purchase.id,
        date: purchase.purchaseDate ?? new Date(),
        total,
        tax,
        inventoryNet: clampedInv.toString(),
        expenseNet: expenseNet.toString(),
        ...(purchase.currencyCode ? { currencyCode: purchase.currencyCode } : {}),
        ...(purchase.exchangeRate != null ? { exchangeRate: purchase.exchangeRate } : {}),
        ...(purchase.costCenterId !== undefined ? { costCenterId: purchase.costCenterId } : {}),
        ...(purchase.projectId !== undefined ? { projectId: purchase.projectId } : {}),
    });
}
async function applyPurchaseReceiptEffects(tx, created, items, opts) {
    const { userId, status, landedCost, receiptDate, approvalsEnabled } = opts;
    if (status !== 'new' && status !== 'cancelled') {
        const inventoryLineParams = items.map((item) => ({
            amount: asNumber(item.amount, asNumber(item.rate, 0) * asNumber(item.qty, 0)),
            qty: asNumber(item.qty, 0),
        }));
        const landedAdditions = (0, inventoryValuation_1.computeLandedAdditions)(inventoryLineParams, landedCost);
        for (let itemIdx = 0; itemIdx < items.length; itemIdx++) {
            const item = items[itemIdx];
            const productId = item.productId ?? item.id;
            if (!productId)
                continue;
            const qty = asNumber(item.qty, 0);
            const baseUnitCost = asNumber(item.rate, 0);
            const landedUnitCost = baseUnitCost + (landedAdditions[itemIdx] ?? 0);
            await (0, stockAdjust_1.applyStockAdjustment)(tx, {
                productId,
                userId,
                qtyDelta: qty,
                type: 'stock_in',
                referenceType: 'purchase',
                referenceId: created.id,
                unitCost: landedUnitCost,
                receiptDate,
                extra: {
                    unitId: item.unit ?? null,
                    notes: `Stock in from purchase ${created.purchaseId ?? created.id}`,
                    createdBy: userId,
                },
            });
        }
    }
    if ((0, approvals_1.shouldPostOnCreate)(approvalsEnabled)) {
        await postPurchaseLedger(tx, created, userId);
    }
}
async function createPurchase(req, res) {
    const errors = (0, express_validator_1.validationResult)(req);
    if (!errors.isEmpty()) {
        res.status(400).json({ errors: errors.array() });
        return;
    }
    try {
        const authUserId = (0, tenantScope_1.requireUserId)(req);
        const body = req.body;
        const purchaseOrderId = body.purchaseOrderId;
        const userId = authUserId;
        const billFrom = body.billFrom;
        const legacySupplierId = (body.supplierId ?? body.billTo) ?? null;
        const referenceNo = body.referenceNo ?? '';
        const purchaseDate = safeDate(body.purchaseDate) ?? new Date();
        const items = normaliseItems(body.items);
        const notes = body.notes ?? '';
        const termsAndCondition = body.termsAndCondition ?? '';
        const paymentMode = body.paymentMode;
        const subTotal = body.subTotal;
        const totalTax = body.totalTax;
        const totalDiscount = body.totalDiscount;
        const grandTotal = body.grandTotal;
        const signType = body.sign_type ?? 'none';
        const signatureIdInput = body.signatureId;
        const signatureName = body.signatureName;
        const checkNumber = body.checkNumber;
        const bank = body.bank;
        const sp_amount = body.sp_amount;
        const sp_paid_amount = body.sp_paid_amount;
        const incomingContactId = typeof body.contactId === 'string' && body.contactId ? body.contactId : null;
        if (!incomingContactId && !legacySupplierId) {
            res.status(400).json({ success: false, message: 'A contactId or a supplier (supplierId/billTo) is required.' });
            return;
        }
        let resolvedContactId = incomingContactId;
        let resolvedSupplierId = null;
        let contactCurrencyCode = null;
        let contactDefaultTaxTreatment = null;
        const cdb = () => prisma_1.prisma;
        if (incomingContactId) {
            const ownedContact = (await cdb().contact.findFirst({
                where: { id: incomingContactId, userId: authUserId, isDeleted: false },
                select: { id: true, currencyCode: true, defaultTaxTreatment: true },
            }));
            if (!ownedContact) {
                res.status(404).json({ success: false, message: 'Contact not found' });
                return;
            }
            contactCurrencyCode = ownedContact.currencyCode;
            contactDefaultTaxTreatment = ownedContact.defaultTaxTreatment;
            resolvedSupplierId = null;
        }
        else if (legacySupplierId) {
            resolvedSupplierId = legacySupplierId;
            const contactRow = (await cdb().contact.findFirst({
                where: { legacySupplierId, userId: authUserId, isDeleted: false },
                select: { id: true, currencyCode: true, defaultTaxTreatment: true },
            }));
            if (contactRow) {
                resolvedContactId = contactRow.id;
                contactCurrencyCode = contactRow.currencyCode;
                contactDefaultTaxTreatment = contactRow.defaultTaxTreatment;
            }
        }
        const explicitCurrencyCode = typeof body.currencyCode === 'string' && body.currencyCode ? body.currencyCode : undefined;
        let docCurrencyCode = explicitCurrencyCode;
        if (!docCurrencyCode) {
            if (contactCurrencyCode) {
                docCurrencyCode = contactCurrencyCode;
            }
            else {
                const contactPartyId = resolvedContactId ?? legacySupplierId;
                if (contactPartyId) {
                    const contactRow = (await cdb().contact.findFirst({
                        where: { OR: [{ id: contactPartyId }, { legacySupplierId: contactPartyId }], userId: authUserId, isDeleted: false },
                        select: { currencyCode: true },
                    }));
                    if (contactRow?.currencyCode)
                        docCurrencyCode = contactRow.currencyCode;
                }
            }
        }
        const docExchangeRate = body.exchangeRate != null ? toDecimal(body.exchangeRate) : undefined;
        const docCostCenterId = typeof body.costCenterId === 'string' && body.costCenterId ? body.costCenterId : null;
        const docProjectId = typeof body.projectId === 'string' && body.projectId ? body.projectId : null;
        const docLandedCost = body.landedCost != null && body.landedCost !== '' ? asNumber(body.landedCost, 0) : null;
        const VALID_TAX_TREATMENTS = new Set([
            'STANDARD', 'ZERO_RATED', 'EXEMPT', 'REVERSE_CHARGE', 'OUT_OF_SCOPE',
        ]);
        const rawBodyTreatmentP = body.taxTreatment;
        const validatedBodyTreatmentP = rawBodyTreatmentP && VALID_TAX_TREATMENTS.has(rawBodyTreatmentP)
            ? rawBodyTreatmentP
            : undefined;
        const docTreatmentP = validatedBodyTreatmentP ?? contactDefaultTaxTreatment ?? 'STANDARD';
        const [billFromUser, supplier] = await Promise.all([
            prisma_1.prisma.user.findUnique({ where: { id: billFrom } }),
            resolvedSupplierId
                ? prisma_1.prisma.supplier.findFirst({ where: { id: resolvedSupplierId, isDeleted: false } })
                : Promise.resolve(null),
        ]);
        if (!billFromUser) {
            res.status(422).json({ message: 'Invalid bill from user' });
            return;
        }
        if (resolvedSupplierId && !supplier) {
            res.status(422).json({ message: 'Invalid supplier' });
            return;
        }
        if (signType && !VALID_SIGN_TYPES.has(signType)) {
            res.status(400).json({ message: 'Invalid signature type' });
            return;
        }
        if (signType === 'eSignature') {
            if (!req.file) {
                res.status(400).json({
                    message: 'Signature image is required for eSignature',
                });
                return;
            }
            if (!signatureName) {
                res.status(400).json({
                    message: 'Signature name is required for eSignature',
                });
                return;
            }
        }
        const serverTotals = (0, documentTotals_1.computeDocumentTotals)(items);
        (0, documentTotals_1.warnOnTotalsDivergence)('purchase', body.purchaseId ?? 'new', asNumber(grandTotal, NaN), serverTotals.grandTotal);
        const calculatedSubTotal = serverTotals.subTotal;
        const calculatedTotalDiscount = serverTotals.totalDiscount;
        const calculatedTotalTax = serverTotals.totalTax;
        const calculatedGrandTotal = serverTotals.grandTotal;
        const enforcedPurchase = (0, applyTreatment_1.applyDocumentTreatment)(docTreatmentP, calculatedTotalTax, items);
        const enforcedTotalTax = enforcedPurchase.tax;
        const enforcedItems = enforcedPurchase.items;
        const enforcedGrandTotal = docTreatmentP === 'STANDARD'
            ? calculatedGrandTotal
            : calculatedSubTotal + enforcedTotalTax - calculatedTotalDiscount;
        let status = (body.status ?? 'pending');
        let paidAmount = 0;
        let balanceAmount = enforcedGrandTotal;
        if (sp_amount && sp_paid_amount && status === 'paid') {
            if (sp_paid_amount === sp_amount) {
                status = 'paid';
                paidAmount = sp_paid_amount;
                balanceAmount = 0;
            }
            else {
                status = 'partially_paid';
                paidAmount = sp_paid_amount;
                balanceAmount = sp_amount - sp_paid_amount;
            }
        }
        const signatureImage = signType === 'eSignature' && req.file ? req.file.path : null;
        const signatureNameFinal = signType === 'eSignature' ? signatureName ?? null : null;
        const signatureIdFinal = signType === 'digitalSignature' ? signatureIdInput ?? null : null;
        const purchase = await (0, documentNumbering_1.withDocumentNumberRetry)('purchaseId', () => prisma_1.prisma.$transaction(async (tx) => {
            const settings = await tx.companySettings.findFirst({ where: { userId } });
            const approvalsEnabled = settings?.approvalsEnabled ?? false;
            const purchaseIdString = body.purchaseId ?? (await generateNextPurchaseId(tx, userId));
            const created = await tx.purchase.create({
                data: {
                    purchaseId: purchaseIdString,
                    purchaseOrderId: purchaseOrderId ?? null,
                    supplierId: resolvedSupplierId,
                    ...(resolvedContactId ? { contactId: resolvedContactId } : {}),
                    purchaseDate,
                    dueDate: purchaseDate,
                    referenceNo,
                    items: enforcedItems,
                    status,
                    paymentModeId: paymentMode ?? null,
                    taxableAmount: toDecimal(calculatedSubTotal),
                    totalDiscount: toDecimal(calculatedTotalDiscount),
                    totalTax: toDecimal(enforcedTotalTax),
                    taxTreatment: docTreatmentP,
                    roundOff: Boolean(body.roundOff),
                    totalAmount: toDecimal(enforcedGrandTotal),
                    paidAmount: toDecimal(paidAmount),
                    balanceAmount: toDecimal(balanceAmount),
                    bankId: bank ?? null,
                    notes,
                    termsAndCondition,
                    sign_type: signType,
                    signatureId: signatureIdFinal,
                    signatureImage,
                    signatureName: signatureNameFinal,
                    checkNumber: checkNumber ?? null,
                    userId,
                    billFrom,
                    billTo: null,
                    approvalStatus: (0, approvals_1.initialApprovalStatus)(approvalsEnabled),
                    ...(docCurrencyCode ? { currencyCode: docCurrencyCode } : {}),
                    ...(docExchangeRate !== undefined ? { exchangeRate: docExchangeRate } : {}),
                    costCenterId: docCostCenterId,
                    projectId: docProjectId,
                    ...(docLandedCost != null && docLandedCost > 0 ? { landedCost: toDecimal(docLandedCost) } : {}),
                },
            });
            if (purchaseOrderId) {
                const poStatus = status === 'paid'
                    ? 'completed'
                    : status === 'cancelled'
                        ? 'cancelled'
                        : 'pending';
                await tx.purchaseOrder.updateMany({
                    where: { id: purchaseOrderId },
                    data: { status: poStatus },
                });
            }
            if (status === 'paid' || status === 'partially_paid') {
                await tx.supplierPayment.create({
                    data: {
                        purchaseId: created.id,
                        supplierId: resolvedSupplierId,
                        referenceNumber: body.sp_referenceNumber ?? '',
                        paymentDate: safeDate(body.sp_paymentDate) ?? new Date(),
                        paymentModeId: body.sp_paymentMode ?? null,
                        sourceType: 'BANK',
                        amount: Math.min(asNumber(body.sp_amount, 0), enforcedGrandTotal),
                        paidAmount: Math.min(asNumber(body.sp_amount, 0), enforcedGrandTotal),
                        dueAmount: asNumber(body.sp_due_amount, 0),
                        notes: body.sp_notes ?? '',
                        createdBy: userId,
                    },
                });
            }
            await applyPurchaseReceiptEffects(tx, created, items, {
                userId,
                status,
                landedCost: docLandedCost,
                receiptDate: purchaseDate,
                approvalsEnabled,
            });
            const files = Array.isArray(req.files)
                ? req.files
                : [];
            await insertCustomFieldValues(tx, created.id, userId, body.customFields, files);
            return created;
        }));
        res.status(201).json({
            message: 'Purchase created successfully',
            data: { purchase },
        });
        if (supplier && supplier.supplier_email && process.env.SMTP_EMAIL && process.env.SMTP_PASSWORD) {
            try {
                await mailerModule.sendMail({
                    to: supplier.supplier_email,
                    subject: 'New Purchase Created',
                    html: `
            <h3>Hello ${supplier.supplier_name},</h3>
            <p>A new purchase has been created for you.</p>
            <p><strong>Reference No:</strong> ${purchase.referenceNo ?? ''}</p>
            <p><strong>Total Amount:</strong> ${Number(purchase.totalAmount)}</p>
            <p>Purchase Date: ${new Date(purchase.purchaseDate).toLocaleDateString()}</p>
            <br>
            <p>Best Regards,<br>Your Company</p>
          `,
                });
            }
            catch (emailErr) {
                console.error('Failed to send purchase email:', emailErr instanceof Error ? emailErr.message : String(emailErr));
            }
        }
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        if ((0, httpErrors_1.handleLedgerError)(res, err))
            return;
        if ((0, documentNumbering_1.handleNumberConflict)(res, err, 'purchaseId'))
            return;
        console.error(err);
        res.status(500).json({
            message: 'Error creating purchase',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function createPurchaseFromPO(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { purchaseOrderId } = req.body;
        if (!purchaseOrderId) {
            res.status(400).json({ message: 'Purchase Order ID is required' });
            return;
        }
        const purchase = await (0, documentNumbering_1.withDocumentNumberRetry)('purchaseId', () => prisma_1.prisma.$transaction(async (tx) => {
            const purchaseOrder = await tx.purchaseOrder.findFirst({
                where: { id: purchaseOrderId, userId },
            });
            if (!purchaseOrder) {
                throw new Error('Purchase Order not found');
            }
            const existing = await tx.purchase.findFirst({
                where: { purchaseOrderId: purchaseOrder.id, userId },
            });
            if (existing) {
                throw new Error('Purchase Order already converted to Purchase');
            }
            const nextPurchaseId = await generateNextPurchaseId(tx, userId);
            const poStatus = purchaseOrder.status;
            const purchaseStatus = poStatus === 'cancelled' ? 'cancelled' : 'pending';
            const created = await tx.purchase.create({
                data: {
                    purchaseId: nextPurchaseId,
                    purchaseOrderId: purchaseOrder.id,
                    supplierId: purchaseOrder.supplierId ?? null,
                    ...(purchaseOrder.contactId ? { contactId: purchaseOrder.contactId } : {}),
                    purchaseDate: new Date(),
                    dueDate: purchaseOrder.dueDate,
                    referenceNo: purchaseOrder.referenceNo ?? '',
                    items: (purchaseOrder.items ?? client_1.Prisma.JsonNull),
                    status: purchaseStatus,
                    paymentModeId: null,
                    taxableAmount: purchaseOrder.taxableAmount,
                    totalDiscount: purchaseOrder.totalDiscount,
                    totalTax: purchaseOrder.vat,
                    roundOff: purchaseOrder.roundOff,
                    totalAmount: purchaseOrder.TotalAmount,
                    bankId: purchaseOrder.bankId,
                    notes: purchaseOrder.notes,
                    termsAndCondition: purchaseOrder.termsAndCondition,
                    sign_type: purchaseOrder.sign_type,
                    signatureId: purchaseOrder.signatureId,
                    signatureImage: purchaseOrder.signatureImage,
                    signatureName: purchaseOrder.signatureName,
                    userId: purchaseOrder.userId,
                    billFrom: purchaseOrder.billFrom,
                    billTo: purchaseOrder.billTo,
                    currencyCode: purchaseOrder.currencyCode ?? null,
                    exchangeRate: null,
                },
            });
            await tx.purchaseOrder.update({
                where: { id: purchaseOrder.id },
                data: { status: 'completed' },
            });
            const settings = await tx.companySettings.findFirst({
                where: { userId },
            });
            const approvalsEnabled = settings?.approvalsEnabled ?? false;
            const poItems = normaliseItems(purchaseOrder.items);
            await applyPurchaseReceiptEffects(tx, created, poItems, {
                userId,
                status: purchaseStatus,
                landedCost: 0,
                receiptDate: created.purchaseDate ?? new Date(),
                approvalsEnabled,
            });
            return created;
        }));
        res.status(201).json({
            message: 'Purchase Order converted to Purchase successfully',
            data: purchase,
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        if (err instanceof Error && err.message === 'Purchase Order not found') {
            res.status(404).json({ message: err.message });
            return;
        }
        if ((0, documentNumbering_1.handleNumberConflict)(res, err, 'purchaseId'))
            return;
        console.error(err);
        res.status(500).json({
            message: 'Error converting Purchase Order to Purchase',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function updatePurchase(req, res) {
    const errors = (0, express_validator_1.validationResult)(req);
    if (!errors.isEmpty()) {
        res.status(400).json({ errors: errors.array() });
        return;
    }
    try {
        const authUserId = (0, tenantScope_1.requireUserId)(req);
        const body = req.body;
        const purchasePk = (body.id ?? body._id);
        if (!purchasePk) {
            res.status(400).json({ message: 'Purchase ID is required' });
            return;
        }
        const existingPurchase = await prisma_1.prisma.purchase.findFirst({
            where: { id: purchasePk, userId: authUserId, isDeleted: false },
        });
        if (!existingPurchase) {
            res.status(404).json({ message: 'Purchase not found' });
            return;
        }
        if (existingPurchase.approvalStatus === 'PENDING') {
            throw new PendingApprovalError('Purchase is pending approval — approve or reject it first');
        }
        const userId = authUserId;
        const billFrom = body.billFrom;
        const incomingContactId = typeof body.contactId === 'string' && body.contactId ? body.contactId : null;
        const rawLegacySupplier = (body.supplierId ?? body.billTo);
        const legacySupplierId = typeof rawLegacySupplier === 'string' && rawLegacySupplier ? rawLegacySupplier : null;
        const referenceNo = body.referenceNo;
        const purchaseDate = safeDate(body.purchaseDate) ?? existingPurchase.purchaseDate;
        const items = normaliseItems(body.items);
        const notes = body.notes;
        const termsAndCondition = body.termsAndCondition;
        const paymentMode = body.paymentMode;
        const subTotal = body.subTotal;
        const totalTax = body.totalTax;
        const totalDiscount = body.totalDiscount;
        const grandTotal = body.grandTotal;
        const signType = body.sign_type ?? existingPurchase.sign_type;
        const signatureIdInput = body.signatureId;
        const signatureName = body.signatureName;
        const checkNumber = body.checkNumber;
        const bank = body.bank;
        const reqStatus = body.status;
        const cdbParty = () => prisma_1.prisma;
        let resolvedContactId = existingPurchase.contactId ?? null;
        let resolvedSupplierId = existingPurchase.supplierId ?? null;
        if (!incomingContactId &&
            !legacySupplierId &&
            !existingPurchase.contactId &&
            !existingPurchase.supplierId) {
            res.status(422).json({ message: 'A contactId or a supplier (supplierId/billTo) is required.' });
            return;
        }
        if (incomingContactId) {
            const ownedContact = (await cdbParty().contact.findFirst({
                where: { id: incomingContactId, userId: authUserId, isDeleted: false },
                select: { id: true },
            }));
            if (!ownedContact) {
                res.status(404).json({ message: 'Contact not found' });
                return;
            }
            resolvedContactId = incomingContactId;
            resolvedSupplierId = null;
        }
        else if (legacySupplierId) {
            resolvedSupplierId = legacySupplierId;
            const contactRow = (await cdbParty().contact.findFirst({
                where: { legacySupplierId, userId: authUserId, isDeleted: false },
                select: { id: true },
            }));
            resolvedContactId = contactRow ? contactRow.id : null;
        }
        const [billFromUser, supplier] = await Promise.all([
            prisma_1.prisma.user.findUnique({ where: { id: billFrom } }),
            resolvedSupplierId
                ? prisma_1.prisma.supplier.findFirst({ where: { id: resolvedSupplierId, isDeleted: false } })
                : Promise.resolve(null),
        ]);
        if (!billFromUser) {
            res.status(422).json({ message: 'Invalid bill from user' });
            return;
        }
        if (resolvedSupplierId && !supplier) {
            res.status(422).json({ message: 'Invalid supplier' });
            return;
        }
        if (signType && !VALID_SIGN_TYPES.has(signType)) {
            res.status(400).json({ message: 'Invalid signature type' });
            return;
        }
        if (signType === 'eSignature') {
            if (!req.file && !existingPurchase.signatureImage) {
                res.status(400).json({ message: 'Signature image is required for eSignature' });
                return;
            }
            if (!signatureName && !existingPurchase.signatureName) {
                res.status(400).json({ message: 'Signature name is required for eSignature' });
                return;
            }
        }
        const serverTotals = (0, documentTotals_1.computeDocumentTotals)(items);
        (0, documentTotals_1.warnOnTotalsDivergence)('purchase', existingPurchase.id, asNumber(grandTotal, NaN), serverTotals.grandTotal);
        const calculatedSubTotal = serverTotals.subTotal;
        const calculatedTotalDiscount = serverTotals.totalDiscount;
        const calculatedTotalTax = serverTotals.totalTax;
        const calculatedGrandTotal = serverTotals.grandTotal;
        const cdbUP = () => prisma_1.prisma;
        const upContactId = existingPurchase.contactId;
        let upContactDefaultTreatment = null;
        if (upContactId) {
            const contactRow = (await cdbUP().contact.findFirst({
                where: { id: upContactId, userId: authUserId, isDeleted: false },
                select: { defaultTaxTreatment: true },
            }));
            if (contactRow)
                upContactDefaultTreatment = contactRow.defaultTaxTreatment;
        }
        const docTreatmentP = (0, taxTreatment_1.parseTaxTreatment)(body.taxTreatment) ??
            existingPurchase.taxTreatment ??
            upContactDefaultTreatment ??
            'STANDARD';
        const enforcedPurchase = (0, applyTreatment_1.applyDocumentTreatment)(docTreatmentP, calculatedTotalTax, items);
        const enforcedTotalTax = enforcedPurchase.tax;
        const enforcedItems = enforcedPurchase.items;
        const enforcedGrandTotal = docTreatmentP === 'STANDARD'
            ? calculatedGrandTotal
            : calculatedSubTotal + enforcedTotalTax - calculatedTotalDiscount;
        const status = reqStatus ?? existingPurchase.status ?? 'pending';
        const existingItems = Array.isArray(existingPurchase.items)
            ? existingPurchase.items
            : [];
        const newSignatureImage = signType === 'eSignature'
            ? req.file?.path ?? existingPurchase.signatureImage
            : null;
        const newSignatureName = signType === 'eSignature'
            ? signatureName ?? existingPurchase.signatureName
            : null;
        const newSignatureId = signType === 'digitalSignature'
            ? signatureIdInput ?? existingPurchase.signatureId
            : null;
        const updated = await prisma_1.prisma.$transaction(async (tx) => {
            if (existingPurchase.status !== 'new' &&
                existingPurchase.status !== 'cancelled') {
                for (const item of existingItems) {
                    const productId = item.productId ?? item.id;
                    if (!productId)
                        continue;
                    const qty = asNumber(item.qty, 0);
                    if (!qty)
                        continue;
                    await (0, stockAdjust_1.applyStockAdjustment)(tx, {
                        productId,
                        userId: (0, tenantScope_1.requireUserId)(req),
                        qtyDelta: -qty,
                        type: 'stock_out',
                        referenceType: 'purchase',
                        referenceId: existingPurchase.id,
                        extra: {
                            unitId: item.unit ?? null,
                            notes: `Stock reverted from purchase update ${existingPurchase.purchaseId ?? existingPurchase.id}`,
                            createdBy: (0, tenantScope_1.requireUserId)(req),
                        },
                    });
                }
            }
            const paidAgg = await tx.supplierPayment.aggregate({
                where: { purchaseId: existingPurchase.id, isVoided: false, isDeleted: false },
                _sum: { paidAmount: true },
            });
            const paidDec = new client_1.Prisma.Decimal(String(paidAgg._sum.paidAmount ?? 0));
            const totalDec = new client_1.Prisma.Decimal(String(enforcedGrandTotal));
            const balanceRawDec = totalDec.minus(paidDec);
            const balanceDec = balanceRawDec.lessThan(0) ? new client_1.Prisma.Decimal(0) : balanceRawDec;
            let derivedStatus = status;
            if (status !== 'new' && status !== 'cancelled') {
                if (paidDec.greaterThanOrEqualTo(totalDec.minus(0.005)) && paidDec.greaterThan(0.005)) {
                    derivedStatus = 'paid';
                }
                else if (paidDec.greaterThan(0.005)) {
                    derivedStatus = 'partially_paid';
                }
            }
            const updCurrencyCode = typeof body.currencyCode === 'string' && body.currencyCode
                ? body.currencyCode
                : undefined;
            const upd = await tx.purchase.update({
                where: { id: existingPurchase.id },
                data: {
                    supplierId: resolvedSupplierId,
                    contactId: resolvedContactId,
                    purchaseDate,
                    referenceNo: referenceNo ?? existingPurchase.referenceNo,
                    items: enforcedItems,
                    paymentModeId: paymentMode ?? existingPurchase.paymentModeId,
                    taxableAmount: toDecimal(calculatedSubTotal),
                    totalDiscount: toDecimal(calculatedTotalDiscount),
                    totalTax: toDecimal(enforcedTotalTax),
                    totalAmount: toDecimal(enforcedGrandTotal),
                    taxTreatment: docTreatmentP,
                    status: derivedStatus,
                    paidAmount: paidDec,
                    balanceAmount: balanceDec,
                    notes: notes ?? existingPurchase.notes,
                    termsAndCondition: termsAndCondition ?? existingPurchase.termsAndCondition,
                    sign_type: signType,
                    signatureId: newSignatureId,
                    signatureImage: newSignatureImage,
                    signatureName: newSignatureName,
                    checkNumber: checkNumber ?? existingPurchase.checkNumber,
                    bankId: bank ?? existingPurchase.bankId,
                    userId,
                    billFrom,
                    billTo: null,
                    ...(updCurrencyCode !== undefined ? { currencyCode: updCurrencyCode } : {}),
                },
            });
            if (status !== 'new' && status !== 'cancelled') {
                const landedCostNum = upd.landedCost != null ? asNumber(upd.landedCost, 0) : null;
                const inventoryLineParams = items.map((item) => ({
                    amount: asNumber(item.amount, asNumber(item.rate, 0) * asNumber(item.qty, 0)),
                    qty: asNumber(item.qty, 0),
                }));
                const landedAdditions = (0, inventoryValuation_1.computeLandedAdditions)(inventoryLineParams, landedCostNum);
                for (let itemIdx = 0; itemIdx < items.length; itemIdx++) {
                    const item = items[itemIdx];
                    const productId = item.productId ?? item.id;
                    if (!productId)
                        continue;
                    const qty = asNumber(item.qty, 0);
                    if (!qty)
                        continue;
                    const landedUnitCost = asNumber(item.rate, 0) + (landedAdditions[itemIdx] ?? 0);
                    await (0, stockAdjust_1.applyStockAdjustment)(tx, {
                        productId,
                        userId: (0, tenantScope_1.requireUserId)(req),
                        qtyDelta: qty,
                        type: 'stock_in',
                        referenceType: 'purchase',
                        referenceId: upd.id,
                        unitCost: landedUnitCost,
                        receiptDate: purchaseDate,
                        extra: {
                            unitId: item.unit ?? null,
                            notes: `Stock in from updated purchase ${upd.purchaseId ?? upd.id}`,
                            createdBy: (0, tenantScope_1.requireUserId)(req),
                        },
                    });
                }
            }
            {
                await (0, ledgerPosting_1.voidDocument)(tx, {
                    userId,
                    sourceType: 'Purchase',
                    sourceId: upd.id,
                    event: 'received',
                });
                if (derivedStatus !== 'cancelled') {
                    await postPurchaseLedger(tx, upd, userId);
                }
            }
            await tx.customFieldValue.deleteMany({
                where: { module: 'purchase', recordId: upd.id },
            });
            const files = Array.isArray(req.files)
                ? req.files
                : [];
            await insertCustomFieldValues(tx, upd.id, userId, body.customFields, files);
            return upd;
        });
        res.status(200).json({
            message: 'Purchase updated successfully',
            data: { purchase: updated },
        });
        if (supplier?.supplier_email && process.env.SMTP_EMAIL && process.env.SMTP_PASSWORD) {
            try {
                await mailerModule.sendMail({
                    to: supplier.supplier_email,
                    subject: 'Purchase Updated',
                    html: `
            <h3>Hello ${supplier.supplier_name},</h3>
            <p>A purchase has been updated.</p>
            <p><strong>Reference No:</strong> ${updated.referenceNo ?? ''}</p>
            <p><strong>Total Amount:</strong> ${Number(updated.totalAmount)}</p>
            <p>Purchase Date: ${new Date(updated.purchaseDate).toLocaleDateString()}</p>
            <br>
            <p>Best Regards,<br>Your Company</p>
          `,
                });
            }
            catch (emailErr) {
                console.error('Failed to send purchase update email:', emailErr instanceof Error ? emailErr.message : String(emailErr));
            }
        }
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        if (handlePendingApproval(res, err))
            return;
        if ((0, httpErrors_1.handleLedgerError)(res, err))
            return;
        console.error(err);
        res.status(500).json({
            message: 'Error updating purchase',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function getAllPurchases(req, res) {
    try {
        const scope = (0, tenantScope_1.tenantScope)(req);
        const { page = '1', limit = '10', status, search = '', startDate, endDate, paymentMode, dueStartDate, dueEndDate, } = req.query;
        const pageN = Number(page);
        const limitN = Number(limit);
        const skip = (pageN - 1) * limitN;
        const where = { ...scope };
        if (status) {
            const statuses = status
                .split(',')
                .map((s) => s.trim().toLowerCase())
                .filter((s) => VALID_STATUSES.has(s));
            if (statuses.length === 1)
                where.status = statuses[0];
            else if (statuses.length > 1)
                where.status = { in: statuses };
        }
        if (paymentMode)
            where.paymentModeId = paymentMode;
        if (startDate || endDate) {
            where.purchaseDate = {};
            if (startDate)
                where.purchaseDate.gte = new Date(startDate);
            if (endDate)
                where.purchaseDate.lte = new Date(endDate);
        }
        if (dueStartDate || dueEndDate) {
            where.dueDate = {};
            if (dueStartDate)
                where.dueDate.gte = new Date(dueStartDate);
            if (dueEndDate)
                where.dueDate.lte = new Date(dueEndDate);
        }
        if (search) {
            where.OR = [
                { purchaseId: { contains: search } },
                { purchaseOrderId: { contains: search } },
                { referenceNo: { contains: search } },
                { notes: { contains: search } },
            ];
        }
        const [total, purchases] = await Promise.all([
            prisma_1.prisma.purchase.count({ where }),
            prisma_1.prisma.purchase.findMany({
                where,
                include: {
                    contact: {
                        select: { id: true, firstName: true, lastName: true, organisation: true, email: true, mobile: true },
                    },
                    supplier: {
                        select: { id: true, supplier_name: true, supplier_email: true, supplier_phone: true, profileImage: true },
                    },
                    user: {
                        select: { id: true, firstName: true, lastName: true, email: true, phone: true },
                    },
                    billFromUser: {
                        select: {
                            id: true,
                            firstName: true,
                            lastName: true,
                            email: true,
                            phone: true,
                            profileImage: true,
                        },
                    },
                    billToUser: {
                        select: {
                            id: true,
                            firstName: true,
                            lastName: true,
                            email: true,
                            phone: true,
                            profileImage: true,
                        },
                    },
                    bank: {
                        select: {
                            id: true,
                            bankName: true,
                            accountNumber: true,
                            accountHoldername: true,
                            IFSCCode: true,
                        },
                    },
                    paymentMode: {
                        select: { id: true, name: true, slug: true, status: true },
                    },
                    signature: {
                        select: { id: true, signatureName: true, signatureImage: true },
                    },
                },
                orderBy: { createdAt: 'desc' },
                skip,
                take: limitN,
            }),
        ]);
        const purchaseModule = await prisma_1.prisma.module.findFirst({
            where: { moduleSlug: 'purchases' },
        });
        let tableFields = [];
        if (purchaseModule) {
            tableFields = await prisma_1.prisma.customField.findMany({
                where: { moduleId: purchaseModule.id, showInTable: true, deletedAt: null },
                select: { id: true, fieldSlug: true, labelName: true },
            });
        }
        const purchaseIds = purchases.map((p) => p.id);
        const customValues = purchaseIds.length > 0
            ? await prisma_1.prisma.customFieldValue.findMany({
                where: { module: 'purchase', recordId: { in: purchaseIds } },
            })
            : [];
        const customValueMap = {};
        for (const v of customValues) {
            if (!customValueMap[v.recordId])
                customValueMap[v.recordId] = {};
            customValueMap[v.recordId][v.customFieldId] = v.value;
        }
        const baseUrl = buildBaseUrl(req);
        const formattedPurchases = purchases.map((purchase) => {
            const signatureImageUrl = purchase.signatureImage
                ? `${baseUrl}${purchase.signatureImage.replace(/\\/g, '/')}`
                : null;
            const signatureDetails = purchase.sign_type === 'eSignature'
                ? { name: purchase.signatureName || null, image: signatureImageUrl }
                : purchase.signature
                    ? {
                        id: purchase.signature.id,
                        name: purchase.signature.signatureName || null,
                    }
                    : null;
            const customFieldsObject = {};
            const purchaseValues = customValueMap[purchase.id] ?? {};
            tableFields.forEach((field) => {
                customFieldsObject[field.fieldSlug] = purchaseValues[field.id] ?? null;
            });
            const itemsArr = Array.isArray(purchase.items)
                ? purchase.items
                : [];
            const contactVendor = purchase.contact
                ? {
                    id: purchase.contact.id,
                    name: (0, contactIdentity_1.resolveDisplayName)(purchase.contact),
                    email: purchase.contact.email ?? null,
                    phone: purchase.contact.mobile ?? null,
                }
                : null;
            const contactBillTo = purchase.contact
                ? {
                    ...formatPartyDetails({
                        id: purchase.contact.id,
                        firstName: purchase.contact.firstName ?? '',
                        lastName: purchase.contact.lastName ?? null,
                        email: purchase.contact.email ?? '',
                        phone: purchase.contact.mobile ?? null,
                    }, baseUrl),
                    name: (0, contactIdentity_1.resolveDisplayName)(purchase.contact),
                }
                : null;
            const vendorFormatted = contactVendor
                ?? (purchase.supplier
                    ? { id: purchase.supplier.id, name: purchase.supplier.supplier_name, email: purchase.supplier.supplier_email, phone: purchase.supplier.supplier_phone }
                    : null);
            const billToParty = contactBillTo
                ?? (purchase.supplier
                    ? formatSupplierParty(purchase.supplier, baseUrl)
                    : formatPartyDetails(purchase.billToUser, baseUrl));
            return {
                id: purchase.id,
                purchaseId: purchase.purchaseId,
                purchaseOrderId: purchase.purchaseOrderId,
                contactId: purchase.contactId ?? null,
                vendor: vendorFormatted,
                user: formatUser(purchase.user),
                purchaseDate: formatDateShort(purchase.purchaseDate),
                dueDate: formatDateShort(purchase.dueDate),
                referenceNo: purchase.referenceNo,
                status: purchase.status,
                paymentMode: formatPaymentMode(purchase.paymentMode),
                taxableAmount: Number(purchase.taxableAmount),
                totalDiscount: Number(purchase.totalDiscount ?? 0),
                totalTax: Number(purchase.totalTax ?? 0),
                totalAmount: Number(purchase.totalAmount),
                paidAmount: Number(purchase.paidAmount ?? 0),
                balanceAmount: Number(purchase.balanceAmount ?? 0),
                itemsCount: itemsArr.length,
                billFrom: formatPartyDetails(purchase.billFromUser, baseUrl),
                billTo: billToParty,
                notes: purchase.notes,
                termsAndCondition: purchase.termsAndCondition,
                sign_type: purchase.sign_type,
                signature: signatureDetails,
                bank: formatBank(purchase.bank),
                checkNumber: purchase.checkNumber,
                customFields: customFieldsObject,
                currencyCode: purchase.currencyCode ?? null,
                taxTreatment: purchase.taxTreatment ?? null,
                createdAt: formatDateShort(purchase.createdAt),
                updatedAt: formatDateShort(purchase.updatedAt),
            };
        });
        res.status(200).json({
            success: true,
            message: 'Purchases retrieved successfully',
            data: {
                purchases: formattedPurchases,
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
        console.error('Get all purchases error:', err);
        res.status(500).json({
            message: 'Error fetching purchases',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function listPurchasesMinimal(req, res) {
    try {
        const scope = (0, tenantScope_1.tenantScope)(req);
        const { search = '' } = req.query;
        const where = {
            ...scope,
            status: { in: ['pending', 'partially_paid', 'paid', 'completed'] },
        };
        if (search) {
            where.OR = [
                { purchaseId: { contains: search } },
                { purchaseOrderId: { contains: search } },
                { referenceNo: { contains: search } },
            ];
        }
        const purchases = await prisma_1.prisma.purchase.findMany({
            where,
            select: {
                id: true,
                purchaseId: true,
                referenceNo: true,
                purchaseDate: true,
                status: true,
                totalAmount: true,
                currencyCode: true,
                contact: { select: { id: true, organisation: true, firstName: true, lastName: true, email: true, mobile: true, telephone: true, image: true } },
                supplier: { select: { id: true, supplier_name: true } },
            },
            orderBy: { createdAt: 'desc' },
            take: search ? undefined : 20,
        });
        const purchaseIds = purchases.map((p) => p.id);
        const payments = purchaseIds.length > 0
            ? await prisma_1.prisma.supplierPayment.findMany({
                where: { purchaseId: { in: purchaseIds }, isDeleted: false, isVoided: false },
                select: {
                    purchaseId: true,
                    amount: true,
                    paidAmount: true,
                    dueAmount: true,
                    paymentDate: true,
                },
            })
            : [];
        const paymentMap = {};
        for (const p of payments) {
            paymentMap[p.purchaseId] = {
                amount: Number(p.amount),
                paidAmount: Number(p.paidAmount),
                dueAmount: Number(p.dueAmount),
                paymentDate: p.paymentDate,
            };
        }
        const formatted = purchases.map((purchase) => {
            const paymentInfo = paymentMap[purchase.id] ?? null;
            const vendor = purchase.contact
                ? { id: purchase.contact.id, name: (0, contactIdentity_1.resolveDisplayName)(purchase.contact) }
                : purchase.supplier
                    ? { id: purchase.supplier.id, name: purchase.supplier.supplier_name }
                    : null;
            return {
                id: purchase.id,
                purchaseId: purchase.purchaseId,
                referenceNo: purchase.referenceNo,
                purchaseDate: purchase.purchaseDate,
                status: purchase.status,
                totalAmount: Number(purchase.totalAmount),
                currencyCode: purchase.currencyCode ?? null,
                vendor,
                payment: paymentInfo
                    ? {
                        amount: paymentInfo.amount,
                        paidAmount: paymentInfo.paidAmount,
                        dueAmount: paymentInfo.dueAmount,
                        paymentDate: paymentInfo.paymentDate,
                    }
                    : null,
            };
        });
        res.status(200).json({
            success: true,
            message: search
                ? 'Search results for paid purchases retrieved successfully'
                : 'Last 20 paid purchases retrieved successfully',
            data: formatted,
            meta: {
                count: purchases.length,
                isSearchResult: Boolean(search),
            },
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('List minimal purchases error:', err);
        res.status(500).json({
            success: false,
            message: 'Error fetching purchases',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function listPurchasesPending(req, res) {
    try {
        const scope = (0, tenantScope_1.tenantScope)(req);
        const { search = '' } = req.query;
        const trimmed = search.trim();
        const where = { ...scope };
        if (trimmed) {
            where.OR = [
                { purchaseId: { contains: trimmed } },
                { referenceNo: { contains: trimmed } },
            ];
        }
        const purchases = await prisma_1.prisma.purchase.findMany({
            where,
            select: {
                id: true,
                purchaseId: true,
                referenceNo: true,
                purchaseDate: true,
                status: true,
                totalAmount: true,
                supplierId: true,
                contact: { select: { id: true, firstName: true, lastName: true, organisation: true } },
                supplier: { select: { id: true, supplier_name: true } },
                billToUser: { select: { id: true, firstName: true, lastName: true } },
            },
            orderBy: { createdAt: 'desc' },
            take: trimmed ? undefined : 20,
        });
        if (purchases.length === 0) {
            res.status(200).json({
                success: true,
                message: 'No pending purchases found',
                data: [],
                meta: {
                    count: 0,
                    isSearchResult: Boolean(trimmed),
                },
            });
            return;
        }
        const purchaseIds = purchases.map((p) => p.id);
        const payments = await prisma_1.prisma.supplierPayment.findMany({
            where: { purchaseId: { in: purchaseIds }, isDeleted: false, isVoided: false },
            select: {
                purchaseId: true,
                amount: true,
                paidAmount: true,
                dueAmount: true,
            },
        });
        const aggregation = {};
        for (const p of payments) {
            if (!aggregation[p.purchaseId]) {
                aggregation[p.purchaseId] = { amount: 0, paidAmount: 0, dueAmount: 0 };
            }
            aggregation[p.purchaseId].amount += Number(p.amount) || 0;
            aggregation[p.purchaseId].paidAmount += Number(p.paidAmount) || 0;
            aggregation[p.purchaseId].dueAmount += Number(p.dueAmount) || 0;
        }
        const formatted = purchases.reduce((acc, purchase) => {
            const paymentInfo = aggregation[purchase.id];
            const totalAmountNum = Number(purchase.totalAmount);
            const calculatedDueAmount = totalAmountNum - (paymentInfo?.paidAmount ?? 0);
            if (calculatedDueAmount <= 0)
                return acc;
            const vendorName = purchase.contact
                ? (purchase.contact.organisation?.trim() || `${purchase.contact.firstName || ''} ${purchase.contact.lastName || ''}`.trim())
                : purchase.supplier
                    ? (purchase.supplier.supplier_name || '')
                    : purchase.billToUser
                        ? `${purchase.billToUser.firstName || ''} ${purchase.billToUser.lastName || ''}`.trim()
                        : null;
            const vendorId = purchase.contact?.id ?? purchase.supplier?.id ?? purchase.billToUser?.id ?? null;
            acc.push({
                id: purchase.id,
                purchaseId: purchase.purchaseId,
                referenceNo: purchase.referenceNo,
                purchaseDate: purchase.purchaseDate,
                status: purchase.status,
                totalAmount: Number(purchase.totalAmount),
                vendor: vendorId ? { id: vendorId, name: vendorName } : null,
                payment: paymentInfo
                    ? {
                        amount: paymentInfo.amount,
                        paidAmount: paymentInfo.paidAmount,
                        dueAmount: calculatedDueAmount,
                        paymentDate: null,
                    }
                    : {
                        amount: 0,
                        paidAmount: 0,
                        dueAmount: totalAmountNum,
                        paymentDate: null,
                    },
            });
            return acc;
        }, []);
        res.status(200).json({
            success: true,
            message: trimmed
                ? 'Search results for pending purchases retrieved successfully'
                : 'Pending purchases retrieved successfully',
            data: formatted,
            meta: {
                count: formatted.length,
                isSearchResult: Boolean(trimmed),
            },
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('List pending purchases error:', err);
        res.status(500).json({
            success: false,
            message: 'Error fetching pending purchases',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function getPurchaseById(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const baseUrl = buildBaseUrl(req);
        const purchase = await prisma_1.prisma.purchase.findFirst({
            where: { id, userId },
            include: {
                contact: {
                    select: { id: true, firstName: true, lastName: true, organisation: true, email: true, mobile: true, vatRegNumber: true, gstin: true, addressLine1: true, addressLine2: true, addressLine3: true, town: true, region: true, postcode: true, country: true },
                },
                supplier: {
                    select: { id: true, supplier_name: true, supplier_email: true, supplier_phone: true, profileImage: true },
                },
                user: {
                    select: { id: true, firstName: true, lastName: true, email: true, phone: true },
                },
                billFromUser: {
                    select: {
                        id: true,
                        firstName: true,
                        lastName: true,
                        email: true,
                        phone: true,
                        address: true,
                        profileImage: true,
                    },
                },
                billToUser: {
                    select: {
                        id: true,
                        firstName: true,
                        lastName: true,
                        email: true,
                        phone: true,
                        address: true,
                        profileImage: true,
                    },
                },
                bank: {
                    select: {
                        id: true,
                        bankName: true,
                        accountNumber: true,
                        accountHoldername: true,
                        IFSCCode: true,
                        branchName: true,
                    },
                },
                paymentMode: {
                    select: { id: true, name: true, slug: true, status: true },
                },
                signature: {
                    select: { id: true, signatureName: true, signatureImage: true, createdAt: true },
                },
            },
        });
        if (!purchase) {
            res.status(404).json({ success: false, message: 'Purchase not found' });
            return;
        }
        const purchaseModule = await prisma_1.prisma.module.findFirst({
            where: { moduleSlug: 'purchases' },
        });
        const customFieldsObject = {};
        if (purchaseModule) {
            const fields = await prisma_1.prisma.customField.findMany({
                where: { moduleId: purchaseModule.id, deletedAt: null },
                select: { id: true, fieldSlug: true, labelName: true },
            });
            const values = await prisma_1.prisma.customFieldValue.findMany({
                where: { module: 'purchase', recordId: purchase.id },
            });
            const valueMap = {};
            values.forEach((v) => {
                valueMap[v.customFieldId] = v.value;
            });
            fields.forEach((field) => {
                customFieldsObject[field.fieldSlug] = valueMap[field.id] ?? null;
            });
        }
        const rawItems = Array.isArray(purchase.items)
            ? purchase.items
            : [];
        const taxGroupIds = Array.from(new Set(rawItems
            .map((i) => i.tax_group_id)
            .filter((v) => typeof v === 'string' && v.length > 0)));
        const taxGroups = taxGroupIds.length > 0
            ? await prisma_1.prisma.taxGroup.findMany({
                where: { id: { in: taxGroupIds } },
                select: { id: true, tax_name: true },
            })
            : [];
        const taxGroupMap = {};
        for (const g of taxGroups) {
            taxGroupMap[g.id] = { id: g.id, name: g.tax_name };
        }
        const formattedItems = rawItems.map((item) => ({
            id: item.id,
            name: item.name,
            unit: item.unit,
            qty: item.qty,
            rate: item.rate,
            discount: item.discount,
            tax: item.tax,
            tax_group: item.tax_group_id && taxGroupMap[item.tax_group_id]
                ? taxGroupMap[item.tax_group_id]
                : null,
            discount_type: item.discount_type,
            discount_value: item.discount_value,
            amount: item.amount,
            taxes: item.taxes ?? [],
            totalTax: item.totalTax,
        }));
        let signatureDetails = null;
        if (purchase.sign_type === 'eSignature') {
            signatureDetails = {
                name: purchase.signatureName || null,
                image: purchase.signatureImage
                    ? `${baseUrl}${purchase.signatureImage.replace(/\\/g, '/')}`
                    : null,
                type: 'eSignature',
            };
        }
        else if (purchase.signature) {
            signatureDetails = {
                id: purchase.signature.id,
                name: purchase.signature.signatureName || null,
                image: purchase.signature.signatureImage
                    ? `${baseUrl}${purchase.signature.signatureImage.replace(/\\/g, '/')}`
                    : null,
                createdAt: purchase.signature.createdAt,
                type: 'digitalSignature',
            };
        }
        const contactVendor = purchase.contact
            ? {
                id: purchase.contact.id,
                name: (0, contactIdentity_1.resolveDisplayName)(purchase.contact),
                email: purchase.contact.email ?? null,
                phone: purchase.contact.mobile ?? null,
                vatRegNumber: purchase.contact.vatRegNumber ?? null,
                gstin: purchase.contact.gstin ?? null,
            }
            : null;
        const contactBillTo = purchase.contact
            ? {
                id: purchase.contact.id,
                name: (0, contactIdentity_1.resolveDisplayName)(purchase.contact),
                email: purchase.contact.email ?? null,
                phone: purchase.contact.mobile ?? null,
                address: buildContactAddressLine(purchase.contact) || null,
                profileImage: '',
                vatRegNumber: purchase.contact.vatRegNumber ?? null,
                gstin: purchase.contact.gstin ?? null,
            }
            : null;
        const vendorFormatted = contactVendor
            ?? (purchase.supplier
                ? { id: purchase.supplier.id, name: purchase.supplier.supplier_name, email: purchase.supplier.supplier_email, phone: purchase.supplier.supplier_phone }
                : null);
        const billToParty = contactBillTo
            ?? (purchase.supplier
                ? formatSupplierParty(purchase.supplier, baseUrl, true)
                : formatPartyDetails(purchase.billToUser, baseUrl, true));
        const responseData = {
            id: purchase.id,
            purchaseId: purchase.purchaseId,
            purchaseOrderId: purchase.purchaseOrderId,
            contactId: purchase.contactId ?? null,
            vendor: vendorFormatted,
            user: formatUser(purchase.user),
            purchaseDate: purchase.purchaseDate,
            dueDate: purchase.dueDate,
            referenceNo: purchase.referenceNo,
            status: purchase.status,
            paymentMode: formatPaymentMode(purchase.paymentMode),
            taxableAmount: Number(purchase.taxableAmount),
            totalDiscount: Number(purchase.totalDiscount ?? 0),
            totalTax: Number(purchase.totalTax ?? 0),
            totalAmount: Number(purchase.totalAmount),
            paidAmount: Number(purchase.paidAmount ?? 0),
            balanceAmount: Number(purchase.balanceAmount ?? 0),
            items: formattedItems,
            billFrom: formatPartyDetails(purchase.billFromUser, baseUrl, true),
            billTo: billToParty,
            notes: purchase.notes,
            termsAndCondition: purchase.termsAndCondition,
            sign_type: purchase.sign_type,
            signature: signatureDetails,
            bank: formatBank(purchase.bank, true),
            checkNumber: purchase.checkNumber,
            roundOff: purchase.roundOff,
            customFields: customFieldsObject,
            currencyCode: purchase.currencyCode ?? null,
            taxTreatment: purchase.taxTreatment ?? null,
            createdAt: purchase.createdAt,
            updatedAt: purchase.updatedAt,
        };
        res.status(200).json({
            success: true,
            message: 'Purchase retrieved successfully',
            data: responseData,
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('Get purchase by ID error:', err);
        res.status(500).json({
            success: false,
            message: 'Error retrieving purchase',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function updatePurchaseStatus(req, res) {
    try {
        const authUserId = (0, tenantScope_1.requireUserId)(req);
        const { status, sp_amount, sp_paid_amount, sp_referenceNumber, sp_paymentDate, sp_paymentMode, sp_notes, } = req.body;
        const { id } = req.params;
        if (!status || !VALID_STATUSES.has(status)) {
            res.status(400).json({ success: false, message: 'Invalid status value' });
            return;
        }
        const newStatus = status;
        const existing = await prisma_1.prisma.purchase.findFirst({ where: { id, userId: authUserId } });
        if (!existing) {
            res.status(404).json({ success: false, message: 'Purchase not found' });
            return;
        }
        if (existing.approvalStatus === 'PENDING') {
            throw new PendingApprovalError('Purchase is pending approval — approve or reject it first');
        }
        let paidAmount = Number(existing.paidAmount);
        let balanceAmount = Number(existing.balanceAmount);
        if (newStatus === 'paid' || newStatus === 'partially_paid') {
            if (sp_amount && sp_paid_amount) {
                if (sp_paid_amount === sp_amount) {
                    paidAmount = sp_paid_amount;
                    balanceAmount = 0;
                }
                else {
                    paidAmount = sp_paid_amount;
                    balanceAmount = sp_amount - sp_paid_amount;
                }
            }
            else if (newStatus === 'paid') {
                paidAmount = Number(existing.totalAmount);
                balanceAmount = 0;
            }
        }
        const updated = await prisma_1.prisma.$transaction(async (tx) => {
            const upd = await tx.purchase.update({
                where: { id: existing.id },
                data: {
                    status: newStatus,
                    paidAmount: toDecimal(paidAmount),
                    balanceAmount: toDecimal(balanceAmount),
                },
                include: {
                    user: {
                        select: { id: true, firstName: true, lastName: true, email: true, phone: true },
                    },
                    billFromUser: {
                        select: {
                            id: true,
                            firstName: true,
                            lastName: true,
                            email: true,
                            phone: true,
                            profileImage: true,
                        },
                    },
                    billToUser: {
                        select: {
                            id: true,
                            firstName: true,
                            lastName: true,
                            email: true,
                            phone: true,
                            profileImage: true,
                        },
                    },
                    bank: {
                        select: {
                            id: true,
                            bankName: true,
                            accountNumber: true,
                            accountHoldername: true,
                            IFSCCode: true,
                        },
                    },
                },
            });
            if (upd.purchaseOrderId) {
                const poStatus = newStatus === 'paid'
                    ? 'completed'
                    : newStatus === 'cancelled'
                        ? 'cancelled'
                        : 'pending';
                await tx.purchaseOrder.updateMany({
                    where: { id: upd.purchaseOrderId },
                    data: { status: poStatus },
                });
            }
            if (newStatus === 'paid' || newStatus === 'partially_paid') {
                const existingSP = await tx.supplierPayment.findFirst({
                    where: { purchaseId: upd.id },
                });
                if (existingSP) {
                    await tx.supplierPayment.update({
                        where: { id: existingSP.id },
                        data: {
                            referenceNumber: sp_referenceNumber ?? existingSP.referenceNumber,
                            paymentDate: safeDate(sp_paymentDate) ?? existingSP.paymentDate,
                            paymentModeId: sp_paymentMode ?? existingSP.paymentModeId,
                            amount: asNumber(sp_amount, Number(upd.totalAmount)),
                            paidAmount: asNumber(sp_paid_amount, paidAmount),
                            dueAmount: balanceAmount,
                            notes: sp_notes ?? existingSP.notes,
                        },
                    });
                }
                else {
                    await tx.supplierPayment.create({
                        data: {
                            purchaseId: upd.id,
                            supplierId: (upd.supplierId ?? upd.billTo),
                            referenceNumber: sp_referenceNumber ?? '',
                            paymentDate: safeDate(sp_paymentDate) ?? new Date(),
                            paymentModeId: sp_paymentMode ?? upd.paymentModeId,
                            sourceType: 'BANK',
                            amount: asNumber(sp_amount, Number(upd.totalAmount)),
                            paidAmount: asNumber(sp_paid_amount, paidAmount),
                            dueAmount: balanceAmount,
                            notes: sp_notes ?? '',
                            createdBy: authUserId,
                        },
                    });
                }
            }
            const prevStatus = existing.status;
            const wasStocked = prevStatus !== 'new' && prevStatus !== 'cancelled';
            const willBeStocked = newStatus !== 'new' && newStatus !== 'cancelled';
            const stItems = Array.isArray(upd.items)
                ? upd.items
                : [];
            if (prevStatus !== newStatus && !wasStocked && willBeStocked) {
                const inventoryLineParams = stItems.map((item) => ({
                    amount: asNumber(item.amount, asNumber(item.rate, 0) * asNumber(item.qty, 0)),
                    qty: asNumber(item.qty, 0),
                }));
                const landedCostNum = upd.landedCost != null ? asNumber(upd.landedCost, 0) : null;
                const landedAdditions = (0, inventoryValuation_1.computeLandedAdditions)(inventoryLineParams, landedCostNum);
                for (let itemIdx = 0; itemIdx < stItems.length; itemIdx++) {
                    const item = stItems[itemIdx];
                    const productId = item.productId ?? item.id;
                    if (!productId)
                        continue;
                    const qty = asNumber(item.qty, 0);
                    if (!qty)
                        continue;
                    const landedUnitCost = asNumber(item.rate, 0) + (landedAdditions[itemIdx] ?? 0);
                    await (0, stockAdjust_1.applyStockAdjustment)(tx, {
                        productId,
                        userId: upd.userId,
                        qtyDelta: qty,
                        type: 'stock_in',
                        referenceType: 'purchase',
                        referenceId: upd.id,
                        unitCost: landedUnitCost,
                        receiptDate: upd.purchaseDate ?? new Date(),
                        extra: {
                            unitId: item.unit ?? null,
                            notes: `Stock in from purchase ${upd.purchaseId ?? upd.id}`,
                            createdBy: authUserId,
                        },
                    });
                }
                await postPurchaseLedger(tx, upd, upd.userId);
            }
            else if (prevStatus !== newStatus && wasStocked && newStatus === 'cancelled') {
                for (const item of stItems) {
                    const productId = item.productId ?? item.id;
                    if (!productId)
                        continue;
                    const qty = asNumber(item.qty, 0);
                    if (!qty)
                        continue;
                    await (0, stockAdjust_1.applyStockAdjustment)(tx, {
                        productId,
                        userId: upd.userId,
                        qtyDelta: -qty,
                        type: 'stock_out',
                        referenceType: 'purchase',
                        referenceId: upd.id,
                        extra: {
                            unitId: item.unit ?? null,
                            notes: `Stock reversed from purchase cancellation ${upd.purchaseId ?? upd.id}`,
                            createdBy: authUserId,
                        },
                    });
                }
                await (0, ledgerPosting_1.voidDocument)(tx, {
                    userId: authUserId,
                    sourceType: 'Purchase',
                    sourceId: upd.id,
                    event: 'received',
                });
            }
            return upd;
        });
        const items = Array.isArray(updated.items)
            ? updated.items
            : [];
        const productIds = Array.from(new Set(items
            .map((i) => i.productId ?? i.id)
            .filter((v) => typeof v === 'string' && v.length > 0)));
        const products = productIds.length > 0
            ? await prisma_1.prisma.product.findMany({
                where: { id: { in: productIds } },
                select: { id: true, name: true, code: true, description: true },
            })
            : [];
        const productMap = {};
        for (const p of products)
            productMap[p.id] = p;
        const responseData = {
            id: updated.id,
            purchaseId: updated.purchaseId,
            purchaseOrderId: updated.purchaseOrderId,
            purchaseDate: formatDateShort(updated.purchaseDate),
            dueDate: formatDateShort(updated.dueDate),
            referenceNo: updated.referenceNo,
            status: updated.status,
            paymentMode: updated.paymentModeId,
            taxableAmount: Number(updated.taxableAmount),
            totalDiscount: Number(updated.totalDiscount ?? 0),
            totalTax: Number(updated.totalTax ?? 0),
            totalAmount: Number(updated.totalAmount),
            paidAmount: Number(updated.paidAmount ?? 0),
            balanceAmount: Number(updated.balanceAmount ?? 0),
            items: items.map((item) => {
                const pid = item.productId ?? item.id;
                const prod = pid ? productMap[pid] : undefined;
                return {
                    id: prod?.id ?? null,
                    product: prod
                        ? {
                            id: prod.id,
                            name: prod.name,
                            sku: prod.code,
                            description: prod.description,
                        }
                        : null,
                    name: item.name,
                    unit: item.unit,
                    qty: item.qty,
                    rate: item.rate,
                    discount: item.discount,
                    tax: item.tax,
                    discount_type: item.discount_type,
                    discount_value: item.discount_value,
                    amount: item.amount,
                };
            }),
            notes: updated.notes,
            termsAndCondition: updated.termsAndCondition,
            sign_type: updated.sign_type,
            checkNumber: updated.checkNumber,
            createdAt: formatDateShort(updated.createdAt),
            updatedAt: formatDateShort(updated.updatedAt),
        };
        res.status(200).json({
            success: true,
            message: 'Purchase status updated successfully',
            data: responseData,
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        if (handlePendingApproval(res, err))
            return;
        if ((0, httpErrors_1.handleLedgerError)(res, err))
            return;
        console.error('Update purchase status error:', err);
        res.status(500).json({
            success: false,
            message: 'Error updating purchase status',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function deletePurchase(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const existing = await prisma_1.prisma.purchase.findFirst({ where: { id, userId } });
        if (!existing) {
            res.status(404).json({ message: 'Purchase not found' });
            return;
        }
        const purchase = await prisma_1.prisma.$transaction(async (tx) => {
            if (existing.status !== 'new' && existing.status !== 'cancelled') {
                const existingItems = Array.isArray(existing.items)
                    ? existing.items
                    : [];
                for (const item of existingItems) {
                    const productId = item.productId ?? item.id;
                    if (!productId)
                        continue;
                    const qty = asNumber(item.qty, 0);
                    if (!qty)
                        continue;
                    await (0, stockAdjust_1.applyStockAdjustment)(tx, {
                        productId,
                        userId,
                        qtyDelta: -qty,
                        type: 'stock_out',
                        referenceType: 'purchase',
                        referenceId: id,
                        extra: {
                            unitId: item.unit ?? null,
                            notes: `Stock reverted from purchase delete ${existing.purchaseId ?? id}`,
                            createdBy: userId,
                        },
                    });
                }
            }
            if (!existing.isDeleted) {
                const payments = await tx.supplierPayment.findMany({
                    where: { purchaseId: id, isVoided: false, isDeleted: false },
                    include: { bank: true },
                });
                for (const payment of payments) {
                    await (0, voidPaymentEffects_1.reverseSupplierPaymentEffects)(tx, {
                        userId,
                        payment,
                        remarks: `Void of supplier payment ${payment.id} (purchase deleted)`,
                    });
                    await tx.supplierPayment.update({
                        where: { id: payment.id },
                        data: {
                            isVoided: true,
                            voidedById: userId,
                            voidedAt: new Date(),
                            voidReason: 'Purchase deleted',
                        },
                    });
                }
            }
            await (0, ledgerPosting_1.reverseDocument)(tx, {
                userId,
                sourceType: 'Purchase',
                sourceId: id,
                event: 'received',
            });
            return tx.purchase.update({
                where: { id },
                data: { isDeleted: true },
            });
        });
        res.status(200).json({
            message: 'Purchase deleted successfully',
            data: purchase,
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        if ((0, httpErrors_1.handleLedgerError)(res, err))
            return;
        console.error(err);
        res.status(500).json({
            message: 'Error deleting purchase',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function createSupplierPayment(req, res) {
    const errors = (0, express_validator_1.validationResult)(req);
    if (!errors.isEmpty()) {
        res.status(400).json({ errors: errors.array() });
        return;
    }
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { purchaseId, amount, paymentDate, paymentMode, referenceNumber, notes, bankId, } = req.body;
        if (!purchaseId || amount === undefined) {
            res.status(400).json({ message: 'Required fields missing' });
            return;
        }
        const purchase = await prisma_1.prisma.purchase.findFirst({ where: { id: purchaseId, userId } });
        if (!purchase) {
            res.status(404).json({ message: 'Purchase not found' });
            return;
        }
        const paymentAmount = asNumber(amount, 0);
        const result = await prisma_1.prisma.$transaction(async (tx) => {
            let bankTransaction = null;
            if (bankId && paymentMode) {
                const bank = await tx.bankDetail.findFirst({ where: { id: bankId, userId } });
                const paymentModeDoc = await tx.paymentMode.findUnique({
                    where: { id: paymentMode },
                });
                if (bank && paymentModeDoc) {
                    const transactionType = paymentModeDoc.slug?.toLowerCase() === 'cash'
                        ? 'WITHDRAWAL'
                        : 'TRANSFER_OUT';
                    const balanceBefore = Number(bank.currentBalance ?? 0);
                    const newBalance = balanceBefore - paymentAmount;
                    await tx.bankDetail.update({
                        where: { id: bank.id },
                        data: {
                            currentBalance: toDecimal(newBalance),
                            asOnDate: new Date(),
                        },
                    });
                    bankTransaction = await tx.bankTransaction.create({
                        data: {
                            bankAccountId: bank.id,
                            transactionDate: safeDate(paymentDate) ?? new Date(),
                            type: transactionType,
                            amount: toDecimal(paymentAmount),
                            balanceBefore: toDecimal(balanceBefore),
                            balanceAfter: toDecimal(newBalance),
                            paymentModeId: paymentModeDoc.id,
                            remarks: notes ?? `Supplier Payment - ${purchase.purchaseId ?? purchase.id}`,
                            relatedType: 'SUPPLIER_PAYMENT',
                            ...(0, explainedBankFields_1.explainedBankFields)({
                                postedSourceType: 'SupplierPayment',
                                postedSourceId: null,
                                posted: false,
                                approvedById: userId,
                                approvedAt: new Date(),
                            }),
                        },
                    });
                }
            }
            const supplierPayment = await tx.supplierPayment.create({
                data: {
                    purchaseId: purchase.id,
                    contactId: purchase.contactId ?? null,
                    supplierId: (purchase.supplierId ?? purchase.billTo),
                    paymentDate: safeDate(paymentDate) ?? new Date(),
                    paymentModeId: paymentMode ?? null,
                    sourceType: bankId ? 'BANK' : 'PETTY_CASH',
                    bankId: bankId ?? null,
                    amount: paymentAmount,
                    paidAmount: paymentAmount,
                    dueAmount: 0,
                    referenceNumber: referenceNumber ?? null,
                    notes: notes ?? null,
                    createdBy: userId,
                },
            });
            const newPaidAmount = Number(purchase.paidAmount) + paymentAmount;
            const newBalanceAmount = Number(purchase.totalAmount) - newPaidAmount;
            let nextStatus = purchase.status;
            if (newBalanceAmount <= 0)
                nextStatus = 'paid';
            else if (newPaidAmount > 0)
                nextStatus = 'partially_paid';
            await tx.purchase.update({
                where: { id: purchase.id },
                data: {
                    paidAmount: toDecimal(newPaidAmount),
                    balanceAmount: toDecimal(newBalanceAmount),
                    status: nextStatus,
                },
            });
            if (bankTransaction) {
                await tx.bankTransaction.update({
                    where: { id: bankTransaction.id },
                    data: { relatedId: supplierPayment.id, postedSourceId: supplierPayment.id },
                });
            }
            return supplierPayment;
        });
        res.status(201).json({
            message: 'Supplier payment created successfully',
            data: result,
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error(err);
        res.status(500).json({
            message: 'Error creating supplier payment',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function getSupplierPayments(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { purchaseId } = req.params;
        const owningPurchase = await prisma_1.prisma.purchase.findFirst({ where: { id: purchaseId, userId } });
        if (!owningPurchase) {
            res.status(404).json({ message: 'Purchase not found' });
            return;
        }
        const payments = await prisma_1.prisma.supplierPayment.findMany({
            where: { purchaseId, isDeleted: false, isVoided: false, purchase: { userId } },
            include: {
                supplier: {
                    select: { id: true, supplier_name: true, supplier_email: true },
                },
                createdByUser: {
                    select: { id: true, firstName: true, lastName: true, email: true },
                },
            },
            orderBy: { paymentDate: 'desc' },
        });
        res.status(200).json({
            message: 'Supplier payments retrieved successfully',
            data: payments,
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error(err);
        res.status(500).json({
            message: 'Error retrieving supplier payments',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function approvePurchase(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const existing = await prisma_1.prisma.purchase.findFirst({
            where: { id, userId, isDeleted: false },
        });
        if (!existing) {
            res.status(404).json({ success: false, message: 'Purchase not found' });
            return;
        }
        if (existing.approvalStatus !== 'PENDING') {
            res.status(409).json({
                success: false,
                message: 'Not pending approval',
                current: existing.approvalStatus,
            });
            return;
        }
        const updated = await prisma_1.prisma.$transaction(async (tx) => {
            const approved = await tx.purchase.update({
                where: { id },
                data: {
                    approvalStatus: 'APPROVED',
                    approvedById: userId,
                    approvedAt: new Date(),
                },
            });
            await postPurchaseLedger(tx, approved, userId);
            return approved;
        });
        res.status(200).json({ success: true, message: 'Purchase approved', data: updated });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        if ((0, httpErrors_1.handleLedgerError)(res, err))
            return;
        console.error('approvePurchase error:', err);
        res.status(500).json({
            success: false,
            message: 'Error approving purchase',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function rejectPurchase(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const { reason } = req.body;
        const existing = await prisma_1.prisma.purchase.findFirst({
            where: { id, userId, isDeleted: false },
        });
        if (!existing) {
            res.status(404).json({ success: false, message: 'Purchase not found' });
            return;
        }
        if (existing.approvalStatus !== 'PENDING') {
            res.status(409).json({
                success: false,
                message: 'Not pending approval',
                current: existing.approvalStatus,
            });
            return;
        }
        const updated = await prisma_1.prisma.purchase.update({
            where: { id },
            data: {
                approvalStatus: 'REJECTED',
                rejectionReason: reason ?? null,
            },
        });
        void userId;
        res.status(200).json({ success: true, message: 'Purchase rejected', data: updated });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('rejectPurchase error:', err);
        res.status(500).json({
            success: false,
            message: 'Error rejecting purchase',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function sendPurchaseEmail(req, res) {
    try {
        const { purchaseId, to, cc, subject, htmlContent, sendAttachment = false } = req.body;
        if (!purchaseId || !to || !subject || !htmlContent) {
            res.status(400).json({ message: 'Required fields missing' });
            return;
        }
        const userId = (0, tenantScope_1.requireUserId)(req);
        const existing = await prisma_1.prisma.purchase.findFirst({
            where: { id: purchaseId, userId },
        });
        if (!existing) {
            res.status(404).json({ message: 'Purchase not found' });
            return;
        }
        const { sendMail } = mailerModule;
        const mailOptions = {
            to,
            cc: cc || undefined,
            subject,
            html: htmlContent,
        };
        if (sendAttachment) {
            mailOptions.attachments = [
                {
                    filename: `Purchase-${purchaseId}.pdf`,
                    path: `${process.env.PURCHASE_UPLOAD_PATH || './uploads/purchases'}/${purchaseId}.pdf`,
                },
            ];
        }
        await sendMail(mailOptions);
        res.status(200).json({
            success: true,
            message: "Purchase email sent successfully",
            data: existing,
        });
    }
    catch (err) {
        console.error('Failed to send purchase email:', err);
        res.status(500).json({
            success: false,
            message: 'Failed to send purchase email',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
module.exports = {
    createPurchase,
    createPurchaseFromPO,
    updatePurchase,
    getAllPurchases,
    listPurchasesMinimal,
    listPurchasesPending,
    getPurchaseById,
    updatePurchaseStatus,
    deletePurchase,
    createSupplierPayment,
    getSupplierPayments,
    approvePurchase,
    rejectPurchase,
    sendPurchaseEmail,
};
module.exports.createPurchase = createPurchase;
module.exports.createPurchaseFromPO = createPurchaseFromPO;
module.exports.updatePurchase = updatePurchase;
module.exports.getAllPurchases = getAllPurchases;
module.exports.listPurchasesMinimal = listPurchasesMinimal;
module.exports.listPurchasesPending = listPurchasesPending;
module.exports.getPurchaseById = getPurchaseById;
module.exports.updatePurchaseStatus = updatePurchaseStatus;
module.exports.deletePurchase = deletePurchase;
module.exports.createSupplierPayment = createSupplierPayment;
module.exports.getSupplierPayments = getSupplierPayments;
module.exports.approvePurchase = approvePurchase;
module.exports.rejectPurchase = rejectPurchase;
module.exports.sendPurchaseEmail = sendPurchaseEmail;
//# sourceMappingURL=purchaseController.js.map