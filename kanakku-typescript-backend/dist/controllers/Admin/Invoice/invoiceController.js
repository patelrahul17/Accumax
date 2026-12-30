"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createInvoice = createInvoice;
exports.updateInvoiceStatus = updateInvoiceStatus;
exports.sendInvoiceEmail = sendInvoiceEmail;
exports.updateInvoice = updateInvoice;
exports.getInvoice = getInvoice;
exports.getAllInvoices = getAllInvoices;
exports.getChildInvoices = getChildInvoices;
exports.getNextInvoiceNumber = getNextInvoiceNumber;
exports.listInvoicesMinimal = listInvoicesMinimal;
exports.listInvoicesMinimalWithoutChallan = listInvoicesMinimalWithoutChallan;
exports.getInvoicePaymentDetails = getInvoicePaymentDetails;
exports.deleteInvoice = deleteInvoice;
exports.convertQuotationToInvoice = convertQuotationToInvoice;
exports.recordInvoicePayment = recordInvoicePayment;
exports.convertProformaToInvoice = convertProformaToInvoice;
exports.getRecurringInvoices = getRecurringInvoices;
exports.getInvoiceChildren = getInvoiceChildren;
exports.runRecurringNow = runRecurringNow;
exports.setRecurringStatus = setRecurringStatus;
exports.enablePublicLink = enablePublicLink;
exports.disablePublicLink = disablePublicLink;
exports.rotatePublicLink = rotatePublicLink;
exports.approveInvoice = approveInvoice;
exports.rejectInvoice = rejectInvoice;
exports.markInvoiceSent = markInvoiceSent;
const crypto_1 = require("crypto");
const client_1 = require("@prisma/client");
const express_validator_1 = require("express-validator");
const contactIdentity_1 = require("../../../lib/contacts/contactIdentity");
const applyTreatment_1 = require("../../../lib/tax/applyTreatment");
const taxTreatment_1 = require("../../../lib/tax/taxTreatment");
const serverAuthoritativeTax_1 = require("../../../lib/tax/serverAuthoritativeTax");
const documentTotals_1 = require("../../../lib/documentTotals");
const mailerModule = require('../../../utils/mailer');
const prisma_1 = require("../../../lib/prisma");
const tenantScope_1 = require("../../../lib/tenantScope");
const httpErrors_1 = require("../../../lib/httpErrors");
const recurringInvoiceRunner_1 = require("../../../lib/recurringInvoiceRunner");
const ledgerPosting_1 = require("../../../lib/ledger/ledgerPosting");
const bankAccount_1 = require("../../../lib/ledger/bankAccount");
const voidPaymentEffects_1 = require("../../../lib/ledger/voidPaymentEffects");
const explainedBankFields_1 = require("../../../lib/moneyFlow/explainedBankFields");
const inventoryCost_1 = require("../../../lib/ledger/inventoryCost");
const inventoryValuation_1 = require("../../../lib/ledger/inventoryValuation");
const stockAdjust_1 = require("../../../lib/inventory/stockAdjust");
const money_1 = require("../../../lib/ledger/money");
const approvals_1 = require("../../../lib/ledger/approvals");
const postingGate_1 = require("../../../lib/ledger/postingGate");
const invoiceOutstanding_1 = require("../../../lib/invoiceOutstanding");
const aging_1 = require("../../../lib/reports/aging");
const VALID_STATUSES = new Set([
    'DRAFT',
    'UNPAID',
    'SENT',
    'PAID',
    'OVERDUE',
    'CANCELLED',
    'PARTIALLY_PAID',
]);
const DERIVED_PAYMENT_STATUSES = new Set(['PAID', 'PARTIALLY_PAID']);
function sanitizePaymentOptions(input) {
    let arr = input;
    if (typeof input === 'string') {
        try {
            arr = JSON.parse(input);
        }
        catch {
            return null;
        }
    }
    if (!Array.isArray(arr))
        return null;
    const cleaned = arr
        .filter((o) => !!o &&
        typeof o.name === 'string' &&
        typeof o.url === 'string' &&
        String(o.url).trim() !== '')
        .map((o) => ({ name: String(o.name).trim(), url: String(o.url).trim() }));
    return cleaned;
}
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
function parseBool(value) {
    if (typeof value === 'boolean')
        return value;
    if (typeof value === 'string')
        return value === 'true' || value === '1';
    if (typeof value === 'number')
        return value === 1;
    return Boolean(value);
}
function contactBillingAddress(c) {
    if (!c)
        return null;
    const parts = [c.addressLine1, c.addressLine2, c.addressLine3, c.town, c.region, c.postcode, c.country];
    if (!parts.some((p) => typeof p === 'string' && p.trim().length > 0))
        return null;
    return {
        addressLine1: c.addressLine1 ?? null,
        addressLine2: [c.addressLine2, c.addressLine3].filter((p) => p && p.trim()).join(', ') || null,
        city: c.town ?? null,
        state: c.region ?? null,
        postcode: c.postcode ?? null,
        country: c.country ?? null,
    };
}
function buildBaseUrl(req) {
    return `${req.protocol}://${req.get('host')}/`;
}
function normaliseItems(raw) {
    if (!Array.isArray(raw))
        return [];
    return raw.map((item) => ({
        id: item.id ?? item.productId,
        productId: item.productId ?? item.id,
        name: item.name ?? '',
        key: typeof item.key === 'number' ? item.key : 0,
        qty: asNumber(item.qty, 0),
        unit: item.unit,
        rate: asNumber(item.rate, 0),
        discount: asNumber(item.discount, 0),
        tax: asNumber(item.tax, 0),
        tax_group_id: item.tax_group_id,
        amount: asNumber(item.amount, asNumber(item.rate, 0) * asNumber(item.qty, 0)),
        discount_type: item.discount_type,
        discount_value: asNumber(item.discount_value, 0),
        taxes: Array.isArray(item.taxes)
            ? item.taxes.map((t) => ({ ...t, percent: asNumber(t.percent, 0), amount: asNumber(t.amount, 0) }))
            : undefined,
        totalTax: item.totalTax !== undefined ? asNumber(item.totalTax, 0) : undefined,
    }));
}
async function generateNextInvoiceNumber(tx, invoiceType = 'INVOICE') {
    const settingKey = invoiceType === 'PROFORMA' ? 'proformaPrefix' : 'invoicePrefix';
    const fallbackPrefix = invoiceType === 'PROFORMA' ? 'PRO-' : 'INV-';
    const prefixSetting = await tx.generalSetting.findUnique({ where: { key: settingKey } });
    let prefix = fallbackPrefix;
    if (prefixSetting && typeof prefixSetting.value === 'string')
        prefix = prefixSetting.value;
    const lastInvoice = await tx.invoice.findFirst({
        where: { invoiceNumber: { not: null }, invoiceType },
        orderBy: { createdAt: 'desc' },
        select: { invoiceNumber: true },
    });
    let lastNumber = 0;
    if (lastInvoice?.invoiceNumber) {
        const match = lastInvoice.invoiceNumber.match(/\d+$/);
        if (match)
            lastNumber = parseInt(match[0], 10);
    }
    let configuredNext = 0;
    const isInvoice = invoiceType === 'INVOICE';
    if (isInvoice) {
        const nextSetting = await tx.generalSetting.findUnique({ where: { key: 'nextInvoiceNo' } });
        if (nextSetting) {
            const raw = nextSetting.value;
            const digits = typeof raw === 'string' ? raw.match(/\d+$/)?.[0] : typeof raw === 'number' ? String(raw) : undefined;
            if (digits)
                configuredNext = parseInt(digits, 10);
        }
    }
    const next = Math.max(configuredNext, lastNumber + 1);
    if (isInvoice) {
        await tx.generalSetting.upsert({
            where: { key: 'nextInvoiceNo' },
            update: { value: String(next + 1) },
            create: { key: 'nextInvoiceNo', value: String(next + 1), groupSlug: 'invoice' },
        });
    }
    return `${prefix}${String(next).padStart(6, '0')}`;
}
async function insertCustomFieldValues(tx, invoiceId, userId, customFieldsRaw, files) {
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
            module: 'invoice',
            recordId: invoiceId,
            value,
            createdBy: userId,
        };
    });
    await tx.customFieldValue.createMany({ data: records });
}
function formatCustomer(c, baseUrl, withBillingAddress = false) {
    if (!c)
        return null;
    return {
        id: c.id,
        name: c.name || '',
        email: c.email || null,
        phone: c.phone || null,
        image: c.image ? `${baseUrl}${c.image.replace(/\\/g, '/')}` : '',
        ...(withBillingAddress ? { billingAddress: c.billingAddress ?? null } : {}),
    };
}
function formatBillFromUser(u, baseUrl) {
    if (!u)
        return null;
    return {
        id: u.id,
        name: `${u.firstName || ''} ${u.lastName || ''}`.trim(),
        email: u.email || null,
        phone: u.phone || null,
        address: u.address || null,
        image: u.profileImage ? `${baseUrl}${u.profileImage.replace(/\\/g, '/')}` : '',
    };
}
function formatBank(b) {
    if (!b)
        return null;
    return {
        id: b.id,
        accountHoldername: b.accountHoldername || '',
        bankName: b.bankName || '',
        branchName: b.branchName || '',
        accountNumber: b.accountNumber || '',
        IFSCCode: b.IFSCCode || '',
    };
}
function formatSignature(invoice, baseUrl) {
    if (invoice.sign_type === 'eSignature') {
        return {
            name: invoice.signatureName || null,
            image: invoice.signatureImage
                ? `${baseUrl}${invoice.signatureImage.replace(/\\/g, '/')}`
                : null,
        };
    }
    if (invoice.sign_type === 'digitalSignature' && invoice.signature) {
        return {
            id: invoice.signature.id,
            name: invoice.signature.signatureName || null,
            image: invoice.signature.signatureImage
                ? `${baseUrl}${invoice.signature.signatureImage.replace(/\\/g, '/')}`
                : null,
        };
    }
    return null;
}
function formatDateShort(d) {
    if (!d)
        return null;
    const day = d.getDate().toString().padStart(2, '0');
    const month = d.toLocaleString('default', { month: 'short' });
    return `${day}, ${month} ${d.getFullYear()}`;
}
async function postInvoiceLedger(tx, invoice, userId, precomputedCogs) {
    if (invoice.invoiceType === 'PROFORMA')
        return;
    const invoiceDate = invoice.invoiceDate ?? new Date();
    let totalCogs;
    if (precomputedCogs !== undefined) {
        totalCogs = precomputedCogs;
    }
    else {
        totalCogs = money_1.ZERO;
        const items = normaliseItems(invoice.items);
        for (const item of items) {
            const productId = item.productId ?? item.id;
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
            if (!inv)
                continue;
            totalCogs = totalCogs.plus(inv.avgCost.times(new client_1.Prisma.Decimal(item.qty)));
        }
    }
    await (0, ledgerPosting_1.postInvoiceIssued)(tx, {
        userId,
        invoiceId: invoice.id,
        date: invoiceDate,
        total: String(invoice.TotalAmount),
        tax: String(invoice.vat ?? 0),
        ...(invoice.currencyCode ? { currencyCode: invoice.currencyCode } : {}),
        ...(invoice.exchangeRate != null ? { exchangeRate: invoice.exchangeRate } : {}),
        ...(invoice.costCenterId !== undefined ? { costCenterId: invoice.costCenterId } : {}),
        ...(invoice.projectId !== undefined ? { projectId: invoice.projectId } : {}),
    });
    await (0, ledgerPosting_1.postSaleCogs)(tx, {
        userId,
        invoiceId: invoice.id,
        date: invoiceDate,
        cost: totalCogs.toString(),
    });
}
async function createInvoice(req, res) {
    const errors = (0, express_validator_1.validationResult)(req);
    if (!errors.isEmpty()) {
        res.status(400).json({ errors: errors.array() });
        return;
    }
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const body = req.body;
        const items = normaliseItems(body.items);
        const status = body.status?.toUpperCase();
        const rawIncomingNumber = body.invoiceNumber;
        const invoiceType = (body.invoiceType === 'PROFORMA') ? 'PROFORMA' : 'INVOICE';
        let invoiceNumberType = 'auto';
        if (invoiceType === 'INVOICE') {
            const typeSetting = await prisma_1.prisma.generalSetting.findUnique({ where: { key: 'invoiceNumberType' } });
            if (typeSetting?.value && typeof typeSetting.value === 'string')
                invoiceNumberType = typeSetting.value;
        }
        const manualMode = invoiceType === 'INVOICE' && invoiceNumberType === 'manual';
        const incomingNumber = invoiceType === 'INVOICE' && invoiceNumberType === 'auto' ? undefined : rawIncomingNumber;
        if (manualMode && !incomingNumber) {
            res.status(400).json({
                success: false,
                message: 'Invoice number is required when numbering is set to manual.',
                errors: { invoiceNumber: 'Invoice number is required when numbering is set to manual.' },
            });
            return;
        }
        if (incomingNumber) {
            const dup = await prisma_1.prisma.invoice.findFirst({ where: { invoiceNumber: incomingNumber } });
            if (dup) {
                res.status(400).json({
                    success: false,
                    message: `Invoice number ${incomingNumber} already exists`,
                    errors: { invoiceNumber: `Invoice number ${incomingNumber} already exists` },
                });
                return;
            }
        }
        const serverTotals = (0, documentTotals_1.computeDocumentTotals)(items);
        const clientGrandTotal = asNumber(body.grandTotal, asNumber(body.TotalAmount, NaN));
        (0, documentTotals_1.warnOnTotalsDivergence)('invoice', rawIncomingNumber ?? 'new', clientGrandTotal, serverTotals.grandTotal);
        const finalTaxable = serverTotals.subTotal;
        const finalTotal = serverTotals.grandTotal;
        const finalVat = serverTotals.totalTax;
        const finalDiscount = serverTotals.totalDiscount;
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
        let contactCurrencyCode = null;
        let contactDefaultTaxTreatment = null;
        const cdb = () => prisma_1.prisma;
        if (incomingContactId) {
            const ownedContact = (await cdb().contact.findFirst({
                where: { id: incomingContactId, userId, isDeleted: false },
                select: { id: true, currencyCode: true, defaultTaxTreatment: true },
            }));
            if (!ownedContact) {
                res.status(404).json({ success: false, message: 'Contact not found' });
                return;
            }
            contactCurrencyCode = ownedContact.currencyCode;
            contactDefaultTaxTreatment = ownedContact.defaultTaxTreatment;
            resolvedCustomerId = null;
            resolvedBillTo = null;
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
                select: { id: true, currencyCode: true, defaultTaxTreatment: true },
            }));
            if (contactRow) {
                resolvedContactId = contactRow.id;
                resolvedBillToContactId = contactRow.id;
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
                const contactPartyId = resolvedContactId ?? legacyCustomerId;
                if (contactPartyId) {
                    const contactRow = (await cdb().contact.findFirst({
                        where: { OR: [{ id: contactPartyId }, { legacyCustomerId: contactPartyId }], userId, isDeleted: false },
                        select: { currencyCode: true },
                    }));
                    if (contactRow?.currencyCode)
                        docCurrencyCode = contactRow.currencyCode;
                }
            }
        }
        const docExchangeRate = body.exchangeRate != null ? toDecimal(body.exchangeRate) : undefined;
        const VALID_TAX_TREATMENTS = new Set([
            'STANDARD', 'ZERO_RATED', 'EXEMPT', 'REVERSE_CHARGE', 'OUT_OF_SCOPE',
        ]);
        const rawBodyTreatment = body.taxTreatment;
        const validatedBodyTreatment = rawBodyTreatment && VALID_TAX_TREATMENTS.has(rawBodyTreatment)
            ? rawBodyTreatment
            : undefined;
        const docTreatment = validatedBodyTreatment ?? contactDefaultTaxTreatment ?? 'STANDARD';
        const enforcedInvoice = (0, applyTreatment_1.applyDocumentTreatment)(docTreatment, finalVat, items);
        const enforcedVat = enforcedInvoice.tax;
        const enforcedItems = enforcedInvoice.items;
        const enforcedTotal = docTreatment === 'STANDARD' ? finalTotal : finalTaxable + enforcedVat - finalDiscount;
        const docCostCenterId = typeof body.costCenterId === 'string' && body.costCenterId ? body.costCenterId : null;
        const docProjectId = typeof body.projectId === 'string' && body.projectId ? body.projectId : null;
        const signType = body.sign_type ?? 'none';
        let signatureImage = null;
        let signatureId = null;
        let signatureName = null;
        if (signType === 'eSignature' && req.file) {
            signatureImage = req.file.path;
            signatureName = body.signatureName ?? null;
        }
        else if (signType === 'digitalSignature' && body.signatureId) {
            signatureId = body.signatureId;
        }
        const invoice = await prisma_1.prisma.$transaction(async (tx) => {
            const settings = await tx.companySettings.findFirst({ where: { userId } });
            const approvalsEnabled = settings?.approvalsEnabled ?? false;
            let authVat = enforcedVat;
            let authTotal = enforcedTotal;
            let authReverseCharge = false;
            let authReverseChargeNote = null;
            const regime = settings?.taxRegime ?? 'NONE';
            if (docTreatment === 'STANDARD' && (0, serverAuthoritativeTax_1.isFlatRegime)(regime)) {
                const supplierCountry = await (0, serverAuthoritativeTax_1.resolveSupplierCountry)(tx, settings);
                let customerCtx = { customerCountry: null, customerVatNumber: null };
                if (regime === 'VAT_EU' && resolvedContactId) {
                    const custContact = (await cdb().contact.findFirst({
                        where: { id: resolvedContactId, userId, isDeleted: false },
                        select: { country: true, countryId: true, vatNumber: true, vatRegNumber: true },
                    }));
                    customerCtx = await (0, serverAuthoritativeTax_1.resolveCustomerTaxContext)(tx, custContact);
                }
                const recomputed = (0, serverAuthoritativeTax_1.recomputeServerTax)({
                    regime,
                    items: enforcedItems,
                    supplierCountry,
                    customerCountry: customerCtx.customerCountry,
                    customerVatNumber: customerCtx.customerVatNumber,
                    ossRegistered: settings?.ossRegistered === true,
                });
                if (recomputed) {
                    authVat = recomputed.totalTax;
                    authTotal = finalTaxable + recomputed.totalTax - finalDiscount;
                    authReverseCharge = recomputed.reverseCharge;
                    authReverseChargeNote = recomputed.note;
                }
            }
            const created = await tx.invoice.create({
                data: {
                    invoiceNumber: incomingNumber ?? (await generateNextInvoiceNumber(tx, invoiceType)),
                    invoiceType,
                    customerId: resolvedCustomerId,
                    ...(resolvedContactId ? { contactId: resolvedContactId } : {}),
                    ...(resolvedBillToContactId ? { billToContactId: resolvedBillToContactId } : {}),
                    invoiceDate: safeDate(body.invoiceDate) ?? new Date(),
                    dueDate: safeDate(body.dueDate),
                    referenceNo: body.referenceNo ?? '',
                    items: enforcedItems,
                    status: status ?? 'DRAFT',
                    payment_method: body.payment_method ?? null,
                    taxableAmount: toDecimal(finalTaxable),
                    TotalAmount: toDecimal(authTotal),
                    vat: toDecimal(authVat),
                    totalDiscount: toDecimal(finalDiscount),
                    taxTreatment: docTreatment,
                    reverseCharge: authReverseCharge,
                    reverseChargeNote: authReverseChargeNote,
                    roundOff: parseBool(body.roundOff),
                    bankId: body.bank || null,
                    notes: body.notes ?? '',
                    termsAndCondition: body.termsAndCondition ?? '',
                    sign_type: signType,
                    signatureName,
                    signatureImage,
                    signatureId,
                    billFrom: body.billFrom,
                    billTo: resolvedBillTo,
                    userId,
                    approvalStatus: (0, approvals_1.initialApprovalStatus)(approvalsEnabled),
                    ...(docCurrencyCode ? { currencyCode: docCurrencyCode } : {}),
                    ...(docExchangeRate !== undefined ? { exchangeRate: docExchangeRate } : {}),
                    costCenterId: docCostCenterId,
                    projectId: docProjectId,
                    ...(sanitizePaymentOptions(body.paymentOptions)
                        ? { paymentOptions: sanitizePaymentOptions(body.paymentOptions) }
                        : {}),
                },
            });
            let totalCogs = money_1.ZERO;
            if (invoiceType !== 'PROFORMA') {
                for (const item of items) {
                    const productId = item.productId ?? item.id;
                    if (!productId || !item.qty)
                        continue;
                    const product = await tx.product.findUnique({
                        where: { id: productId },
                        select: { item_type: true, valuationMethod: true },
                    });
                    if (product?.item_type === 'Service')
                        continue;
                    if (product?.valuationMethod !== 'FIFO') {
                        const invForCogs = await tx.inventory.findFirst({
                            where: { productId, userId, isDeleted: false },
                        });
                        if (invForCogs) {
                            const issue = (0, inventoryValuation_1.applyWacIssue)({ quantityOnHand: invForCogs.quantityOnHand, avgCost: invForCogs.avgCost }, item.qty);
                            totalCogs = totalCogs.plus(issue.cogs);
                        }
                    }
                    await (0, stockAdjust_1.applyStockAdjustment)(tx, {
                        productId,
                        userId: (0, tenantScope_1.requireUserId)(req),
                        qtyDelta: -item.qty,
                        type: 'stock_out',
                        referenceType: 'invoice',
                        referenceId: created.id,
                        extra: {
                            unitId: item.unit ?? null,
                            notes: `Stock reduced due to Invoice #${created.referenceNo || created.id}`,
                            createdBy: userId,
                        },
                    });
                }
            }
            const effectiveStatus = status ?? 'DRAFT';
            let autoPayment = null;
            if (effectiveStatus === 'PAID' && body.payment_method) {
                const pmAuto = await tx.paymentMode.findUnique({
                    where: { id: body.payment_method },
                    select: { id: true, slug: true },
                });
                const isCashAuto = pmAuto?.slug?.toLowerCase() === 'cash';
                const autoBank = !isCashAuto && body.bank
                    ? await tx.bankDetail.findFirst({ where: { id: body.bank, userId } })
                    : null;
                autoPayment = await tx.invoicePayment.create({
                    data: {
                        invoiceId: created.id,
                        amount: toDecimal(authTotal),
                        paymentModeId: body.payment_method,
                        bankId: autoBank ? autoBank.id : (body.bank ?? ''),
                        movedBankBalance: !!autoBank,
                        received_on: safeDate(body.payment_date) ?? new Date(),
                        notes: body.payment_notes ?? 'Full payment received upon invoice creation',
                        received_by: userId,
                        ...(docExchangeRate !== undefined ? { exchangeRate: docExchangeRate } : {}),
                    },
                });
                if (autoBank && invoiceType !== 'PROFORMA') {
                    const autoPayDate = safeDate(body.payment_date) ?? new Date();
                    const autoBaseAmount = (0, money_1.toBaseAmount)(authTotal, docExchangeRate ?? null);
                    const autoBalanceBefore = Number(autoBank.currentBalance ?? 0);
                    const autoNewBalance = Number((autoBalanceBefore + autoBaseAmount).toFixed(2));
                    await tx.bankDetail.update({
                        where: { id: autoBank.id },
                        data: { currentBalance: toDecimal(autoNewBalance), asOnDate: new Date() },
                    });
                    await tx.bankTransaction.create({
                        data: {
                            bankAccountId: autoBank.id,
                            transactionDate: autoPayDate,
                            type: 'TRANSFER_IN',
                            amount: toDecimal(autoBaseAmount),
                            balanceBefore: toDecimal(autoBalanceBefore),
                            balanceAfter: toDecimal(autoNewBalance),
                            paymentModeId: pmAuto.id,
                            remarks: `Invoice Payment - ${created.invoiceNumber ?? created.id}`,
                            relatedType: 'INVOICE_PAYMENT',
                            relatedId: autoPayment.id,
                            ...(0, explainedBankFields_1.explainedBankFields)({
                                postedSourceType: 'InvoicePayment',
                                postedSourceId: autoPayment.id,
                                posted: (0, approvals_1.shouldPostOnCreate)(approvalsEnabled),
                                approvedById: userId,
                                approvedAt: new Date(),
                            }),
                        },
                    });
                }
            }
            if ((0, approvals_1.shouldPostOnCreate)(approvalsEnabled)) {
                await postInvoiceLedger(tx, created, userId, totalCogs);
                if (autoPayment && invoiceType !== 'PROFORMA') {
                    const pmDoc = await tx.paymentMode.findUnique({
                        where: { id: body.payment_method },
                        select: { slug: true },
                    });
                    const autoBankGlAccountId = body.bank
                        ? await (0, bankAccount_1.resolveBankGlAccountId)(tx, body.bank)
                        : null;
                    await (0, ledgerPosting_1.postInvoicePayment)(tx, {
                        userId,
                        invoiceId: created.id,
                        paymentId: autoPayment.id,
                        date: safeDate(body.payment_date) ?? new Date(),
                        amount: String(autoPayment.amount),
                        paymentModeSlug: pmDoc?.slug ?? null,
                        bankGlAccountId: autoBankGlAccountId,
                    });
                }
            }
            const files = Array.isArray(req.files) ? req.files : [];
            await insertCustomFieldValues(tx, created.id, userId, body.customFields, files);
            return created;
        });
        res.status(201).json({
            message: 'Invoice created successfully and inventory updated',
            data: invoice,
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        if ((0, httpErrors_1.handleLedgerError)(res, err))
            return;
        console.error('Create invoice error:', err);
        res.status(500).json({
            message: 'Error creating invoice',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function updateInvoiceStatus(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { invoiceId, status } = req.body;
        if (!invoiceId || !status) {
            res.status(400).json({ message: 'Invoice ID and new status are required' });
            return;
        }
        const upper = status.toUpperCase();
        if (!VALID_STATUSES.has(upper)) {
            res.status(400).json({ message: `Invalid status: ${status}` });
            return;
        }
        if (DERIVED_PAYMENT_STATUSES.has(upper)) {
            res.status(409).json({
                message: 'Payment status (PAID/PARTIALLY_PAID) is derived from recorded payments and credit notes and cannot be set directly. Record a payment or issue a credit note instead.',
            });
            return;
        }
        if (upper === 'CANCELLED') {
            res.status(409).json({
                message: 'Cancel an invoice by deleting or voiding it so its ledger entries and stock are reversed, rather than setting the status directly.',
            });
            return;
        }
        const existing = await prisma_1.prisma.invoice.findFirst({ where: { id: invoiceId, userId } });
        if (!existing) {
            res.status(404).json({ message: 'Invoice not found' });
            return;
        }
        const updated = await prisma_1.prisma.invoice.update({
            where: { id: invoiceId },
            data: { status: upper },
        });
        res.status(200).json({ message: `Invoice status updated to ${status}`, data: updated });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('Update invoice status error:', err);
        res.status(500).json({
            message: 'Error updating invoice status',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function sendInvoiceEmail(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { invoiceId, to, cc, subject, htmlContent, sendAttachment = false } = req.body;
        if (!invoiceId || !to || !subject || !htmlContent) {
            res.status(400).json({ message: 'Required fields missing' });
            return;
        }
        const owned = await prisma_1.prisma.invoice.findFirst({ where: { id: invoiceId, userId } });
        if (!owned) {
            res.status(404).json({ message: 'Invoice not found' });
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
                    filename: `Invoice-${invoiceId}.pdf`,
                    path: `${process.env.INVOICE_UPLOAD_PATH || './uploads/invoices'}/${invoiceId}.pdf`,
                },
            ];
        }
        await sendMail(mailOptions);
        const updated = await prisma_1.prisma.invoice.update({
            where: { id: invoiceId },
            data: { status: 'SENT' },
        });
        res.status(200).json({
            success: true,
            message: "Invoice email sent and status updated to 'sent'",
            data: updated,
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('Failed to send invoice email:', err);
        if (err.code === 'EMAIL_NOT_CONFIGURED') {
            res.status(422).json({ success: false, message: err.message });
            return;
        }
        res.status(500).json({
            success: false,
            message: 'Failed to send invoice email',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function updateInvoice(req, res) {
    const errors = (0, express_validator_1.validationResult)(req);
    if (!errors.isEmpty()) {
        res.status(400).json({ errors: errors.array() });
        return;
    }
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id: invoiceId } = req.params;
        const body = req.body;
        const items = normaliseItems(body.items);
        const existing = await prisma_1.prisma.invoice.findFirst({ where: { id: invoiceId, userId } });
        if (!existing) {
            res.status(404).json({ message: 'Invoice not found' });
            return;
        }
        if (existing.convertedAt) {
            res.status(400).json({
                success: false,
                message: 'Cannot edit a proforma that has been converted to an invoice',
            });
            return;
        }
        if (existing.status !== 'DRAFT') {
            res.status(409).json({
                success: false,
                message: `Only draft invoices can be edited (current status: ${existing.status}).`,
            });
            return;
        }
        const incomingCurrencyCode = typeof body.currencyCode === 'string' && body.currencyCode ? body.currencyCode : undefined;
        const serverTotals = (0, documentTotals_1.computeDocumentTotals)(items);
        const clientGrandTotal = asNumber(body.grandTotal, asNumber(body.TotalAmount, NaN));
        (0, documentTotals_1.warnOnTotalsDivergence)('invoice', invoiceId, clientGrandTotal, serverTotals.grandTotal);
        const finalTaxable = serverTotals.subTotal;
        const finalTotal = serverTotals.grandTotal;
        const finalVat = serverTotals.totalTax;
        const finalDiscount = serverTotals.totalDiscount;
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
        const incomingContactId = typeof body.contactId === 'string' && body.contactId ? body.contactId : null;
        const incomingBillToContactId = typeof body.billToContactId === 'string' && body.billToContactId ? body.billToContactId : null;
        const incomingLegacyCustomerId = (typeof body.billTo === 'string' && body.billTo ? body.billTo : null) ??
            (typeof body.customerId === 'string' && body.customerId ? body.customerId : null);
        const partyUpdate = {};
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
        const enforcedInvoice = (0, applyTreatment_1.applyDocumentTreatment)(docTreatment, finalVat, items);
        const enforcedVat = enforcedInvoice.tax;
        const enforcedItems = enforcedInvoice.items;
        const enforcedTotal = docTreatment === 'STANDARD' ? finalTotal : finalTaxable + enforcedVat - finalDiscount;
        const signType = body.sign_type ?? existing.sign_type;
        let signatureImage = existing.signatureImage;
        let signatureName = existing.signatureName;
        let signatureId = existing.signatureId;
        if (signType === 'eSignature') {
            if (req.file)
                signatureImage = req.file.path;
            signatureName = body.signatureName ?? existing.signatureName;
            signatureId = null;
        }
        else if (signType === 'digitalSignature') {
            const sigId = body.signatureId;
            if (sigId) {
                const sig = await prisma_1.prisma.signature.findFirst({ where: { id: sigId, userId } });
                if (!sig) {
                    res.status(404).json({ message: 'Digital Signature not found' });
                    return;
                }
                signatureId = sigId;
                signatureName = null;
                signatureImage = null;
            }
        }
        const updated = await prisma_1.prisma.$transaction(async (tx) => {
            const settings = await tx.companySettings.findFirst({ where: { userId } });
            let authVat = enforcedVat;
            let authTotal = enforcedTotal;
            let authReverseCharge = existing.reverseCharge ?? false;
            let authReverseChargeNote = existing.reverseChargeNote ?? null;
            const regime = settings?.taxRegime ?? 'NONE';
            if (docTreatment === 'STANDARD' && (0, serverAuthoritativeTax_1.isFlatRegime)(regime)) {
                const supplierCountry = await (0, serverAuthoritativeTax_1.resolveSupplierCountry)(tx, settings);
                const customerContactId = partyUpdate.contactId ?? existing.contactId;
                let customerCtx = { customerCountry: null, customerVatNumber: null };
                if (regime === 'VAT_EU' && customerContactId) {
                    const custContact = (await cdb().contact.findFirst({
                        where: { id: customerContactId, userId, isDeleted: false },
                        select: { country: true, countryId: true, vatNumber: true, vatRegNumber: true },
                    }));
                    customerCtx = await (0, serverAuthoritativeTax_1.resolveCustomerTaxContext)(tx, custContact);
                }
                const recomputed = (0, serverAuthoritativeTax_1.recomputeServerTax)({
                    regime,
                    items: enforcedItems,
                    supplierCountry,
                    customerCountry: customerCtx.customerCountry,
                    customerVatNumber: customerCtx.customerVatNumber,
                    ossRegistered: settings?.ossRegistered === true,
                });
                if (recomputed) {
                    authVat = recomputed.totalTax;
                    authTotal = finalTaxable + recomputed.totalTax - finalDiscount;
                    authReverseCharge = recomputed.reverseCharge;
                    authReverseChargeNote = recomputed.note;
                }
            }
            const updatedInvoice = await tx.invoice.update({
                where: { id: invoiceId },
                data: {
                    ...(body.invoiceType !== undefined
                        ? { invoiceType: body.invoiceType }
                        : {}),
                    invoiceDate: safeDate(body.invoiceDate) ?? existing.invoiceDate,
                    dueDate: safeDate(body.dueDate) ?? existing.dueDate,
                    referenceNo: body.referenceNo ?? '',
                    items: enforcedItems,
                    status: body.status?.toUpperCase() ?? existing.status,
                    payment_method: body.payment_method ?? existing.payment_method,
                    taxableAmount: toDecimal(finalTaxable),
                    TotalAmount: toDecimal(authTotal),
                    vat: toDecimal(authVat),
                    totalDiscount: toDecimal(finalDiscount),
                    taxTreatment: docTreatment,
                    reverseCharge: authReverseCharge,
                    reverseChargeNote: authReverseChargeNote,
                    roundOff: parseBool(body.roundOff),
                    bankId: body.bank || null,
                    notes: body.notes ?? '',
                    termsAndCondition: body.termsAndCondition ?? '',
                    sign_type: signType,
                    signatureName,
                    signatureImage,
                    signatureId,
                    billFrom: (typeof body.billFrom === 'string' && body.billFrom)
                        ? body.billFrom
                        : existing.billFrom,
                    ...partyUpdate,
                    userId,
                    ...(incomingCurrencyCode !== undefined ? { currencyCode: incomingCurrencyCode } : {}),
                    ...(body.paymentOptions !== undefined
                        ? { paymentOptions: (sanitizePaymentOptions(body.paymentOptions) ?? []) }
                        : {}),
                },
            });
            const priorItems = Array.isArray(existing.items)
                ? existing.items
                : [];
            const existingWasStock = existing.invoiceType !== 'PROFORMA';
            const effectiveInvoiceType = (typeof body.invoiceType === 'string' && body.invoiceType) || existing.invoiceType;
            const newIsStock = effectiveInvoiceType !== 'PROFORMA';
            if (existingWasStock) {
                for (const item of priorItems) {
                    const productId = item.productId ?? item.id;
                    if (!productId)
                        continue;
                    const qty = asNumber(item.qty, 0);
                    if (!qty)
                        continue;
                    const product = await tx.product.findUnique({
                        where: { id: productId },
                        select: { item_type: true },
                    });
                    if (product?.item_type === 'Service')
                        continue;
                    const invRow = await tx.inventory.findFirst({
                        where: { productId, userId, isDeleted: false },
                    });
                    const revertUnitCost = invRow ? Number(invRow.avgCost) : 0;
                    await (0, stockAdjust_1.applyStockAdjustment)(tx, {
                        productId,
                        userId,
                        qtyDelta: qty,
                        type: 'stock_in',
                        referenceType: 'invoice',
                        referenceId: invoiceId,
                        unitCost: revertUnitCost,
                        extra: {
                            unitId: item.unit ?? null,
                            notes: `Stock reverted from invoice update ${existing.invoiceNumber ?? invoiceId}`,
                            createdBy: userId,
                        },
                    });
                }
            }
            if (newIsStock) {
                for (const item of items) {
                    const productId = item.productId ?? item.id;
                    if (!productId)
                        continue;
                    if (!item.qty)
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
                        qtyDelta: -item.qty,
                        type: 'stock_out',
                        referenceType: 'invoice',
                        referenceId: invoiceId,
                        extra: {
                            unitId: item.unit ?? null,
                            notes: `Stock reduced due to Invoice #${existing.invoiceNumber ?? invoiceId}`,
                            createdBy: userId,
                        },
                    });
                }
            }
            const glWasPosted = existing.approvalStatus === 'NOT_REQUIRED' || existing.approvalStatus === 'APPROVED';
            if (glWasPosted) {
                await (0, ledgerPosting_1.voidDocument)(tx, {
                    userId, sourceType: 'Invoice', sourceId: invoiceId, event: 'issued',
                });
                await (0, ledgerPosting_1.voidDocument)(tx, {
                    userId, sourceType: 'Invoice', sourceId: invoiceId, event: 'cogs',
                });
                if (updatedInvoice.invoiceType !== 'PROFORMA') {
                    await postInvoiceLedger(tx, updatedInvoice, userId);
                }
            }
            await tx.customFieldValue.deleteMany({
                where: { module: 'invoice', recordId: invoiceId },
            });
            const files = Array.isArray(req.files) ? req.files : [];
            await insertCustomFieldValues(tx, invoiceId, userId, body.customFields, files);
            return updatedInvoice;
        });
        res.status(200).json({ message: 'Invoice updated successfully', data: updated });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        if ((0, httpErrors_1.handleLedgerError)(res, err))
            return;
        console.error('Update invoice error:', err);
        res.status(500).json({
            message: 'Error updating invoice',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function getInvoice(req, res) {
    try {
        const { id } = req.params;
        const userId = (0, tenantScope_1.requireUserId)(req);
        const baseUrl = buildBaseUrl(req);
        const invoice = await prisma_1.prisma.invoice.findFirst({
            where: { id, userId },
            include: {
                contact: {
                    select: { id: true, firstName: true, lastName: true, organisation: true, email: true, mobile: true, vatRegNumber: true, gstin: true, addressLine1: true, addressLine2: true, addressLine3: true, town: true, region: true, postcode: true, country: true },
                },
                billToContact: {
                    select: { id: true, firstName: true, lastName: true, organisation: true, email: true, mobile: true, vatRegNumber: true, gstin: true, addressLine1: true, addressLine2: true, addressLine3: true, town: true, region: true, postcode: true, country: true },
                },
                customer: {
                    select: { id: true, name: true, email: true, phone: true, image: true, billingAddress: true },
                },
                billFromUser: {
                    select: { id: true, firstName: true, lastName: true, email: true, phone: true, address: true, profileImage: true },
                },
                billToCustomer: {
                    select: { id: true, name: true, email: true, phone: true, billingAddress: true, image: true },
                },
                bank: {
                    select: { id: true, accountHoldername: true, bankName: true, branchName: true, accountNumber: true, IFSCCode: true },
                },
                signature: {
                    select: { id: true, signatureName: true, signatureImage: true },
                },
            },
        });
        if (!invoice) {
            res.status(404).json({ success: false, message: 'Invoice not found' });
            return;
        }
        const paymentAgg = await prisma_1.prisma.invoicePayment.aggregate({
            where: { invoiceId: invoice.id, isVoided: false },
            _sum: { amount: true },
            _max: { received_on: true },
        });
        const totalPaid = Number(paymentAgg._sum.amount ?? 0);
        const invoiceModule = await prisma_1.prisma.module.findFirst({ where: { moduleSlug: 'invoices' } });
        let tableFields = [];
        if (invoiceModule) {
            tableFields = await prisma_1.prisma.customField.findMany({
                where: { moduleId: invoiceModule.id, deletedAt: null },
                select: { id: true, fieldSlug: true, labelName: true },
            });
        }
        const customValues = await prisma_1.prisma.customFieldValue.findMany({
            where: { module: 'invoice', recordId: invoice.id },
        });
        const customValueMap = {};
        customValues.forEach((v) => {
            customValueMap[v.customFieldId] = v.value;
        });
        const customFieldsObject = {};
        tableFields.forEach((field) => {
            customFieldsObject[field.fieldSlug] = customValueMap[field.id] ?? null;
        });
        const contactForDisplay = invoice.contact
            ? {
                id: invoice.contact.id,
                name: (0, contactIdentity_1.resolveDisplayName)(invoice.contact),
                email: invoice.contact.email ?? null,
                phone: invoice.contact.mobile ?? null,
                image: '',
                billingAddress: contactBillingAddress(invoice.contact),
                vatRegNumber: invoice.contact.vatRegNumber ?? null,
                gstin: invoice.contact.gstin ?? null,
            }
            : null;
        const billToContactForDisplay = invoice.billToContact
            ? {
                id: invoice.billToContact.id,
                name: (0, contactIdentity_1.resolveDisplayName)(invoice.billToContact),
                email: invoice.billToContact.email ?? null,
                phone: invoice.billToContact.mobile ?? null,
                image: '',
                billingAddress: contactBillingAddress(invoice.billToContact),
                vatRegNumber: invoice.billToContact.vatRegNumber ?? null,
                gstin: invoice.billToContact.gstin ?? null,
            }
            : null;
        const responseData = {
            id: invoice.id,
            invoiceNumber: invoice.invoiceNumber,
            invoiceType: invoice.invoiceType,
            publicViewToken: invoice.publicViewToken,
            publicViewEnabled: invoice.publicViewEnabled,
            paymentOptions: invoice.paymentOptions ?? [],
            contactId: invoice.contactId ?? null,
            customer: contactForDisplay ?? formatCustomer(invoice.customer, baseUrl, true),
            invoiceDate: invoice.invoiceDate,
            dueDate: invoice.dueDate,
            referenceNo: invoice.referenceNo,
            status: invoice.status,
            payment_method: invoice.payment_method,
            taxableAmount: invoice.taxableAmount,
            totalDiscount: invoice.totalDiscount,
            vat: invoice.vat,
            TotalAmount: invoice.TotalAmount,
            roundOff: invoice.roundOff,
            totalPaid,
            lastPaymentDate: paymentAgg._max.received_on ?? null,
            items: invoice.items,
            itemsCount: Array.isArray(invoice.items) ? invoice.items.length : 0,
            billFrom: formatBillFromUser(invoice.billFromUser, baseUrl),
            billToContactId: invoice.billToContactId ?? null,
            billTo: billToContactForDisplay ?? formatCustomer(invoice.billToCustomer, baseUrl, true),
            bank: formatBank(invoice.bank),
            notes: invoice.notes,
            termsAndCondition: invoice.termsAndCondition,
            isRecurring: invoice.isRecurring,
            repeatEvery: invoice.isRecurring ? invoice.repeatEvery : null,
            customIntervalNumber: invoice.isRecurring ? invoice.customIntervalNumber : null,
            customIntervalType: invoice.isRecurring ? invoice.customIntervalType : null,
            startOn: invoice.isRecurring ? invoice.startOn : null,
            endsOn: invoice.isRecurring ? invoice.endsOn : null,
            neverExpire: invoice.isRecurring ? invoice.neverExpire : null,
            stopped: invoice.isRecurring ? invoice.stopped : null,
            nextRecurringDate: invoice.isRecurring ? invoice.nextRecurringDate : null,
            sign_type: invoice.sign_type,
            signature: formatSignature(invoice, baseUrl),
            customFields: customFieldsObject,
            currencyCode: invoice.currencyCode ?? null,
            taxTreatment: invoice.taxTreatment ?? null,
            reverseCharge: invoice.reverseCharge ?? false,
            reverseChargeNote: invoice.reverseChargeNote ?? null,
            createdAt: invoice.createdAt,
            updatedAt: invoice.updatedAt,
        };
        res.status(200).json({
            success: true,
            message: 'Invoice retrieved successfully',
            data: responseData,
        });
    }
    catch (err) {
        console.error('Get invoice error:', err);
        res.status(500).json({
            success: false,
            message: 'Error fetching invoice',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function buildInvoiceList(req, res, parentClause) {
    const scope = (0, tenantScope_1.tenantScope)(req);
    const { page = '1', limit = '10', status, search = '', customerId, startDate, endDate, payment_method, dueStartDate, dueEndDate } = req.query;
    const pageN = Number(page);
    const limitN = Number(limit);
    const skip = (pageN - 1) * limitN;
    const where = {
        ...scope,
        ...parentClause,
    };
    if (status) {
        const statuses = status
            .split(',')
            .map((s) => s.trim().toUpperCase())
            .filter((s) => VALID_STATUSES.has(s));
        if (statuses.length === 1)
            where.status = statuses[0];
        else if (statuses.length > 1)
            where.status = { in: statuses };
    }
    if (customerId)
        where.customerId = customerId;
    if (payment_method)
        where.payment_method = payment_method;
    const invoiceTypeFilter = req.query.invoiceType;
    if (invoiceTypeFilter === 'INVOICE' || invoiceTypeFilter === 'PROFORMA') {
        where.invoiceType = invoiceTypeFilter;
    }
    if (startDate || endDate) {
        where.invoiceDate = {};
        if (startDate)
            where.invoiceDate.gte = new Date(startDate);
        if (endDate)
            where.invoiceDate.lte = new Date(endDate);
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
            { invoiceNumber: { contains: search } },
            { referenceNo: { contains: search } },
            { notes: { contains: search } },
            { customer: { name: { contains: search } } },
            { contact: { organisation: { contains: search } } },
            { contact: { firstName: { contains: search } } },
            { contact: { lastName: { contains: search } } },
        ];
    }
    const baseUrl = buildBaseUrl(req);
    const [total, invoices] = await Promise.all([
        prisma_1.prisma.invoice.count({ where }),
        prisma_1.prisma.invoice.findMany({
            where,
            include: {
                contact: { select: { id: true, firstName: true, lastName: true, organisation: true, email: true, mobile: true } },
                billToContact: { select: { id: true, firstName: true, lastName: true, organisation: true, email: true, mobile: true } },
                customer: { select: { id: true, name: true, email: true, phone: true, image: true } },
                billFromUser: { select: { id: true, firstName: true, lastName: true, email: true, phone: true, address: true, profileImage: true } },
                billToCustomer: { select: { id: true, name: true, email: true, phone: true, billingAddress: true, image: true } },
                bank: { select: { id: true, accountHoldername: true, bankName: true, branchName: true, accountNumber: true, IFSCCode: true } },
            },
            orderBy: { createdAt: 'desc' },
            skip,
            take: limitN,
        }),
    ]);
    const invoiceIds = invoices.map((i) => i.id);
    const invoiceModule = await prisma_1.prisma.module.findFirst({ where: { moduleSlug: 'invoices' } });
    let tableFields = [];
    if (invoiceModule) {
        tableFields = await prisma_1.prisma.customField.findMany({
            where: { moduleId: invoiceModule.id, showInTable: true, deletedAt: null },
            select: { id: true, fieldSlug: true, labelName: true },
        });
    }
    const customValues = await prisma_1.prisma.customFieldValue.findMany({
        where: { module: 'invoice', recordId: { in: invoiceIds } },
    });
    const customValueMap = {};
    for (const v of customValues) {
        if (!customValueMap[v.recordId])
            customValueMap[v.recordId] = {};
        customValueMap[v.recordId][v.customFieldId] = v.value;
    }
    const paymentGroups = invoiceIds.length > 0
        ? await prisma_1.prisma.invoicePayment.groupBy({
            by: ['invoiceId'],
            where: { invoiceId: { in: invoiceIds }, isVoided: false },
            _sum: { amount: true },
            _max: { received_on: true },
        })
        : [];
    const paymentMap = {};
    for (const p of paymentGroups) {
        paymentMap[p.invoiceId] = {
            totalPaid: Number(p._sum.amount ?? 0),
            lastPaymentDate: p._max.received_on ?? null,
        };
    }
    const creditNoteMap = invoiceIds.length > 0
        ? (0, aging_1.creditNoteTotalsByInvoice)(await prisma_1.prisma.creditNote.findMany({
            where: { userId: scope.userId, isDeleted: false, invoiceId: { in: invoiceIds } },
            select: { invoiceId: true, totalAmount: true },
        }))
        : new Map();
    const lastInvoice = await prisma_1.prisma.invoice.findFirst({
        where: { invoiceNumber: { not: null } },
        orderBy: { createdAt: 'desc' },
        select: { invoiceNumber: true },
    });
    let nextInvoiceNumber = 'INV-000001';
    if (lastInvoice?.invoiceNumber) {
        const m = lastInvoice.invoiceNumber.match(/(\D*)(\d+)$/);
        if (m) {
            nextInvoiceNumber = `${m[1]}${String(parseInt(m[2], 10) + 1).padStart(6, '0')}`;
        }
    }
    const formatted = invoices.map((invoice) => {
        const totalPaidInfo = paymentMap[invoice.id] ?? { totalPaid: 0, lastPaymentDate: null };
        const customFieldsObject = {};
        const invoiceValues = customValueMap[invoice.id] ?? {};
        tableFields.forEach((f) => {
            customFieldsObject[f.fieldSlug] = invoiceValues[f.id] ?? null;
        });
        const contactForDisplay = invoice.contact
            ? {
                id: invoice.contact.id,
                name: (0, contactIdentity_1.resolveDisplayName)(invoice.contact),
                email: invoice.contact.email ?? null,
                phone: invoice.contact.mobile ?? null,
                image: '',
            }
            : null;
        const billToContactForDisplay = invoice.billToContact
            ? {
                id: invoice.billToContact.id,
                name: (0, contactIdentity_1.resolveDisplayName)(invoice.billToContact),
                email: invoice.billToContact.email ?? null,
                phone: invoice.billToContact.mobile ?? null,
                image: '',
                billingAddress: null,
            }
            : null;
        return {
            id: invoice.id,
            invoiceNumber: invoice.invoiceNumber,
            invoiceType: invoice.invoiceType,
            convertedFromId: invoice.convertedFromId,
            convertedAt: invoice.convertedAt ? invoice.convertedAt.toISOString() : null,
            publicViewToken: invoice.publicViewToken,
            publicViewEnabled: invoice.publicViewEnabled,
            paymentOptions: invoice.paymentOptions ?? [],
            contactId: invoice.contactId ?? null,
            customer: contactForDisplay ?? formatCustomer(invoice.customer, baseUrl),
            invoiceDate: formatDateShort(invoice.invoiceDate),
            dueDate: formatDateShort(invoice.dueDate),
            referenceNo: invoice.referenceNo,
            status: invoice.status,
            payment_method: invoice.payment_method,
            taxableAmount: invoice.taxableAmount,
            totalDiscount: invoice.totalDiscount,
            vat: invoice.vat,
            TotalAmount: invoice.TotalAmount,
            roundOff: invoice.roundOff,
            totalPaid: totalPaidInfo.totalPaid,
            remainingBalance: (0, aging_1.netInvoiceOutstanding)(invoice.TotalAmount, totalPaidInfo.totalPaid, creditNoteMap.get(invoice.id) ?? money_1.ZERO).toNumber(),
            lastPaymentDate: formatDateShort(totalPaidInfo.lastPaymentDate),
            items: invoice.items,
            itemsCount: Array.isArray(invoice.items) ? invoice.items.length : 0,
            billFrom: formatBillFromUser(invoice.billFromUser, baseUrl),
            billToContactId: invoice.billToContactId ?? null,
            billTo: billToContactForDisplay ?? formatCustomer(invoice.billToCustomer, baseUrl, true),
            bank: formatBank(invoice.bank),
            notes: invoice.notes,
            termsAndCondition: invoice.termsAndCondition,
            isRecurring: invoice.isRecurring,
            sign_type: invoice.sign_type,
            signature: invoice.sign_type === 'eSignature'
                ? { name: invoice.signatureName, image: invoice.signatureImage ? `${baseUrl}${invoice.signatureImage.replace(/\\/g, '/')}` : null }
                : null,
            customFields: customFieldsObject,
            currencyCode: invoice.currencyCode ?? null,
            taxTreatment: invoice.taxTreatment ?? null,
            reverseCharge: invoice.reverseCharge ?? false,
            reverseChargeNote: invoice.reverseChargeNote ?? null,
            createdAt: formatDateShort(invoice.createdAt),
            updatedAt: formatDateShort(invoice.updatedAt),
        };
    });
    res.status(200).json({
        success: true,
        message: 'Invoices retrieved successfully',
        data: {
            invoices: formatted,
            nextInvoiceNumber,
            pagination: {
                total,
                page: pageN,
                limit: limitN,
                totalPages: Math.ceil(total / limitN),
            },
        },
    });
}
async function getAllInvoices(req, res) {
    try {
        await buildInvoiceList(req, res, { isRecurring: false, isDeleted: false });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('List invoices error:', err);
        res.status(500).json({
            success: false,
            message: 'Error fetching invoices',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function getChildInvoices(req, res) {
    try {
        await buildInvoiceList(req, res, { parentInvoice: { not: null }, isDeleted: false });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('List child invoices error:', err);
        res.status(500).json({
            success: false,
            message: 'Error fetching invoices',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function getNextInvoiceNumber(_req, res) {
    try {
        const [prefixSetting, typeSetting, nextSetting] = await Promise.all([
            prisma_1.prisma.generalSetting.findUnique({ where: { key: 'invoicePrefix' } }),
            prisma_1.prisma.generalSetting.findUnique({ where: { key: 'invoiceNumberType' } }),
            prisma_1.prisma.generalSetting.findUnique({ where: { key: 'nextInvoiceNo' } }),
        ]);
        const invoicePrefix = prefixSetting?.value && typeof prefixSetting.value === 'string'
            ? prefixSetting.value
            : 'INV-';
        const invoiceNumberType = typeSetting?.value && typeof typeSetting.value === 'string' ? typeSetting.value : 'auto';
        const lastInvoice = await prisma_1.prisma.invoice.findFirst({
            where: { invoiceNumber: { not: null }, invoiceType: 'INVOICE' },
            orderBy: { createdAt: 'desc' },
            select: { invoiceNumber: true },
        });
        let lastNumber = 0;
        if (lastInvoice?.invoiceNumber) {
            const match = lastInvoice.invoiceNumber.match(/\d+$/);
            if (match)
                lastNumber = parseInt(match[0], 10);
        }
        let configuredNext = 0;
        if (nextSetting) {
            const raw = nextSetting.value;
            const digits = typeof raw === 'string' ? raw.match(/\d+$/)?.[0] : typeof raw === 'number' ? String(raw) : undefined;
            if (digits)
                configuredNext = parseInt(digits, 10);
        }
        const next = Math.max(configuredNext, lastNumber + 1);
        const nextInvoiceNumber = `${invoicePrefix}${String(next).padStart(6, '0')}`;
        res.status(200).json({
            success: true,
            message: 'Next invoice number fetched successfully',
            data: { invoicePrefix, invoiceNumberType, nextInvoiceNumber },
        });
    }
    catch (err) {
        console.error('Error fetching next invoice number:', err);
        res.status(500).json({
            success: false,
            message: 'Error fetching next invoice number',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function buildMinimalList(req, res, excludeIds, notFoundMessage, foundMessage) {
    const scope = (0, tenantScope_1.tenantScope)(req);
    const { search = '' } = (req.body ?? {});
    const where = {
        ...scope,
        id: excludeIds.length > 0 ? { notIn: excludeIds } : undefined,
    };
    if (search) {
        where.OR = [
            { invoiceNumber: { contains: search } },
            { referenceNo: { contains: search } },
            { customer: { name: { contains: search } } },
            { contact: { organisation: { contains: search } } },
            { contact: { firstName: { contains: search } } },
            { contact: { lastName: { contains: search } } },
        ];
    }
    const invoices = await prisma_1.prisma.invoice.findMany({
        where,
        select: {
            id: true,
            invoiceNumber: true,
            referenceNo: true,
            invoiceDate: true,
            status: true,
            TotalAmount: true,
            contactId: true,
            contact: { select: { id: true, firstName: true, lastName: true, organisation: true } },
            customer: { select: { id: true, name: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: search ? undefined : 20,
    });
    const ids = invoices.map((i) => i.id);
    const paymentGroups = ids.length > 0
        ? await prisma_1.prisma.invoicePayment.groupBy({
            by: ['invoiceId'],
            where: { invoiceId: { in: ids }, isVoided: false },
            _sum: { amount: true },
        })
        : [];
    const paymentMap = {};
    for (const p of paymentGroups) {
        paymentMap[p.invoiceId] = Number(p._sum.amount ?? 0);
    }
    const formatted = invoices.map((invoice) => {
        const totalPaid = paymentMap[invoice.id] ?? 0;
        const partyDisplay = invoice.contact
            ? { id: invoice.contact.id, name: (0, contactIdentity_1.resolveDisplayName)(invoice.contact) }
            : invoice.customer
                ? { id: invoice.customer.id, name: invoice.customer.name }
                : null;
        return {
            id: invoice.id,
            invoiceNumber: invoice.invoiceNumber,
            referenceNo: invoice.referenceNo,
            invoiceDate: invoice.invoiceDate,
            status: invoice.status,
            totalAmount: invoice.TotalAmount,
            contactId: invoice.contactId ?? null,
            customer: partyDisplay,
            payment: {
                totalPaid,
                remaining: Number(invoice.TotalAmount) - totalPaid,
            },
        };
    });
    res.status(200).json({
        success: true,
        message: search ? foundMessage : notFoundMessage,
        data: formatted,
        meta: { count: invoices.length, isSearchResult: Boolean(search) },
    });
}
async function listInvoicesMinimal(req, res) {
    try {
        const creditNoteRows = await prisma_1.prisma.creditNote.findMany({
            where: { isDeleted: false },
            select: { invoiceId: true },
        });
        const excludeIds = creditNoteRows.map((r) => r.invoiceId);
        await buildMinimalList(req, res, excludeIds, 'Last 20 invoices without credit notes retrieved successfully', 'Search results for invoices without credit notes retrieved successfully');
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('List minimal invoices error:', err);
        res.status(500).json({
            success: false,
            message: 'Error fetching invoices',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function listInvoicesMinimalWithoutChallan(req, res) {
    try {
        const challanRows = await prisma_1.prisma.deliveryChallan.findMany({
            where: { isDeleted: false, invoiceId: { not: null } },
            select: { invoiceId: true },
        });
        const excludeIds = challanRows.map((r) => r.invoiceId).filter((v) => Boolean(v));
        await buildMinimalList(req, res, excludeIds, 'Last 20 invoices without credit notes and challans retrieved successfully', 'Search results for invoices without credit notes and challans retrieved successfully');
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('List invoices without challans error:', err);
        res.status(500).json({
            success: false,
            message: 'Error fetching invoices without challans',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function getInvoicePaymentDetails(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const invoice = await prisma_1.prisma.invoice.findFirst({
            where: { id, userId, isDeleted: false },
            select: {
                id: true,
                invoiceNumber: true,
                referenceNo: true,
                invoiceDate: true,
                status: true,
                TotalAmount: true,
                contactId: true,
                contact: { select: { id: true, firstName: true, lastName: true, organisation: true, email: true, mobile: true } },
                customer: { select: { id: true, name: true, email: true, phone: true } },
            },
        });
        if (!invoice) {
            res.status(404).json({ success: false, message: 'Invoice not found or has been deleted' });
            return;
        }
        const paymentModes = await prisma_1.prisma.paymentMode.findMany({
            where: { status: true },
            select: { id: true, name: true, slug: true, status: true },
        });
        const paymentAgg = await prisma_1.prisma.invoicePayment.aggregate({
            where: { invoiceId: id, isVoided: false },
            _sum: { amount: true },
            _count: { _all: true },
        });
        const totalPaid = Number(paymentAgg._sum.amount ?? 0);
        const paymentCount = paymentAgg._count._all;
        const creditNoted = (0, aging_1.creditNoteTotalsByInvoice)(await prisma_1.prisma.creditNote.findMany({
            where: { userId, isDeleted: false, invoiceId: id },
            select: { invoiceId: true, totalAmount: true },
        })).get(id) ?? money_1.ZERO;
        const settlement = (0, invoiceOutstanding_1.deriveInvoiceStatus)(invoice.TotalAmount, totalPaid, creditNoted, invoice.status);
        const customerDisplay = invoice.contact
            ? {
                id: invoice.contact.id,
                name: (0, contactIdentity_1.resolveDisplayName)(invoice.contact),
                email: invoice.contact.email ?? null,
                phone: invoice.contact.mobile ?? null,
            }
            : invoice.customer
                ? {
                    id: invoice.customer.id,
                    name: invoice.customer.name,
                    email: invoice.customer.email || null,
                    phone: invoice.customer.phone || null,
                }
                : null;
        res.status(200).json({
            success: true,
            message: 'Invoice minimal details retrieved successfully',
            data: {
                id: invoice.id,
                invoiceNumber: invoice.invoiceNumber,
                referenceNo: invoice.referenceNo,
                invoiceDate: invoice.invoiceDate,
                status: invoice.status,
                totalAmount: invoice.TotalAmount,
                contactId: invoice.contactId ?? null,
                customer: customerDisplay,
                payment: {
                    totalPaid,
                    remaining: settlement.outstanding.toNumber(),
                    paymentCount,
                    isFullyPaid: settlement.status === 'PAID',
                    isPartiallyPaid: settlement.status === 'PARTIALLY_PAID',
                },
                paymentMethods: paymentModes,
            },
            paymentModes,
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('Get invoice minimal error:', err);
        res.status(500).json({
            success: false,
            message: 'Error fetching invoice details',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function deleteInvoice(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const existing = await prisma_1.prisma.invoice.findFirst({ where: { id, userId } });
        if (!existing) {
            res.status(404).json({ message: 'Invoice not found' });
            return;
        }
        const updated = await prisma_1.prisma.$transaction(async (tx) => {
            if (!existing.isDeleted && existing.invoiceType !== 'PROFORMA') {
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
                        referenceType: 'invoice',
                        referenceId: id,
                        unitCost: restockUnitCost,
                        extra: {
                            unitId: item.unit ?? null,
                            notes: `Stock restored from invoice delete ${existing.invoiceNumber ?? id}`,
                            createdBy: userId,
                        },
                    });
                }
            }
            if (!existing.isDeleted) {
                const payments = await tx.invoicePayment.findMany({
                    where: { invoiceId: id, isVoided: false },
                    include: { bank: true, paymentMode: true },
                });
                for (const payment of payments) {
                    await (0, voidPaymentEffects_1.reverseInvoicePaymentEffects)(tx, {
                        userId,
                        payment,
                        remarks: `Void of invoice payment ${payment.id} (invoice deleted)`,
                    });
                    await tx.invoicePayment.update({
                        where: { id: payment.id },
                        data: {
                            isVoided: true,
                            voidedById: userId,
                            voidedAt: new Date(),
                            voidReason: 'Invoice deleted',
                        },
                    });
                }
            }
            await (0, ledgerPosting_1.reverseDocument)(tx, {
                userId,
                sourceType: 'Invoice',
                sourceId: id,
                event: 'issued',
            });
            await (0, ledgerPosting_1.reverseDocument)(tx, {
                userId,
                sourceType: 'Invoice',
                sourceId: id,
                event: 'cogs',
            });
            return tx.invoice.update({
                where: { id },
                data: { isDeleted: true },
            });
        });
        res.status(200).json({ message: 'Invoice deleted successfully', data: updated });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        if ((0, httpErrors_1.handleLedgerError)(res, err))
            return;
        console.error('Delete invoice error:', err);
        res.status(500).json({
            message: 'Error deleting invoice',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function convertQuotationToInvoice(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { quotationId } = req.params;
        const invoice = await prisma_1.prisma.$transaction(async (tx) => {
            const quotation = await tx.quotation.findFirst({ where: { id: quotationId, userId } });
            if (!quotation)
                throw new Error('Quotation not found');
            if (quotation.invoiceId)
                throw new Error('Quotation already converted to invoice');
            const invoiceNumber = await generateNextInvoiceNumber(tx, 'INVOICE');
            const created = await tx.invoice.create({
                data: {
                    invoiceNumber,
                    customerId: quotation.customerId ?? quotation.userId,
                    invoiceDate: new Date(),
                    dueDate: quotation.expiryDate,
                    referenceNo: quotation.referenceNo ?? '',
                    items: quotation.items ?? client_1.Prisma.JsonNull,
                    status: 'DRAFT',
                    taxableAmount: quotation.taxableAmount,
                    TotalAmount: quotation.TotalAmount,
                    vat: quotation.vat,
                    totalDiscount: quotation.totalDiscount,
                    roundOff: quotation.roundOff,
                    bankId: quotation.bankId,
                    notes: quotation.notes,
                    termsAndCondition: quotation.termsAndCondition,
                    sign_type: quotation.sign_type,
                    signatureName: quotation.sign_type === 'eSignature' ? quotation.signatureName : null,
                    signatureImage: quotation.signatureImage,
                    signatureId: quotation.sign_type === 'digitalSignature' ? quotation.signatureId : null,
                    billFrom: quotation.billFrom,
                    billTo: quotation.billTo,
                    userId: quotation.userId,
                },
            });
            await tx.quotation.update({
                where: { id: quotation.id },
                data: { invoiceId: created.id },
            });
            return created;
        });
        res.status(201).json({
            message: 'Quotation converted to invoice successfully',
            data: invoice,
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        const msg = err instanceof Error ? err.message : String(err);
        if (msg === 'Quotation not found') {
            res.status(404).json({ message: msg });
            return;
        }
        console.error('Convert quotation error:', err);
        res.status(500).json({
            message: 'Error converting quotation to invoice',
            error: msg,
        });
    }
}
async function recordInvoicePayment(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { amount, payment_method, received_on, invoiceId, notes, bankId, reference } = req.body;
        const body = req.body;
        const pmtCurrencyCode = typeof body.currencyCode === 'string' && body.currencyCode ? body.currencyCode : undefined;
        const pmtExchangeRate = body.exchangeRate != null ? toDecimal(body.exchangeRate) : undefined;
        if (!amount || amount <= 0) {
            res.status(400).json({
                success: false,
                message: 'Validation failed.',
                errors: { amount: 'Invalid payment amount.' },
            });
            return;
        }
        const result = await prisma_1.prisma.$transaction(async (tx) => {
            const invoice = await tx.invoice.findFirst({ where: { id: invoiceId, userId } });
            if (!invoice)
                throw new Error('INVOICE_NOT_FOUND');
            if (invoice.status === 'PAID')
                throw new Error('INVOICE_ALREADY_PAID');
            const { totalPaid: alreadyPaidDec, creditNoted } = await (0, invoiceOutstanding_1.getInvoiceSettlement)(tx, invoice.id, userId);
            const alreadyPaid = alreadyPaidDec.toNumber();
            const { outstanding } = (0, invoiceOutstanding_1.deriveInvoiceStatus)(invoice.TotalAmount, alreadyPaidDec, creditNoted, invoice.status);
            const remainingBalance = outstanding.toNumber();
            if (new client_1.Prisma.Decimal(amount).gt(outstanding.add(invoiceOutstanding_1.OUTSTANDING_TOLERANCE))) {
                throw new Error(`PAYMENT_EXCEEDS:${remainingBalance}`);
            }
            const paymentModeDoc = await tx.paymentMode.findUnique({ where: { id: payment_method } });
            if (!paymentModeDoc)
                throw new Error('PAYMENT_MODE_NOT_FOUND');
            const isCash = paymentModeDoc.slug?.toLowerCase() === 'cash';
            const paymentDate = safeDate(received_on) ?? new Date();
            const ledgerSettings = await tx.companySettings.findFirst({ where: { userId } });
            const didPostPayment = (0, postingGate_1.shouldPost)(ledgerSettings, paymentDate);
            let bank = null;
            if (!isCash) {
                bank = await tx.bankDetail.findFirst({ where: { id: bankId, userId } });
                if (!bank)
                    throw new Error('BANK_NOT_FOUND');
            }
            const paymentTxn = await tx.paymentTransaction.create({
                data: {
                    userId,
                    invoiceId: invoice.id,
                    kind: 'OFFLINE',
                    status: 'CAPTURED',
                    amount: toDecimal(amount),
                    ...(pmtCurrencyCode ? { currency: pmtCurrencyCode } : {}),
                    metadata: {
                        source: 'manual_record_payment',
                        paymentMode: paymentModeDoc.slug ?? paymentModeDoc.id,
                        receivedOn: (safeDate(received_on) ?? new Date()).toISOString(),
                        ...(reference ? { reference } : {}),
                    },
                },
            });
            const payment = await tx.invoicePayment.create({
                data: {
                    invoiceId: invoice.id,
                    amount: toDecimal(amount),
                    paymentModeId: paymentModeDoc.id,
                    bankId: bank ? bank.id : null,
                    movedBankBalance: !!bank,
                    received_on: safeDate(received_on) ?? new Date(),
                    notes: notes ?? '',
                    received_by: userId,
                    paymentTransactionId: paymentTxn.id,
                    ...(reference ? { reference } : {}),
                    ...(pmtCurrencyCode ? { currencyCode: pmtCurrencyCode } : {}),
                    ...(pmtExchangeRate !== undefined ? { exchangeRate: pmtExchangeRate } : {}),
                },
            });
            let bankTransaction = null;
            if (bank) {
                const baseAmount = (0, money_1.toBaseAmount)(amount, pmtExchangeRate ?? null);
                const balanceBefore = Number(bank.currentBalance ?? 0);
                const newBalance = Number((balanceBefore + baseAmount).toFixed(2));
                await tx.bankDetail.update({
                    where: { id: bank.id },
                    data: { currentBalance: toDecimal(newBalance), asOnDate: new Date() },
                });
                bankTransaction = await tx.bankTransaction.create({
                    data: {
                        bankAccountId: bank.id,
                        transactionDate: paymentDate,
                        type: 'TRANSFER_IN',
                        amount: toDecimal(baseAmount),
                        balanceBefore: toDecimal(balanceBefore),
                        balanceAfter: toDecimal(newBalance),
                        paymentModeId: paymentModeDoc.id,
                        remarks: notes ?? `Invoice Payment - ${invoice.invoiceNumber ?? invoice.id}`,
                        relatedType: 'INVOICE_PAYMENT',
                        relatedId: payment.id,
                        ...(0, explainedBankFields_1.explainedBankFields)({
                            postedSourceType: 'InvoicePayment',
                            postedSourceId: payment.id,
                            posted: didPostPayment,
                            approvedById: userId,
                            approvedAt: new Date(),
                        }),
                    },
                });
            }
            const documentRate = invoice.exchangeRate ?? new client_1.Prisma.Decimal(1);
            const paymentRate = pmtExchangeRate ?? documentRate;
            await (0, ledgerPosting_1.postInvoicePayment)(tx, {
                userId,
                invoiceId: invoice.id,
                paymentId: payment.id,
                date: safeDate(received_on) ?? new Date(),
                amount: String(payment.amount),
                paymentModeSlug: paymentModeDoc.slug ?? null,
                bankGlAccountId: bank?.accountId ?? null,
                ...(pmtCurrencyCode ? { currencyCode: pmtCurrencyCode, paymentRate, documentRate } : {}),
            });
            const newTotalPaid = alreadyPaid + amount;
            const after = (0, invoiceOutstanding_1.deriveInvoiceStatus)(invoice.TotalAmount, newTotalPaid, creditNoted, invoice.status);
            const updatedInvoice = await tx.invoice.update({
                where: { id: invoice.id },
                data: { status: after.status },
            });
            return {
                payment,
                bankTransaction,
                invoice_status: updatedInvoice.status,
                remaining_balance: after.outstanding.toNumber(),
            };
        });
        res.status(201).json({
            success: true,
            message: 'Payment recorded successfully',
            data: {
                payment: result.payment,
                bank_transaction: result.bankTransaction,
                invoice_status: result.invoice_status,
                remaining_balance: result.remaining_balance,
            },
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        if ((0, httpErrors_1.handleLedgerError)(res, err))
            return;
        const message = err instanceof Error ? err.message : String(err);
        const friendly = {
            INVOICE_NOT_FOUND: { status: 400, field: 'invoiceId', msg: 'Invoice not found.' },
            INVOICE_ALREADY_PAID: { status: 400, field: 'invoiceId', msg: 'Invoice is already fully paid.' },
            BANK_NOT_FOUND: { status: 400, field: 'bankId', msg: 'Bank account not found.' },
            PAYMENT_MODE_NOT_FOUND: { status: 400, field: 'payment_method', msg: 'Payment mode not found.' },
        };
        if (message.startsWith('PAYMENT_EXCEEDS:')) {
            const remaining = message.split(':')[1];
            res.status(400).json({
                success: false,
                message: 'Validation failed.',
                errors: { amount: `Payment exceeds remaining balance. Remaining: ${remaining}` },
            });
            return;
        }
        if (friendly[message]) {
            const f = friendly[message];
            res.status(f.status).json({
                success: false,
                message: 'Validation failed.',
                errors: { [f.field]: f.msg },
            });
            return;
        }
        console.error('Record payment error:', err);
        res.status(500).json({
            success: false,
            message: 'Error recording payment',
            error: message,
        });
    }
}
async function convertProformaToInvoice(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const newInvoice = await prisma_1.prisma.$transaction(async (tx) => {
            const source = await tx.invoice.findFirst({
                where: { id, userId, isDeleted: false },
            });
            if (!source) {
                throw new Error('NOT_FOUND');
            }
            if (source.invoiceType !== 'PROFORMA') {
                throw new Error('NOT_PROFORMA');
            }
            if (source.convertedAt) {
                throw new Error('ALREADY_CONVERTED');
            }
            const newNumber = await generateNextInvoiceNumber(tx, 'INVOICE');
            const { id: _id, createdAt: _ca, updatedAt: _ua, invoiceNumber: _in, ...rest } = source;
            const created = await tx.invoice.create({
                data: {
                    ...rest,
                    items: (rest.items ?? client_1.Prisma.JsonNull),
                    paymentOptions: (rest.paymentOptions ?? client_1.Prisma.JsonNull),
                    invoiceType: 'INVOICE',
                    invoiceNumber: newNumber,
                    convertedFromId: source.id,
                    convertedAt: null,
                    status: 'UNPAID',
                },
            });
            await tx.invoice.update({
                where: { id: source.id },
                data: { convertedAt: new Date() },
            });
            await (0, ledgerPosting_1.postInvoiceIssued)(tx, {
                userId,
                invoiceId: created.id,
                date: created.invoiceDate ?? new Date(),
                total: String(created.TotalAmount),
                tax: String(created.vat ?? 0),
            });
            const items = created.items ?? [];
            let convertCogs = money_1.ZERO;
            for (const item of items) {
                const productId = item.productId ?? item.id;
                if (!productId || !item.qty)
                    continue;
                const product = await tx.product.findUnique({
                    where: { id: productId },
                    select: { item_type: true, valuationMethod: true },
                });
                if (product?.item_type === 'Service')
                    continue;
                if (product?.valuationMethod !== 'FIFO') {
                    const invForCogs = await tx.inventory.findFirst({
                        where: { productId, userId, isDeleted: false },
                    });
                    if (invForCogs) {
                        const issue = (0, inventoryCost_1.applyIssue)({ quantityOnHand: invForCogs.quantityOnHand, avgCost: invForCogs.avgCost }, String(item.qty));
                        convertCogs = convertCogs.plus(issue.cogs);
                    }
                }
                await (0, stockAdjust_1.applyStockAdjustment)(tx, {
                    productId,
                    userId,
                    qtyDelta: -item.qty,
                    type: 'stock_out',
                    referenceType: 'invoice',
                    referenceId: created.id,
                    extra: { unitId: item.unit ?? null, createdBy: userId },
                });
            }
            await (0, ledgerPosting_1.postSaleCogs)(tx, {
                userId,
                invoiceId: created.id,
                date: created.invoiceDate ?? new Date(),
                cost: convertCogs.toString(),
            });
            return created;
        });
        res.status(201).json({
            success: true,
            message: 'Proforma converted to invoice',
            data: { invoice: { ...newInvoice } },
        });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        if ((0, httpErrors_1.handleLedgerError)(res, err))
            return;
        const msg = err instanceof Error ? err.message : String(err);
        if (msg === 'NOT_FOUND') {
            res.status(404).json({ success: false, message: 'Invoice not found' });
            return;
        }
        if (msg === 'NOT_PROFORMA') {
            res.status(400).json({ success: false, message: 'Only proformas can be converted' });
            return;
        }
        if (msg === 'ALREADY_CONVERTED') {
            res.status(400).json({ success: false, message: 'Proforma already converted' });
            return;
        }
        console.error('convertProformaToInvoice error:', err);
        res.status(500).json({ success: false, message: 'Failed to convert proforma' });
    }
}
async function getRecurringInvoices(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const page = Math.max(1, parseInt(req.query.page ?? '1', 10));
        const limit = Math.min(100, Math.max(1, parseInt(req.query.limit ?? '10', 10)));
        const search = (req.query.search ?? '').trim();
        const where = {
            userId,
            isDeleted: false,
            isRecurring: true,
            parentInvoice: null,
            invoiceType: 'INVOICE',
        };
        if (search) {
            where.OR = [
                { invoiceNumber: { contains: search } },
            ];
        }
        const [rows, total] = await Promise.all([
            prisma_1.prisma.invoice.findMany({
                where,
                orderBy: { createdAt: 'desc' },
                skip: (page - 1) * limit,
                take: limit,
                include: {
                    billToCustomer: { select: { id: true, name: true } },
                    _count: { select: { children: true } },
                },
            }),
            prisma_1.prisma.invoice.count({ where }),
        ]);
        const data = rows.map((inv) => ({
            id: inv.id,
            invoiceNumber: inv.invoiceNumber,
            customer: inv.billToCustomer ? { id: inv.billToCustomer.id, name: inv.billToCustomer.name } : null,
            repeatEvery: inv.repeatEvery,
            customIntervalNumber: inv.customIntervalNumber,
            customIntervalType: inv.customIntervalType,
            startOn: inv.startOn,
            endsOn: inv.endsOn,
            neverExpire: inv.neverExpire,
            stopped: inv.stopped,
            lastRecurringDate: inv.lastRecurringDate,
            nextRecurringDate: inv.nextRecurringDate,
            childrenCount: inv._count.children,
            TotalAmount: inv.TotalAmount,
        }));
        res.json({
            success: true,
            data: {
                recurringInvoices: data,
                pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
            },
        });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('getRecurringInvoices error:', err);
        res.status(500).json({ success: false, message: 'Failed to list recurring invoices' });
    }
}
async function getInvoiceChildren(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const parent = await prisma_1.prisma.invoice.findFirst({
            where: { id, userId, isDeleted: false },
            select: { id: true, isRecurring: true },
        });
        if (!parent) {
            res.status(404).json({ success: false, message: 'Recurring parent not found' });
            return;
        }
        const rows = await prisma_1.prisma.invoice.findMany({
            where: { parentInvoice: id, isDeleted: false },
            orderBy: { createdAt: 'desc' },
            select: {
                id: true,
                invoiceNumber: true,
                invoiceDate: true,
                dueDate: true,
                status: true,
                TotalAmount: true,
            },
        });
        res.json({
            success: true,
            data: {
                children: rows.map((r) => ({ ...r })),
            },
        });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('getInvoiceChildren error:', err);
        res.status(500).json({ success: false, message: 'Failed to list child invoices' });
    }
}
async function runRecurringNow(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const owned = await prisma_1.prisma.invoice.findFirst({
            where: { id, userId, isDeleted: false, isRecurring: true, parentInvoice: null },
            select: { id: true, stopped: true },
        });
        if (!owned) {
            res.status(404).json({ success: false, message: 'Recurring parent not found' });
            return;
        }
        if (owned.stopped) {
            res.status(400).json({ success: false, message: 'Recurring schedule is stopped. Resume it first.' });
            return;
        }
        const out = await (0, recurringInvoiceRunner_1.runRecurringForInvoice)(id);
        res.status(201).json({
            success: true,
            message: 'Recurring iteration created',
            data: { newInvoiceId: out.newInvoiceId, newInvoiceNumber: out.newInvoiceNumber },
        });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        const msg = err instanceof Error ? err.message : String(err);
        if (msg === 'SOURCE_NOT_FOUND') {
            res.status(404).json({ success: false, message: 'Recurring parent not found' });
            return;
        }
        if (msg === 'SOURCE_STOPPED') {
            res.status(400).json({ success: false, message: 'Recurring schedule is stopped' });
            return;
        }
        console.error('runRecurringNow error:', err);
        res.status(500).json({ success: false, message: 'Failed to run recurring' });
    }
}
async function setRecurringStatus(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const body = req.body;
        if (typeof body.stopped !== 'boolean') {
            res.status(400).json({ success: false, message: 'Body must include { stopped: boolean }' });
            return;
        }
        const existing = await prisma_1.prisma.invoice.findFirst({
            where: { id, userId, isDeleted: false, isRecurring: true, parentInvoice: null },
            select: { id: true },
        });
        if (!existing) {
            res.status(404).json({ success: false, message: 'Recurring parent not found' });
            return;
        }
        const updated = await prisma_1.prisma.invoice.update({
            where: { id },
            data: { stopped: body.stopped },
            select: { id: true, stopped: true },
        });
        res.json({ success: true, message: 'Recurring status updated', data: updated });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('setRecurringStatus error:', err);
        res.status(500).json({ success: false, message: 'Failed to update recurring status' });
    }
}
function generatePublicToken() {
    return (0, crypto_1.randomBytes)(32).toString('hex');
}
async function enablePublicLink(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const existing = await prisma_1.prisma.invoice.findFirst({
            where: { id, userId, isDeleted: false },
            select: { id: true, publicViewToken: true, publicViewEnabled: true },
        });
        if (!existing) {
            res.status(404).json({ success: false, message: 'Invoice not found' });
            return;
        }
        const token = existing.publicViewToken ?? generatePublicToken();
        const updated = await prisma_1.prisma.invoice.update({
            where: { id },
            data: { publicViewToken: token, publicViewEnabled: true },
            select: { id: true, publicViewToken: true, publicViewEnabled: true },
        });
        res.json({ success: true, message: 'Public link enabled', data: updated });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('enablePublicLink error:', err);
        res.status(500).json({ success: false, message: 'Failed to enable public link' });
    }
}
async function disablePublicLink(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const existing = await prisma_1.prisma.invoice.findFirst({
            where: { id, userId, isDeleted: false },
            select: { id: true },
        });
        if (!existing) {
            res.status(404).json({ success: false, message: 'Invoice not found' });
            return;
        }
        const updated = await prisma_1.prisma.invoice.update({
            where: { id },
            data: { publicViewEnabled: false },
            select: { id: true, publicViewToken: true, publicViewEnabled: true },
        });
        res.json({ success: true, message: 'Public link disabled', data: updated });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('disablePublicLink error:', err);
        res.status(500).json({ success: false, message: 'Failed to disable public link' });
    }
}
async function rotatePublicLink(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const existing = await prisma_1.prisma.invoice.findFirst({
            where: { id, userId, isDeleted: false },
            select: { id: true },
        });
        if (!existing) {
            res.status(404).json({ success: false, message: 'Invoice not found' });
            return;
        }
        const updated = await prisma_1.prisma.invoice.update({
            where: { id },
            data: { publicViewToken: generatePublicToken(), publicViewEnabled: true },
            select: { id: true, publicViewToken: true, publicViewEnabled: true },
        });
        res.json({ success: true, message: 'Public link rotated', data: updated });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('rotatePublicLink error:', err);
        res.status(500).json({ success: false, message: 'Failed to rotate public link' });
    }
}
async function approveInvoice(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const existing = await prisma_1.prisma.invoice.findFirst({
            where: { id, userId, isDeleted: false },
        });
        if (!existing) {
            res.status(404).json({ success: false, message: 'Invoice not found' });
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
            const approved = await tx.invoice.update({
                where: { id },
                data: {
                    approvalStatus: 'APPROVED',
                    approvedById: userId,
                    approvedAt: new Date(),
                },
            });
            await postInvoiceLedger(tx, approved, userId);
            return approved;
        });
        res.status(200).json({ success: true, message: 'Invoice approved', data: updated });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        if ((0, httpErrors_1.handleLedgerError)(res, err))
            return;
        console.error('approveInvoice error:', err);
        res.status(500).json({
            success: false,
            message: 'Error approving invoice',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function rejectInvoice(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const { reason } = req.body;
        const existing = await prisma_1.prisma.invoice.findFirst({
            where: { id, userId, isDeleted: false },
        });
        if (!existing) {
            res.status(404).json({ success: false, message: 'Invoice not found' });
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
        const updated = await prisma_1.prisma.invoice.update({
            where: { id },
            data: {
                approvalStatus: 'REJECTED',
                rejectionReason: reason ?? null,
            },
        });
        void userId;
        res.status(200).json({ success: true, message: 'Invoice rejected', data: updated });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('rejectInvoice error:', err);
        res.status(500).json({
            success: false,
            message: 'Error rejecting invoice',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function markInvoiceSent(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const id = req.params.id;
        const existing = await prisma_1.prisma.invoice.findFirst({ where: { id, userId } });
        if (!existing) {
            res.status(404).json({ success: false, message: 'Invoice not found' });
            return;
        }
        if (existing.status !== 'DRAFT') {
            res.status(400).json({
                success: false,
                message: `Only draft invoices can be marked as sent (current status: ${existing.status})`,
            });
            return;
        }
        const updated = await prisma_1.prisma.invoice.update({
            where: { id },
            data: { status: 'SENT' },
        });
        res.status(200).json({ success: true, message: 'Invoice marked as sent', data: updated });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('markInvoiceSent error:', err);
        res.status(500).json({
            success: false,
            message: 'Error marking invoice as sent',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
module.exports = {
    createInvoice,
    updateInvoiceStatus,
    markInvoiceSent,
    sendInvoiceEmail,
    updateInvoice,
    getInvoice,
    getAllInvoices,
    getChildInvoices,
    listInvoicesMinimal,
    getInvoicePaymentDetails,
    convertQuotationToInvoice,
    convertProformaToInvoice,
    recordInvoicePayment,
    listInvoicesMinimalWithoutChallan,
    getNextInvoiceNumber,
    deleteInvoice,
    getRecurringInvoices,
    getInvoiceChildren,
    runRecurringNow,
    setRecurringStatus,
    enablePublicLink,
    disablePublicLink,
    rotatePublicLink,
    approveInvoice,
    rejectInvoice,
};
module.exports.createInvoice = createInvoice;
module.exports.updateInvoiceStatus = updateInvoiceStatus;
module.exports.markInvoiceSent = markInvoiceSent;
module.exports.sendInvoiceEmail = sendInvoiceEmail;
module.exports.updateInvoice = updateInvoice;
module.exports.getInvoice = getInvoice;
module.exports.getAllInvoices = getAllInvoices;
module.exports.getChildInvoices = getChildInvoices;
module.exports.listInvoicesMinimal = listInvoicesMinimal;
module.exports.getInvoicePaymentDetails = getInvoicePaymentDetails;
module.exports.convertQuotationToInvoice = convertQuotationToInvoice;
module.exports.convertProformaToInvoice = convertProformaToInvoice;
module.exports.recordInvoicePayment = recordInvoicePayment;
module.exports.listInvoicesMinimalWithoutChallan = listInvoicesMinimalWithoutChallan;
module.exports.getNextInvoiceNumber = getNextInvoiceNumber;
module.exports.deleteInvoice = deleteInvoice;
module.exports.getRecurringInvoices = getRecurringInvoices;
module.exports.getInvoiceChildren = getInvoiceChildren;
module.exports.runRecurringNow = runRecurringNow;
module.exports.setRecurringStatus = setRecurringStatus;
module.exports.enablePublicLink = enablePublicLink;
module.exports.disablePublicLink = disablePublicLink;
module.exports.rotatePublicLink = rotatePublicLink;
module.exports.approveInvoice = approveInvoice;
module.exports.rejectInvoice = rejectInvoice;
//# sourceMappingURL=invoiceController.js.map