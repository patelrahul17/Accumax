"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createPurchaseOrder = createPurchaseOrder;
exports.listUsersByType = listUsersByType;
exports.getUserById = getUserById;
exports.getRecentProductsWithSearch = getRecentProductsWithSearch;
exports.listBankDetails = listBankDetails;
exports.getUserSignatures = getUserSignatures;
exports.listPurchaseOrders = listPurchaseOrders;
exports.listPurchaseOrdersMinimal = listPurchaseOrdersMinimal;
exports.getPurchaseOrderById = getPurchaseOrderById;
exports.updatePurchaseOrder = updatePurchaseOrder;
exports.deletePurchaseOrder = deletePurchaseOrder;
exports.getAllTaxGroupsDetails = getAllTaxGroupsDetails;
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
const VALID_STATUSES = new Set(['new', 'pending', 'completed', 'cancelled']);
const VALID_SIGN_TYPES = new Set(['none', 'digitalSignature', 'eSignature']);
const VALID_CONVERT_TYPES = new Set(['purchase', 'estimate', 'invoice']);
const VALID_PAYMENT_MODES = new Set([
    'CASH',
    'CREDIT',
    'CHECK',
    'BANK_TRANSFER',
    'OTHER',
]);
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
        taxes: Array.isArray(item.taxes)
            ? item.taxes.map((t) => ({ ...t, percent: asNumber(t.percent, 0), amount: asNumber(t.amount, 0) }))
            : undefined,
        totalTax: item.totalTax !== undefined ? asNumber(item.totalTax, 0) : undefined,
    }));
}
async function generateNextPurchaseOrderId(tx, prefix = 'PO-') {
    const last = await tx.purchaseOrder.findFirst({
        where: { purchaseOrderId: { not: null } },
        orderBy: { purchaseOrderId: 'desc' },
        select: { purchaseOrderId: true },
    });
    let lastNumber = 0;
    if (last?.purchaseOrderId) {
        const match = last.purchaseOrderId.match(/\d+$/);
        if (match)
            lastNumber = parseInt(match[0], 10);
    }
    return `${prefix}${String(lastNumber + 1).padStart(6, '0')}`;
}
async function insertCustomFieldValues(tx, recordId, userId, customFieldsRaw, files) {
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
            module: 'purchaseOrder',
            recordId,
            value,
            createdBy: userId,
        };
    });
    await tx.customFieldValue.createMany({ data: records });
}
async function createPurchaseOrder(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const body = req.body;
        const items = normaliseItems(body.items);
        const billFromId = body.billFrom;
        const legacySupplierId = (body.supplierId ?? body.billTo) ?? null;
        const bodyUserId = body.userId ?? userId;
        const incomingContactId = typeof body.contactId === 'string' && body.contactId ? body.contactId : null;
        if (!incomingContactId && !legacySupplierId) {
            res.status(400).json({ success: false, message: 'A contactId or a supplier (supplierId/billTo) is required.' });
            return;
        }
        let resolvedContactId = incomingContactId;
        let resolvedSupplierId = null;
        let contactDefaultTaxTreatment = null;
        if (incomingContactId) {
            const ownedContact = await prisma_1.prisma.contact.findFirst({
                where: { id: incomingContactId, userId, isDeleted: false },
                select: { id: true, defaultTaxTreatment: true },
            });
            if (!ownedContact) {
                res.status(404).json({ success: false, message: 'Contact not found' });
                return;
            }
            contactDefaultTaxTreatment = ownedContact.defaultTaxTreatment;
            resolvedSupplierId = null;
        }
        else if (legacySupplierId) {
            resolvedSupplierId = legacySupplierId;
            const contactRow = await prisma_1.prisma.contact.findFirst({
                where: { legacySupplierId, userId, isDeleted: false },
                select: { id: true, defaultTaxTreatment: true },
            });
            if (contactRow) {
                resolvedContactId = contactRow.id;
                contactDefaultTaxTreatment = contactRow.defaultTaxTreatment;
            }
        }
        const [user, billFromUser, supplier] = await Promise.all([
            prisma_1.prisma.user.findUnique({ where: { id: bodyUserId } }),
            billFromId ? prisma_1.prisma.user.findUnique({ where: { id: billFromId } }) : Promise.resolve(null),
            resolvedSupplierId ? prisma_1.prisma.supplier.findFirst({ where: { id: resolvedSupplierId, isDeleted: false } }) : Promise.resolve(null),
        ]);
        if (!user)
            throw new Error('Invalid user ID');
        if (!billFromUser) {
            res.status(422).json({ message: 'Invalid bill from user' });
            return;
        }
        if (resolvedSupplierId && !supplier) {
            res.status(422).json({ message: 'Invalid supplier' });
            return;
        }
        const signType = (body.sign_type ?? 'none');
        if (!VALID_SIGN_TYPES.has(signType)) {
            throw new Error('Invalid signature type');
        }
        if (signType === 'eSignature') {
            if (!req.file)
                throw new Error('Signature image is required for eSignature');
            if (!body.signatureName)
                throw new Error('Signature name is required for eSignature');
        }
        const status = (body.status ?? 'new');
        if (!VALID_STATUSES.has(status)) {
            throw new Error(`Invalid status: ${status}`);
        }
        const paymentModeRaw = body.paymentMode;
        let paymentMode = null;
        if (paymentModeRaw) {
            if (!VALID_PAYMENT_MODES.has(paymentModeRaw)) {
                throw new Error(`Invalid payment mode: ${paymentModeRaw}`);
            }
            paymentMode = paymentModeRaw;
        }
        const convertType = (body.convert_type ?? 'purchase');
        if (!VALID_CONVERT_TYPES.has(convertType)) {
            throw new Error(`Invalid convert type: ${convertType}`);
        }
        const docCurrencyCode = (typeof body.currencyCode === 'string' && body.currencyCode ? body.currencyCode : null) ??
            (await resolveDefaultCurrencyCode());
        const docTreatment = (0, taxTreatment_1.parseTaxTreatment)(body.taxTreatment) ?? contactDefaultTaxTreatment ?? 'STANDARD';
        const itemsWithRates = await (0, documentTotals_1.resolveItemTaxRates)(prisma_1.prisma, items);
        const serverTotals = (0, documentTotals_1.computeDocumentTotals)(itemsWithRates);
        (0, documentTotals_1.warnOnTotalsDivergence)('purchaseOrder', 'new', asNumber(body.grandTotal, asNumber(body.TotalAmount, NaN)), serverTotals.grandTotal);
        const finalTaxable = serverTotals.subTotal;
        const finalDiscount = serverTotals.totalDiscount;
        const finalVat = serverTotals.totalTax;
        const finalTotal = serverTotals.grandTotal;
        const enforcedPO = (0, applyTreatment_1.applyDocumentTreatment)(docTreatment, finalVat, items);
        const enforcedVat = enforcedPO.tax;
        const enforcedItems = enforcedPO.items;
        const enforcedTotal = docTreatment === 'STANDARD' ? finalTotal : finalTaxable + enforcedVat - finalDiscount;
        const orderDate = safeDate(body.orderDate) ?? new Date();
        const dueDate = safeDate(body.dueDate) ?? orderDate;
        const files = req.files ?? [];
        const purchaseOrder = await prisma_1.prisma.$transaction(async (tx) => {
            const purchaseOrderId = await generateNextPurchaseOrderId(tx);
            const created = await tx.purchaseOrder.create({
                data: {
                    purchaseOrderId,
                    supplierId: resolvedSupplierId,
                    ...(resolvedContactId ? { contactId: resolvedContactId } : {}),
                    purchaseOrderDate: orderDate,
                    dueDate,
                    referenceNo: body.referenceNo ?? '',
                    items: enforcedItems,
                    status,
                    paymentMode,
                    taxableAmount: toDecimal(finalTaxable),
                    totalDiscount: toDecimal(finalDiscount),
                    vat: toDecimal(enforcedVat),
                    roundOff: Boolean(body.roundOff),
                    TotalAmount: toDecimal(enforcedTotal),
                    bankId: body.bank || null,
                    notes: body.notes ?? '',
                    termsAndCondition: body.termsAndCondition ?? '',
                    sign_type: signType,
                    signatureId: signType === 'digitalSignature' ? (body.signatureId ?? null) : null,
                    signatureImage: signType === 'eSignature' && req.file ? req.file.path : null,
                    signatureName: signType === 'eSignature' ? (body.signatureName ?? null) : null,
                    userId: bodyUserId,
                    billFrom: billFromId,
                    billTo: null,
                    convert_type: convertType,
                    taxTreatment: docTreatment,
                    ...(docCurrencyCode ? { currencyCode: docCurrencyCode } : {}),
                },
            });
            await insertCustomFieldValues(tx, created.id, bodyUserId, body.customFields, files);
            return created;
        });
        res.status(201).json({
            message: 'Purchase order created successfully',
            data: purchaseOrder,
        });
        if (supplier?.supplier_email && process.env.SMTP_EMAIL && process.env.SMTP_PASSWORD) {
            mailerModule
                .sendMail({
                to: supplier.supplier_email,
                subject: 'New Purchase Order Created',
                html: `
                    <h3>Hello ${supplier?.supplier_name ?? ''},</h3>
                    <p>A new purchase order has been created for you.</p>
                    <p><strong>Reference No:</strong> ${purchaseOrder.referenceNo}</p>
                    <p><strong>Total Amount:</strong> ${purchaseOrder.TotalAmount}</p>
                    <p>Due Date: ${new Date(purchaseOrder.dueDate).toLocaleDateString()}</p>
                    <br>
                    <p>Best Regards,<br>Your Company</p>
                `,
            })
                .catch((err) => {
                console.error('Failed to send purchase order email:', err instanceof Error ? err.message : err);
            });
        }
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('Create purchase order error:', err);
        res.status(500).json({
            message: 'Error creating purchase order',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function listUsersByType(req, res) {
    try {
        const { type } = req.params;
        const { search } = req.query;
        if (![1, 2].includes(Number(type))) {
            res.status(400).json({
                success: false,
                message: 'Invalid user type. Must be 1 (regular) or 2 (supplier)',
            });
            return;
        }
        const where = { user_type: Number(type) };
        if (search) {
            where.OR = [
                { firstName: { contains: search } },
                { lastName: { contains: search } },
                { email: { contains: search } },
                { phone: { contains: search } },
            ];
        }
        const users = await prisma_1.prisma.user.findMany({
            where,
            orderBy: { createdAt: 'desc' },
        });
        const baseUrl = buildBaseUrl(req);
        res.status(200).json({
            success: true,
            count: users.length,
            data: users.map((user) => ({
                id: user.id,
                firstName: user.firstName,
                lastName: user.lastName,
                email: user.email,
                phone: user.phone,
                user_type: user.user_type,
                profileImage: user.profileImage
                    ? `${baseUrl}${user.profileImage.replace(/\\/g, '/')}`
                    : null,
                address: user.address,
                balance: Number(user.balance),
                balance_type: user.balance_type,
                createdAt: user.createdAt,
            })),
        });
    }
    catch (err) {
        console.error('Error listing users:', err);
        res.status(500).json({
            success: false,
            message: 'Failed to retrieve users',
            error: process.env.NODE_ENV === 'development' ? (err instanceof Error ? err.message : String(err)) : undefined,
        });
    }
}
async function getUserById(req, res) {
    try {
        const { id } = req.params;
        const user = await prisma_1.prisma.user.findUnique({ where: { id } });
        if (!user) {
            res.status(404).json({
                success: false,
                message: 'User not found',
            });
            return;
        }
        const baseUrl = buildBaseUrl(req);
        const responseData = {
            id: user.id,
            firstName: user.firstName,
            lastName: user.lastName,
            email: user.email,
            phone: user.phone,
            user_type: user.user_type,
            profileImage: user.profileImage
                ? `${baseUrl}${user.profileImage.replace(/\\/g, '/')}`
                : null,
            address: user.address,
            country: user.countryId,
            state: user.stateId,
            city: user.cityId,
            postalCode: user.postalCode,
            gender: user.gender,
            dateOfBirth: user.dateOfBirth,
            balance: Number(user.balance),
            balance_type: user.balance_type,
            createdAt: user.createdAt,
            updatedAt: user.updatedAt,
        };
        res.status(200).json({
            success: true,
            data: responseData,
        });
    }
    catch (err) {
        console.error('Error fetching user:', err);
        res.status(500).json({
            success: false,
            message: 'Failed to retrieve user details',
            error: process.env.NODE_ENV === 'development' ? (err instanceof Error ? err.message : String(err)) : undefined,
        });
    }
}
async function getRecentProductsWithSearch(req, res) {
    try {
        const { search = '', limit = '100', currencyCode: queryCur } = req.query;
        const numLimit = parseInt(limit, 10);
        const trimmed = search.trim();
        const searchClause = trimmed
            ? {
                OR: [
                    { name: { contains: search } },
                    { code: { contains: search } },
                    { description: { contains: search } },
                    { barcode: { contains: search } },
                ],
            }
            : {};
        let currencyClause = {};
        if (queryCur) {
            currencyClause = {
                OR: [
                    { currencyCode: queryCur },
                    { currencyCode: null },
                ],
            };
        }
        const where = queryCur
            ? { AND: [searchClause, currencyClause] }
            : searchClause;
        const tenantId = (0, tenantScope_1.requireUserId)(req);
        const products = await prisma_1.prisma.product.findMany({
            where,
            include: {
                category: { select: { id: true, category_name: true } },
                brand: { select: { id: true, brand_name: true } },
                unit: { select: { id: true, unit_name: true, short_name: true } },
                taxGroup: {
                    include: {
                        tax_rates: { select: { id: true, name: true, rate: true, isActive: true } },
                    },
                },
            },
            orderBy: { createdAt: 'desc' },
            take: trimmed ? undefined : numLimit,
        });
        const productIds = products.map((p) => p.id);
        const inventoryRows = await prisma_1.prisma.inventory.findMany({
            where: { productId: { in: productIds }, userId: tenantId },
            select: { productId: true, quantity: true },
        });
        const inventoryByProductId = new Map(inventoryRows.map((r) => [r.productId, r.quantity]));
        const formattedProducts = products.map((product) => {
            let totalTaxRate = 0;
            let taxDetails = null;
            if (product.taxGroup) {
                totalTaxRate = product.taxGroup.tax_rates.reduce((total, rate) => total + Number(rate.rate ?? 0), 0);
                taxDetails = {
                    group_id: product.taxGroup.id,
                    group_name: product.taxGroup.tax_name,
                    total_rate: totalTaxRate,
                    components: product.taxGroup.tax_rates.map((rate) => ({
                        rate_id: rate.id,
                        name: rate.name,
                        rate: rate.rate,
                        status: rate.isActive,
                    })),
                };
            }
            return {
                id: product.id,
                item_type: product.item_type,
                enable_inventory: product.enable_inventory,
                name: product.name,
                code: product.code,
                category: {
                    id: product.category?.id,
                    name: product.category?.category_name,
                },
                brand: {
                    id: product.brand?.id,
                    name: product.brand?.brand_name,
                },
                unit: {
                    id: product.unit?.id,
                    name: product.unit?.short_name,
                },
                prices: {
                    selling: Number(product.selling_price),
                    purchase: Number(product.purchase_price),
                    selling_with_tax: Number(product.selling_price) * (1 + totalTaxRate / 100),
                    purchase_with_tax: Number(product.purchase_price) * (1 + totalTaxRate / 100),
                },
                discount: {
                    type: product.discount_type,
                    value: Number(product.discount_value),
                },
                tax: taxDetails,
                barcode: product.barcode,
                stock: {
                    quantity: inventoryByProductId.has(product.id)
                        ? inventoryByProductId.get(product.id)
                        : product.stock,
                    alert_quantity: product.alert_quantity,
                },
                description: product.description,
                images: {
                    main: product.product_image,
                    gallery: product.gallery_images ?? [],
                },
                status: product.status,
                currencyCode: product.currencyCode ?? null,
                createdAt: product.createdAt,
                updatedAt: product.updatedAt,
            };
        });
        res.status(200).json({
            success: true,
            message: trimmed ? 'Product search results' : `Last ${numLimit} products retrieved`,
            data: formattedProducts,
            count: formattedProducts.length,
            pagination: {
                limit: numLimit,
                returned: formattedProducts.length,
            },
        });
    }
    catch (error) {
        console.error('Product fetch error:', error);
        res.status(500).json({
            success: false,
            message: 'Server error while fetching products',
            error: process.env.NODE_ENV === 'development' ? (error instanceof Error ? error.message : String(error)) : null,
        });
    }
}
async function listBankDetails(req, res) {
    try {
        const { userId, status, search = '' } = req.query;
        const where = { isDeleted: false };
        if (userId) {
            where.userId = userId;
        }
        if (status !== undefined) {
            where.status = status === 'true';
        }
        if (search) {
            where.OR = [
                { accountHoldername: { contains: search } },
                { bankName: { contains: search } },
                { branchName: { contains: search } },
                { accountNumber: { contains: search } },
                { IFSCCode: { contains: search } },
            ];
        }
        const bankDetails = await prisma_1.prisma.bankDetail.findMany({
            where,
            orderBy: { createdAt: 'desc' },
            take: search ? undefined : 10,
        });
        const transformedDetails = bankDetails.map((detail) => ({
            id: detail.id,
            accountHoldername: detail.accountHoldername,
            bankName: detail.bankName,
            branchName: detail.branchName,
            accountNumber: detail.accountNumber,
            IFSCCode: detail.IFSCCode,
            accountType: detail.accountType,
            openingBalance: detail.openingBalance ? parseFloat(detail.openingBalance.toString()) : 0,
            currentBalance: detail.currentBalance ? parseFloat(detail.currentBalance.toString()) : 0,
            asOnDate: detail.asOnDate,
            status: detail.status,
            userId: detail.userId,
            createdAt: detail.createdAt,
            updatedAt: detail.updatedAt,
        }));
        res.status(200).json({
            success: true,
            message: search ? 'Search results for bank details' : 'Last 10 bank details retrieved',
            data: transformedDetails,
            count: transformedDetails.length,
        });
    }
    catch (err) {
        console.error('List bank details error:', err);
        res.status(500).json({
            success: false,
            message: 'Error fetching bank details',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function getUserSignatures(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { search = '', status } = req.query;
        const where = {
            userId,
            isDeleted: false,
        };
        if (search) {
            where.signatureName = { contains: search };
        }
        if (status !== undefined) {
            where.status = status === 'true';
        }
        const signatures = await prisma_1.prisma.signature.findMany({
            where,
            orderBy: { createdAt: 'desc' },
            take: search ? undefined : 10,
        });
        const baseUrl = buildBaseUrl(req);
        const formattedSignatures = signatures.map((sig) => ({
            id: sig.id,
            signatureName: sig.signatureName,
            signatureImage: sig.signatureImage
                ? `${baseUrl}${sig.signatureImage.replace(/\\/g, '/')}`
                : null,
            status: sig.status,
            markAsDefault: sig.markAsDefault,
            createdAt: sig.createdAt,
            updatedAt: sig.updatedAt,
        }));
        res.status(200).json({
            success: true,
            message: search ? 'Search results for signatures' : 'Last 10 signatures retrieved',
            data: formattedSignatures,
            count: formattedSignatures.length,
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('Error fetching signatures:', err);
        res.status(500).json({
            success: false,
            message: 'Error fetching signatures',
            error: process.env.NODE_ENV === 'development'
                ? err instanceof Error ? err.message : String(err)
                : 'Internal server error',
        });
    }
}
async function listPurchaseOrders(req, res) {
    try {
        const scope = (0, tenantScope_1.tenantScope)(req);
        const { page = '1', limit = '10', status, search = '', startDate, endDate, } = req.query;
        const pageN = Number(page);
        const limitN = Number(limit);
        const skip = (pageN - 1) * limitN;
        const where = { ...scope };
        if (status) {
            const normalised = status.toLowerCase();
            if (VALID_STATUSES.has(normalised)) {
                where.status = normalised;
            }
        }
        if (startDate || endDate) {
            where.purchaseOrderDate = {};
            if (startDate)
                where.purchaseOrderDate.gte = new Date(startDate);
            if (endDate)
                where.purchaseOrderDate.lte = new Date(endDate);
        }
        if (search) {
            where.OR = [
                { purchaseOrderId: { contains: search } },
                { referenceNo: { contains: search } },
                { notes: { contains: search } },
            ];
        }
        const [total, purchaseOrders] = await Promise.all([
            prisma_1.prisma.purchaseOrder.count({ where }),
            prisma_1.prisma.purchaseOrder.findMany({
                where,
                include: {
                    signature: { select: { id: true, signatureName: true } },
                    billToUser: {
                        select: {
                            id: true,
                            firstName: true,
                            lastName: true,
                            email: true,
                            profileImage: true,
                            phone: true,
                        },
                    },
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
                orderBy: { createdAt: 'desc' },
                skip,
                take: limitN,
            }),
        ]);
        const purchaseOrderModule = await prisma_1.prisma.module.findFirst({
            where: { moduleSlug: 'purchase-orders' },
        });
        let tableFields = [];
        if (purchaseOrderModule) {
            tableFields = await prisma_1.prisma.customField.findMany({
                where: { moduleId: purchaseOrderModule.id, showInTable: true, deletedAt: null },
                select: { id: true, fieldSlug: true, labelName: true },
            });
        }
        const purchaseOrderIds = purchaseOrders.map((po) => po.id);
        const customValues = await prisma_1.prisma.customFieldValue.findMany({
            where: { module: 'purchaseOrder', recordId: { in: purchaseOrderIds } },
        });
        const customValueMap = {};
        customValues.forEach((val) => {
            if (!customValueMap[val.recordId])
                customValueMap[val.recordId] = {};
            customValueMap[val.recordId][val.customFieldId] = val.value;
        });
        const lastPurchaseOrder = await prisma_1.prisma.purchaseOrder.findFirst({
            where: { purchaseOrderId: { not: null } },
            orderBy: { purchaseOrderId: 'desc' },
            select: { purchaseOrderId: true },
        });
        let nextPurchaseOrderId = 'PO-000001';
        if (lastPurchaseOrder?.purchaseOrderId) {
            const m = lastPurchaseOrder.purchaseOrderId.match(/(\D*)(\d+)$/);
            if (m) {
                nextPurchaseOrderId = `${m[1]}${String(parseInt(m[2], 10) + 1).padStart(6, '0')}`;
            }
        }
        const baseUrl = buildBaseUrl(req);
        const formattedOrders = await Promise.all(purchaseOrders.map(async (order) => {
            const signatureImage = order.signatureImage
                ? `${baseUrl}${order.signatureImage.replace(/\\/g, '/')}`
                : null;
            const vendorDetails = order.contact
                ? {
                    id: order.contact.id,
                    name: (0, contactIdentity_1.resolveDisplayName)(order.contact),
                    email: order.contact.email ?? null,
                    phone: order.contact.mobile ?? null,
                    profileImage: '',
                }
                : order.supplier
                    ? formatSupplierParty(order.supplier, baseUrl)
                    : null;
            const billToDetails = order.contact
                ? {
                    id: order.contact.id,
                    name: (0, contactIdentity_1.resolveDisplayName)(order.contact),
                    email: order.contact.email ?? null,
                    phone: order.contact.mobile ?? null,
                    profileImage: '',
                }
                : order.supplier
                    ? formatSupplierParty(order.supplier, baseUrl)
                    : order.billToUser
                        ? {
                            id: order.billToUser.id,
                            name: `${order.billToUser.firstName || ''} ${order.billToUser.lastName || ''}`.trim(),
                            email: order.billToUser.email || null,
                            phone: order.billToUser.phone || null,
                            profileImage: order.billToUser.profileImage
                                ? `${baseUrl}${order.billToUser.profileImage.replace(/\\/g, '/')}`
                                : '',
                        }
                        : null;
            const bankDetails = order.bank
                ? {
                    id: order.bank.id,
                    name: order.bank.bankName || null,
                    accountNumber: order.bank.accountNumber || null,
                    accountHolderName: order.bank.accountHoldername || null,
                    ifscCode: order.bank.IFSCCode || null,
                }
                : null;
            let signatureDetails = null;
            if (order.sign_type === 'eSignature') {
                signatureDetails = {
                    name: order.signatureName || null,
                    image: signatureImage,
                };
            }
            else if (order.signature) {
                signatureDetails = {
                    id: order.signature.id,
                    name: order.signature.signatureName || null,
                };
            }
            const customFieldsObject = {};
            const orderValues = customValueMap[order.id] || {};
            tableFields.forEach((field) => {
                customFieldsObject[field.fieldSlug] = orderValues[field.id] ?? null;
            });
            const convertedPurchase = await prisma_1.prisma.purchase.findFirst({
                where: { purchaseOrderId: order.id },
                select: { id: true },
            });
            const itemsArr = Array.isArray(order.items) ? order.items : [];
            return {
                id: order.id,
                purchaseOrderId: order.purchaseOrderId,
                vendor: vendorDetails,
                purchaseOrderDate: formatDateShort(order.purchaseOrderDate),
                dueDate: formatDateShort(order.dueDate),
                referenceNo: order.referenceNo,
                status: order.status,
                paymentMode: order.paymentMode,
                taxableAmount: order.taxableAmount,
                totalDiscount: order.totalDiscount,
                vat: order.vat,
                TotalAmount: order.TotalAmount,
                itemsCount: itemsArr.length,
                billFrom: order.billFrom,
                billTo: billToDetails,
                notes: order.notes,
                sign_type: order.sign_type,
                signature: signatureDetails,
                bank: bankDetails,
                convert_type: order.convert_type,
                convertedToPurchase: convertedPurchase ? true : false,
                currencyCode: order.currencyCode ?? null,
                taxTreatment: order.taxTreatment ?? null,
                customFields: customFieldsObject,
                createdAt: formatDateShort(order.createdAt),
                updatedAt: formatDateShort(order.updatedAt),
            };
        }));
        res.status(200).json({
            success: true,
            message: 'Purchase orders retrieved successfully',
            data: {
                purchaseOrders: formattedOrders,
                nextPurchaseOrderId,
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
        console.error('List purchase orders error:', err);
        res.status(500).json({
            success: false,
            message: 'Error fetching purchase orders',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function listPurchaseOrdersMinimal(req, res) {
    try {
        const { search = '' } = req.query;
        const usedPurchases = await prisma_1.prisma.purchase.findMany({
            where: { isDeleted: false, purchaseOrderId: { not: null } },
            select: { purchaseOrderId: true },
        });
        const usedIds = usedPurchases
            .map((p) => p.purchaseOrderId)
            .filter((v) => Boolean(v));
        const where = {
            isDeleted: false,
            status: { in: ['new', 'completed'] },
        };
        if (usedIds.length > 0) {
            where.id = { notIn: usedIds };
        }
        if (search) {
            where.purchaseOrderId = { contains: search };
        }
        const purchaseOrders = await prisma_1.prisma.purchaseOrder.findMany({
            where,
            select: { id: true, purchaseOrderId: true },
            orderBy: { createdAt: 'desc' },
        });
        res.status(200).json({
            success: true,
            message: 'Purchase orders retrieved successfully',
            data: purchaseOrders.map((order) => ({
                id: order.id,
                purchaseOrderId: order.purchaseOrderId,
            })),
        });
    }
    catch (err) {
        console.error('List minimal purchase orders error:', err);
        res.status(500).json({
            success: false,
            message: 'Error fetching purchase orders',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function getPurchaseOrderById(req, res) {
    try {
        const { id } = req.params;
        const purchaseOrder = await prisma_1.prisma.purchaseOrder.findFirst({
            where: { id, isDeleted: false },
            include: {
                signature: { select: { id: true, signatureName: true, signatureImage: true } },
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
                        IFSCCode: true,
                        accountHoldername: true,
                        branchName: true,
                    },
                },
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
                        vatRegNumber: true,
                        gstin: true,
                    },
                },
            },
        });
        if (!purchaseOrder) {
            res.status(404).json({ message: 'Purchase order not found' });
            return;
        }
        const purchaseOrderModule = await prisma_1.prisma.module.findFirst({
            where: { moduleSlug: 'purchase-orders' },
        });
        const customFieldsObject = {};
        if (purchaseOrderModule) {
            const fields = await prisma_1.prisma.customField.findMany({
                where: { moduleId: purchaseOrderModule.id, deletedAt: null },
                select: { id: true, fieldSlug: true, labelName: true },
            });
            const values = await prisma_1.prisma.customFieldValue.findMany({
                where: { module: 'purchaseOrder', recordId: purchaseOrder.id },
            });
            const valueMap = {};
            values.forEach((v) => {
                valueMap[v.customFieldId] = v.value;
            });
            fields.forEach((field) => {
                customFieldsObject[field.fieldSlug] = valueMap[field.id] ?? null;
            });
        }
        const baseUrl = buildBaseUrl(req);
        const formatUserDetails = (user) => {
            if (!user)
                return null;
            return {
                id: user.id,
                name: `${user.firstName || ''} ${user.lastName || ''}`.trim(),
                email: user.email || null,
                phone: user.phone || null,
                address: user.address || null,
                profileImage: user.profileImage
                    ? `${baseUrl}${user.profileImage.replace(/\\/g, '/')}`
                    : '',
            };
        };
        let signature = null;
        if (purchaseOrder.sign_type === 'eSignature') {
            signature = {
                name: purchaseOrder.signatureName,
                image: purchaseOrder.signatureImage
                    ? `${baseUrl}${purchaseOrder.signatureImage.replace(/\\/g, '/')}`
                    : null,
            };
        }
        else if (purchaseOrder.sign_type === 'digitalSignature' && purchaseOrder.signature) {
            signature = {
                id: purchaseOrder.signature.id,
                name: purchaseOrder.signature.signatureName,
                image: purchaseOrder.signature.signatureImage
                    ? `${baseUrl}${purchaseOrder.signature.signatureImage.replace(/\\/g, '/')}`
                    : null,
            };
        }
        const bankDetails = purchaseOrder.bank
            ? {
                id: purchaseOrder.bank.id,
                bankName: purchaseOrder.bank.bankName,
                accountNumber: purchaseOrder.bank.accountNumber,
                accountHolderName: purchaseOrder.bank.accountHoldername,
                branchName: purchaseOrder.bank.branchName,
                ifscCode: purchaseOrder.bank.IFSCCode,
            }
            : null;
        const itemsArr = Array.isArray(purchaseOrder.items)
            ? purchaseOrder.items
            : [];
        const formattedItems = itemsArr.map((item) => ({
            id: item.id,
            name: item.name,
            unit: item.unit,
            qty: item.qty,
            rate: item.rate,
            discount: item.discount,
            tax: item.tax,
            tax_group_id: item.tax_group_id,
            discount_type: item.discount_type,
            discount_value: item.discount_value,
            amount: item.amount,
            taxes: item.taxes ?? [],
            totalTax: item.totalTax,
        }));
        const vendorFormatted = purchaseOrder.contact
            ? {
                id: purchaseOrder.contact.id,
                name: (0, contactIdentity_1.resolveDisplayName)(purchaseOrder.contact),
                email: purchaseOrder.contact.email ?? null,
                phone: purchaseOrder.contact.mobile ?? null,
                profileImage: '',
                vatRegNumber: purchaseOrder.contact.vatRegNumber ?? null,
                gstin: purchaseOrder.contact.gstin ?? null,
            }
            : purchaseOrder.supplier
                ? formatSupplierParty(purchaseOrder.supplier, baseUrl)
                : null;
        const billToFormatted = purchaseOrder.contact
            ? {
                id: purchaseOrder.contact.id,
                name: (0, contactIdentity_1.resolveDisplayName)(purchaseOrder.contact),
                email: purchaseOrder.contact.email ?? null,
                phone: purchaseOrder.contact.mobile ?? null,
                address: null,
                profileImage: '',
                vatRegNumber: purchaseOrder.contact.vatRegNumber ?? null,
                gstin: purchaseOrder.contact.gstin ?? null,
            }
            : purchaseOrder.supplier
                ? formatSupplierParty(purchaseOrder.supplier, baseUrl, true)
                : formatUserDetails(purchaseOrder.billToUser);
        const responseData = {
            id: purchaseOrder.id,
            purchaseOrderId: purchaseOrder.purchaseOrderId,
            contactId: purchaseOrder.contactId ?? null,
            vendor: vendorFormatted,
            purchaseOrderDate: purchaseOrder.purchaseOrderDate,
            dueDate: purchaseOrder.dueDate,
            referenceNo: purchaseOrder.referenceNo,
            status: purchaseOrder.status,
            paymentMode: purchaseOrder.paymentMode,
            taxableAmount: purchaseOrder.taxableAmount,
            totalDiscount: purchaseOrder.totalDiscount,
            vat: purchaseOrder.vat,
            roundOff: purchaseOrder.roundOff,
            TotalAmount: purchaseOrder.TotalAmount,
            items: formattedItems,
            billFrom: formatUserDetails(purchaseOrder.billFromUser),
            billTo: billToFormatted,
            notes: purchaseOrder.notes,
            termsAndCondition: purchaseOrder.termsAndCondition,
            sign_type: purchaseOrder.sign_type,
            signature,
            bank: bankDetails,
            convert_type: purchaseOrder.convert_type,
            currencyCode: purchaseOrder.currencyCode ?? null,
            taxTreatment: purchaseOrder.taxTreatment ?? null,
            customFields: customFieldsObject,
            createdAt: formatDateShort(purchaseOrder.createdAt),
            updatedAt: formatDateShort(purchaseOrder.updatedAt),
        };
        res.status(200).json({
            message: 'Purchase order retrieved successfully',
            data: responseData,
        });
    }
    catch (err) {
        console.error(err);
        res.status(500).json({
            message: 'Error fetching purchase order',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function updatePurchaseOrder(req, res) {
    try {
        const { id } = req.params;
        const body = req.body;
        const userId = (0, tenantScope_1.requireUserId)(req);
        const existingOrder = await prisma_1.prisma.purchaseOrder.findUnique({ where: { id } });
        if (!existingOrder) {
            res.status(404).json({ message: 'Purchase order not found' });
            return;
        }
        const bodyUserId = body.userId ?? existingOrder.userId;
        const user = await prisma_1.prisma.user.findUnique({ where: { id: bodyUserId } });
        if (!user) {
            res.status(422).json({ message: 'Invalid user ID' });
            return;
        }
        const billFrom = body.billFrom;
        if (billFrom) {
            const billFromUser = await prisma_1.prisma.user.findUnique({ where: { id: billFrom } });
            if (!billFromUser) {
                res.status(422).json({ message: 'Invalid bill from user', errors: { billFrom: 'Invalid bill from user' } });
                return;
            }
        }
        const incomingPartyId = (typeof body.contactId === 'string' && body.contactId ? body.contactId : null) ??
            (body.supplierId ?? body.billTo) ??
            null;
        const contactDb = () => prisma_1.prisma;
        let resolvedContactId = null;
        let resolvedSupplierId = null;
        let partyProvided = false;
        if (incomingPartyId) {
            partyProvided = true;
            const ownedContact = (await contactDb().contact.findFirst({
                where: { id: incomingPartyId, userId, isDeleted: false },
                select: { id: true },
            }));
            if (ownedContact) {
                resolvedContactId = ownedContact.id;
            }
            else {
                const supplier = await prisma_1.prisma.supplier.findFirst({
                    where: { id: incomingPartyId, isDeleted: false },
                });
                if (!supplier) {
                    res.status(422).json({
                        message: 'Invalid supplier or contact',
                        errors: { billTo: 'Invalid supplier or contact' },
                    });
                    return;
                }
                resolvedSupplierId = supplier.id;
            }
        }
        const signTypeRaw = body.sign_type;
        if (signTypeRaw && !VALID_SIGN_TYPES.has(signTypeRaw)) {
            res.status(400).json({ message: 'Invalid signature type' });
            return;
        }
        const signType = signTypeRaw ?? existingOrder.sign_type;
        if (signType === 'eSignature') {
            if (!req.file && !existingOrder.signatureImage) {
                res.status(400).json({ message: 'Signature image is required for eSignature' });
                return;
            }
            if (!body.signatureName && !existingOrder.signatureName) {
                res.status(400).json({ message: 'Signature name is required for eSignature' });
                return;
            }
        }
        const statusRaw = body.status;
        if (statusRaw && !VALID_STATUSES.has(statusRaw)) {
            res.status(400).json({ message: `Invalid status: ${statusRaw}` });
            return;
        }
        const paymentModeRaw = body.paymentMode;
        if (paymentModeRaw && !VALID_PAYMENT_MODES.has(paymentModeRaw)) {
            res.status(400).json({ message: `Invalid payment mode: ${paymentModeRaw}` });
            return;
        }
        const convertTypeRaw = body.convert_type;
        if (convertTypeRaw && !VALID_CONVERT_TYPES.has(convertTypeRaw)) {
            res.status(400).json({ message: `Invalid convert type: ${convertTypeRaw}` });
            return;
        }
        let taxableAmount = Number(existingOrder.taxableAmount);
        let totalDiscount = Number(existingOrder.totalDiscount);
        let vat = Number(existingOrder.vat);
        let totalAmount = Number(existingOrder.TotalAmount);
        let items;
        if (Array.isArray(body.items)) {
            items = normaliseItems(body.items);
            const itemsWithRates = await (0, documentTotals_1.resolveItemTaxRates)(prisma_1.prisma, items);
            const serverTotals = (0, documentTotals_1.computeDocumentTotals)(itemsWithRates);
            (0, documentTotals_1.warnOnTotalsDivergence)('purchaseOrder', id, asNumber(body.grandTotal, asNumber(body.TotalAmount, NaN)), serverTotals.grandTotal);
            taxableAmount = serverTotals.subTotal;
            totalDiscount = serverTotals.totalDiscount;
            vat = serverTotals.totalTax;
            totalAmount = serverTotals.grandTotal;
        }
        const cdbPO = () => prisma_1.prisma;
        const poContactId = existingOrder.contactId;
        let poContactDefaultTreatment = null;
        if (poContactId) {
            const contactRow = (await cdbPO().contact.findFirst({
                where: { id: poContactId, userId, isDeleted: false },
                select: { defaultTaxTreatment: true },
            }));
            if (contactRow)
                poContactDefaultTreatment = contactRow.defaultTaxTreatment;
        }
        const docTreatment = (0, taxTreatment_1.parseTaxTreatment)(body.taxTreatment) ??
            existingOrder.taxTreatment ??
            poContactDefaultTreatment ??
            'STANDARD';
        const finalVatPO = vat;
        const finalTotalPO = totalAmount;
        const finalTaxablePO = taxableAmount;
        const finalDiscountPO = totalDiscount;
        const effectiveItemsPO = items ?? existingOrder.items ?? [];
        const enforcedPO = (0, applyTreatment_1.applyDocumentTreatment)(docTreatment, finalVatPO, effectiveItemsPO);
        const enforcedVatPO = enforcedPO.tax;
        const enforcedItemsPO = enforcedPO.items;
        const enforcedTotalPO = docTreatment === 'STANDARD' ? finalTotalPO : finalTaxablePO + enforcedVatPO - finalDiscountPO;
        const updateData = {
            purchaseOrderDate: body.orderDate
                ? safeDate(body.orderDate) ?? existingOrder.purchaseOrderDate
                : existingOrder.purchaseOrderDate,
            dueDate: body.dueDate ? safeDate(body.dueDate) ?? existingOrder.dueDate : existingOrder.dueDate,
            referenceNo: body.referenceNo ?? existingOrder.referenceNo,
            status: statusRaw ?? existingOrder.status,
            paymentMode: paymentModeRaw ?? existingOrder.paymentMode,
            taxableAmount: toDecimal(finalTaxablePO),
            totalDiscount: toDecimal(finalDiscountPO),
            vat: toDecimal(enforcedVatPO),
            TotalAmount: toDecimal(enforcedTotalPO),
            notes: body.notes ?? existingOrder.notes,
            termsAndCondition: body.termsAndCondition ?? existingOrder.termsAndCondition,
            sign_type: signType,
            convert_type: convertTypeRaw ?? existingOrder.convert_type,
            taxTreatment: docTreatment,
        };
        if (items) {
            updateData.items = enforcedItemsPO;
        }
        if (billFrom) {
            updateData.billFromUser = { connect: { id: billFrom } };
        }
        if (partyProvided) {
            if (resolvedContactId) {
                updateData.contact = { connect: { id: resolvedContactId } };
                if (existingOrder.supplierId)
                    updateData.supplier = { disconnect: true };
            }
            else if (resolvedSupplierId) {
                updateData.supplier = { connect: { id: resolvedSupplierId } };
                if (existingOrder.contactId)
                    updateData.contact = { disconnect: true };
            }
            if (existingOrder.billTo)
                updateData.billToUser = { disconnect: true };
        }
        if (body.userId) {
            updateData.user = { connect: { id: bodyUserId } };
        }
        if (body.bank !== undefined) {
            if (body.bank)
                updateData.bank = { connect: { id: body.bank } };
            else
                updateData.bank = { disconnect: true };
        }
        if (signType === 'eSignature') {
            updateData.signatureImage = req.file?.path ?? existingOrder.signatureImage;
            updateData.signatureName = body.signatureName ?? existingOrder.signatureName;
            if (body.signatureId !== undefined) {
                if (body.signatureId)
                    updateData.signature = { connect: { id: body.signatureId } };
                else
                    updateData.signature = { disconnect: true };
            }
        }
        else if (signType === 'digitalSignature') {
            updateData.signatureImage = null;
            updateData.signatureName = null;
            if (body.signatureId !== undefined) {
                if (body.signatureId)
                    updateData.signature = { connect: { id: body.signatureId } };
                else
                    updateData.signature = { disconnect: true };
            }
        }
        else {
            updateData.signatureImage = null;
            updateData.signatureName = null;
            updateData.signature = { disconnect: true };
        }
        if (body.roundOff !== undefined) {
            updateData.roundOff = Boolean(body.roundOff);
        }
        if (body.currencyCode !== undefined) {
            updateData.currencyCode = typeof body.currencyCode === 'string' && body.currencyCode ? body.currencyCode : null;
        }
        const files = req.files ?? [];
        const updatedOrder = await prisma_1.prisma.$transaction(async (tx) => {
            const updated = await tx.purchaseOrder.update({ where: { id }, data: updateData });
            let customFields = body.customFields;
            if (typeof customFields === 'string') {
                try {
                    customFields = JSON.parse(customFields);
                }
                catch {
                    customFields = [];
                }
            }
            if (Array.isArray(customFields) && customFields.length > 0) {
                await tx.customFieldValue.deleteMany({
                    where: { module: 'purchaseOrder', recordId: id },
                });
                await insertCustomFieldValues(tx, id, bodyUserId, customFields, files);
            }
            return updated;
        });
        const updatedItemsArr = Array.isArray(updatedOrder.items)
            ? updatedOrder.items
            : [];
        res.status(200).json({
            message: 'Purchase order updated successfully',
            data: {
                purchaseOrder: {
                    id: updatedOrder.id,
                    purchaseOrderId: updatedOrder.purchaseOrderId,
                    purchaseOrderDate: updatedOrder.purchaseOrderDate,
                    dueDate: updatedOrder.dueDate,
                    status: updatedOrder.status,
                    TotalAmount: updatedOrder.TotalAmount,
                    billFrom: updatedOrder.billFrom,
                    billTo: updatedOrder.billTo,
                    sign_type: updatedOrder.sign_type,
                    signatureName: updatedOrder.signatureName,
                    currencyCode: updatedOrder.currencyCode ?? null,
                    items: updatedItemsArr.map((item) => ({
                        id: item.id,
                        name: item.name,
                        unit: item.unit,
                        qty: item.qty,
                        rate: item.rate,
                        discount: item.discount,
                        tax: item.tax,
                        tax_group_id: item.tax_group_id,
                        discount_type: item.discount_type,
                        discount_value: item.discount_value,
                        amount: item.amount,
                    })),
                },
            },
        });
        void userId;
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error(err);
        res.status(500).json({
            message: 'Error updating purchase order',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function deletePurchaseOrder(req, res) {
    try {
        const { id } = req.params;
        const userId = (0, tenantScope_1.requireUserId)(req);
        const purchaseOrder = await prisma_1.prisma.purchaseOrder.findFirst({
            where: { id, userId, isDeleted: false },
        });
        if (!purchaseOrder) {
            res.status(404).json({
                success: false,
                message: 'Purchase order not found or already deleted',
                error: 'PO_NOT_FOUND',
            });
            return;
        }
        if (purchaseOrder.status === 'completed') {
            res.status(403).json({
                success: false,
                message: 'Cannot delete a completed or paid purchase order',
                error: 'INVALID_PO_STATUS',
            });
            return;
        }
        const deletedPO = await prisma_1.prisma.purchaseOrder.update({
            where: { id },
            data: { isDeleted: true },
        });
        res.status(200).json({
            success: true,
            message: 'Purchase order deleted successfully',
            data: {
                id: deletedPO.id,
                purchaseOrderId: deletedPO.purchaseOrderId,
                deletedAt: new Date(),
            },
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('Delete purchase order error:', err);
        res.status(500).json({
            success: false,
            message: 'Error deleting purchase order',
            error: process.env.NODE_ENV === 'development'
                ? err instanceof Error ? err.message : String(err)
                : 'INTERNAL_SERVER_ERROR',
            errorCode: 'SERVER_ERROR',
        });
    }
}
async function getAllTaxGroupsDetails(req, res) {
    try {
        const { search } = req.query;
        const where = {};
        if (search) {
            where.OR = [{ tax_name: { contains: search } }];
        }
        const taxGroups = await prisma_1.prisma.taxGroup.findMany({
            where,
            include: {
                tax_rates: {
                    select: {
                        id: true,
                        name: true,
                        rate: true,
                        isActive: true,
                        createdAt: true,
                        updatedAt: true,
                    },
                },
            },
            orderBy: { createdAt: 'desc' },
        });
        const result = taxGroups.map((taxGroup) => {
            const totalTaxRate = taxGroup.tax_rates.reduce((sum, rate) => sum + Number(rate.rate ?? 0), 0);
            return {
                id: taxGroup.id,
                tax_name: taxGroup.tax_name,
                status: taxGroup.status,
                created_on: taxGroup.created_on,
                createdAt: taxGroup.createdAt,
                updatedAt: taxGroup.updatedAt,
                total_tax_rate: totalTaxRate,
                tax_rates: taxGroup.tax_rates.map((rate) => ({
                    id: rate.id,
                    tax_name: rate.name,
                    tax_rate: rate.rate,
                    status: rate.isActive,
                    createdAt: rate.createdAt,
                    updatedAt: rate.updatedAt,
                })),
            };
        });
        res.status(200).json({
            success: true,
            data: result,
            count: result.length,
        });
    }
    catch (err) {
        res.status(500).json({
            success: false,
            message: 'Failed to fetch tax groups',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
module.exports = {
    createPurchaseOrder,
    listUsersByType,
    getUserById,
    getRecentProductsWithSearch,
    listBankDetails,
    listPurchaseOrdersMinimal,
    getUserSignatures,
    listPurchaseOrders,
    getPurchaseOrderById,
    updatePurchaseOrder,
    deletePurchaseOrder,
    getAllTaxGroupsDetails,
};
module.exports.createPurchaseOrder = createPurchaseOrder;
module.exports.listUsersByType = listUsersByType;
module.exports.getUserById = getUserById;
module.exports.getRecentProductsWithSearch = getRecentProductsWithSearch;
module.exports.listBankDetails = listBankDetails;
module.exports.listPurchaseOrdersMinimal = listPurchaseOrdersMinimal;
module.exports.getUserSignatures = getUserSignatures;
module.exports.listPurchaseOrders = listPurchaseOrders;
module.exports.getPurchaseOrderById = getPurchaseOrderById;
module.exports.updatePurchaseOrder = updatePurchaseOrder;
module.exports.deletePurchaseOrder = deletePurchaseOrder;
module.exports.getAllTaxGroupsDetails = getAllTaxGroupsDetails;
//# sourceMappingURL=purchaseOrderController.js.map