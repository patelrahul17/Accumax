"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.createCustomer = createCustomer;
exports.createMinimalCustomer = createMinimalCustomer;
exports.getCustomers = getCustomers;
exports.getCustomerById = getCustomerById;
exports.updateCustomer = updateCustomer;
exports.deleteCustomer = deleteCustomer;
exports.getStatement = getStatement;
exports.customerImportPreview = customerImportPreview;
exports.customerImportConfirm = customerImportConfirm;
const fs_1 = __importDefault(require("fs"));
const express_validator_1 = require("express-validator");
const sync_1 = require("csv-parse/sync");
const prisma_1 = require("../lib/prisma");
const tenantScope_1 = require("../lib/tenantScope");
async function resolveDefaultCurrencyCode() {
    const defaultCurrency = await prisma_1.prisma.currency.findFirst({
        where: { isDefault: true, isDeleted: false },
        select: { code: true },
    });
    return defaultCurrency?.code ?? null;
}
const ZERO_TOTALS = {
    totalInvoiceCount: 0,
    invoiceTotal: 0,
    paymentTotal: 0,
};
function formatCustomer(c, totals) {
    const baseUrl = process.env.BASE_URL ?? '';
    const imageUrl = c.image ? `${baseUrl}/${c.image.replace(/\\/g, '/')}` : null;
    return {
        id: c.id,
        name: c.name,
        email: c.email,
        phone: c.phone,
        website: c.website,
        notes: c.notes,
        status: c.status,
        imageUrl,
        totalInvoiceCount: totals.totalInvoiceCount,
        invoiceTotal: totals.invoiceTotal,
        paymentTotal: totals.paymentTotal,
        balanceAmount: totals.invoiceTotal - totals.paymentTotal,
        billingAddress: c.billingAddress,
        shippingAddress: c.shippingAddress,
        bankDetails: c.bankDetails,
        currencyCode: c.currencyCode ?? null,
        createdAt: c.createdAt,
        updatedAt: c.updatedAt,
    };
}
function tryUnlink(filePath) {
    if (!filePath)
        return;
    try {
        fs_1.default.unlinkSync(filePath);
    }
    catch (err) {
        console.warn('Could not unlink upload', filePath, err);
    }
}
function parseMaybeJson(v) {
    if (typeof v !== 'string')
        return v;
    try {
        return JSON.parse(v);
    }
    catch {
        return v;
    }
}
function handleUnauthorized(res, err) {
    if (err instanceof tenantScope_1.UnauthorizedError) {
        res.status(err.status).json({ success: false, message: err.message });
        return true;
    }
    return false;
}
async function createCustomer(req, res) {
    const errors = (0, express_validator_1.validationResult)(req);
    if (!errors.isEmpty()) {
        if (req.file?.path)
            tryUnlink(req.file.path);
        res.status(400).json({
            success: false,
            errors: errors.array().map((e) => e.msg),
        });
        return;
    }
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { name, email, phone, website, notes, status, billingAddress, shippingAddress, bankDetails, profile_image_removed, currencyCode: rawCurrencyCode, } = req.body;
        const user = await prisma_1.prisma.user.findUnique({ where: { id: userId } });
        if (!user) {
            tryUnlink(req.file?.path);
            res.status(404).json({ success: false, message: 'User not found' });
            return;
        }
        const existing = await prisma_1.prisma.customer.findFirst({
            where: { userId, email: email },
        });
        if (existing) {
            tryUnlink(req.file?.path);
            res.status(409).json({
                success: false,
                message: 'Customer with this email already exists',
            });
            return;
        }
        const customerCurrencyCode = (typeof rawCurrencyCode === 'string' && rawCurrencyCode ? rawCurrencyCode : null) ??
            (await resolveDefaultCurrencyCode());
        const imagePath = profile_image_removed === 'true' ? '' : (req.file?.path ?? '');
        const customer = await prisma_1.prisma.customer.create({
            data: {
                name: name,
                email: email,
                phone: phone ?? '',
                website: website ?? '',
                notes: notes ?? '',
                image: imagePath,
                status: (status ?? 'Active'),
                billingAddress: parseMaybeJson(billingAddress ?? {}),
                shippingAddress: parseMaybeJson(shippingAddress ?? {}),
                bankDetails: parseMaybeJson(bankDetails ?? {}),
                userId,
                ...(customerCurrencyCode ? { currencyCode: customerCurrencyCode } : {}),
            },
        });
        res.status(201).json({
            success: true,
            message: 'Customer created successfully',
            data: formatCustomer(customer, ZERO_TOTALS),
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        tryUnlink(req.file?.path);
        console.error('Customer creation error:', err);
        res.status(500).json({
            success: false,
            message: 'Error creating customer',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function createMinimalCustomer(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { name, email, phone, currencyCode: rawCurrencyCode, billingAddress, } = req.body;
        if (!name || !email) {
            res.status(400).json({
                success: false,
                message: 'Name and Email are required',
            });
            return;
        }
        const user = await prisma_1.prisma.user.findUnique({ where: { id: userId } });
        if (!user) {
            res.status(404).json({ success: false, message: 'User not found' });
            return;
        }
        const existing = await prisma_1.prisma.customer.findFirst({
            where: { userId, email },
        });
        if (existing) {
            res.status(409).json({
                success: false,
                message: 'Customer with this email already exists',
                errors: { email: 'Customer with this email already exists' },
            });
            return;
        }
        const customerCurrencyCode = (typeof rawCurrencyCode === 'string' && rawCurrencyCode ? rawCurrencyCode : null) ??
            (await resolveDefaultCurrencyCode());
        const rawAddr = (parseMaybeJson(billingAddress ?? {}) ?? {});
        const normalizedBillingAddress = {
            name: typeof rawAddr.name === 'string' && rawAddr.name ? rawAddr.name : name,
            addressLine1: typeof rawAddr.addressLine1 === 'string' ? rawAddr.addressLine1 : '',
            addressLine2: typeof rawAddr.addressLine2 === 'string' ? rawAddr.addressLine2 : '',
            city: typeof rawAddr.city === 'string' ? rawAddr.city : '',
            state: typeof rawAddr.state === 'string' ? rawAddr.state : '',
            country: typeof rawAddr.country === 'string' ? rawAddr.country : '',
            pincode: typeof rawAddr.pincode === 'string' ? rawAddr.pincode : '',
        };
        const hasBillingAddress = [
            normalizedBillingAddress.addressLine1,
            normalizedBillingAddress.addressLine2,
            normalizedBillingAddress.city,
            normalizedBillingAddress.state,
            normalizedBillingAddress.country,
            normalizedBillingAddress.pincode,
        ].some((v) => v.trim() !== '');
        const customer = await prisma_1.prisma.customer.create({
            data: {
                name,
                email,
                phone: phone ?? '',
                userId,
                ...(customerCurrencyCode ? { currencyCode: customerCurrencyCode } : {}),
                ...(hasBillingAddress ? { billingAddress: normalizedBillingAddress } : {}),
            },
        });
        res.status(201).json({
            success: true,
            message: 'Customer created successfully',
            data: {
                id: customer.id,
                name: customer.name,
                email: customer.email,
                phone: customer.phone,
                currencyCode: customer.currencyCode ?? null,
                billingAddress: customer.billingAddress ?? null,
            },
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('Minimal Customer creation error:', err);
        res.status(500).json({
            success: false,
            message: 'Error creating customer',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function getCustomers(req, res) {
    try {
        const scope = (0, tenantScope_1.tenantScope)(req);
        const page = Number(req.query.page ?? 1);
        const limit = Number(req.query.limit ?? 10);
        const search = (req.query.search ?? '').trim();
        const status = req.query.status;
        const where = { ...scope };
        if (status)
            where.status = status;
        if (search) {
            where.OR = [
                { name: { contains: search } },
                { email: { contains: search } },
                { phone: { contains: search } },
            ];
        }
        const [total, rows] = await Promise.all([
            prisma_1.prisma.customer.count({ where }),
            prisma_1.prisma.customer.findMany({
                where,
                orderBy: { name: 'asc' },
                skip: (page - 1) * limit,
                take: limit,
                include: {
                    invoicesAsBillTo: {
                        where: { isDeleted: false },
                        select: {
                            id: true,
                            TotalAmount: true,
                            payments: { where: { isVoided: false }, select: { amount: true } },
                        },
                    },
                },
            }),
        ]);
        const formatted = rows.map((row) => {
            const invoices = row.invoicesAsBillTo;
            const invoiceTotal = invoices.reduce((acc, inv) => acc + Number(inv.TotalAmount ?? 0), 0);
            const paymentTotal = invoices.reduce((acc, inv) => acc + inv.payments.reduce((p, payment) => p + Number(payment.amount ?? 0), 0), 0);
            const { invoicesAsBillTo: _omit, ...customerOnly } = row;
            void _omit;
            return formatCustomer(customerOnly, {
                totalInvoiceCount: invoices.length,
                invoiceTotal,
                paymentTotal,
            });
        });
        res.status(200).json({
            success: true,
            message: 'Customers fetched successfully',
            data: {
                customers: formatted,
                pagination: {
                    total,
                    page,
                    limit,
                    totalPages: Math.ceil(total / limit),
                },
            },
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('Error fetching customers:', err);
        res.status(500).json({
            success: false,
            message: 'Error fetching customers',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function getCustomerById(req, res) {
    try {
        const scope = (0, tenantScope_1.tenantScope)(req);
        const { id } = req.params;
        const customer = await prisma_1.prisma.customer.findFirst({
            where: { ...scope, id },
        });
        if (!customer) {
            res.status(404).json({ success: false, message: 'Customer not found' });
            return;
        }
        res.status(200).json({
            success: true,
            message: 'Customer retrieved successfully',
            data: formatCustomer(customer, ZERO_TOTALS),
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('Error fetching customer:', err);
        res.status(500).json({
            success: false,
            message: 'Error fetching customer',
            error: process.env.NODE_ENV === 'development'
                ? err instanceof Error
                    ? err.message
                    : String(err)
                : 'Internal server error',
        });
    }
}
async function updateCustomer(req, res) {
    try {
        const scope = (0, tenantScope_1.tenantScope)(req);
        const { id } = req.params;
        const { name, email, phone, website, notes, status, billingAddress, shippingAddress, bankDetails, profile_image_removed, currencyCode: rawCurrencyCode, } = req.body;
        const existing = await prisma_1.prisma.customer.findFirst({
            where: { ...scope, id },
        });
        if (!existing) {
            tryUnlink(req.file?.path);
            res.status(404).json({ success: false, message: 'Customer not found' });
            return;
        }
        if (email && email !== existing.email) {
            const clash = await prisma_1.prisma.customer.findFirst({
                where: { userId: scope.userId, email: email },
            });
            if (clash) {
                tryUnlink(req.file?.path);
                res.status(409).json({
                    success: false,
                    message: 'Another customer with this email already exists',
                });
                return;
            }
        }
        let oldImagePath = '';
        let newImage = existing.image;
        if (profile_image_removed === 'true') {
            oldImagePath = existing.image ?? '';
            newImage = '';
        }
        else if (req.file) {
            oldImagePath = existing.image ?? '';
            newImage = req.file.path;
        }
        const data = {
            name: name !== undefined ? name : existing.name,
            email: email !== undefined ? email : existing.email,
            phone: phone !== undefined ? (phone ?? '') : existing.phone,
            website: website !== undefined ? (website ?? '') : existing.website,
            notes: notes !== undefined ? (notes ?? '') : existing.notes,
            status: status !== undefined
                ? (status || 'Active')
                : existing.status,
            image: newImage,
        };
        if (billingAddress !== undefined) {
            data.billingAddress = parseMaybeJson(billingAddress ?? {});
        }
        if (shippingAddress !== undefined) {
            data.shippingAddress = parseMaybeJson(shippingAddress ?? {});
        }
        if (bankDetails !== undefined) {
            data.bankDetails = parseMaybeJson(bankDetails ?? {});
        }
        if (rawCurrencyCode !== undefined) {
            data['currencyCode'] =
                typeof rawCurrencyCode === 'string' && rawCurrencyCode ? rawCurrencyCode : null;
        }
        const updated = await prisma_1.prisma.customer.update({
            where: { id: existing.id },
            data,
        });
        if (oldImagePath && (req.file || profile_image_removed === 'true')) {
            tryUnlink(oldImagePath);
        }
        res.status(200).json({
            success: true,
            message: 'Customer updated successfully',
            data: formatCustomer(updated, ZERO_TOTALS),
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        tryUnlink(req.file?.path);
        console.error('Error updating customer:', err);
        res.status(500).json({
            success: false,
            message: 'Error updating customer',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function deleteCustomer(req, res) {
    try {
        const scope = (0, tenantScope_1.tenantScope)(req);
        const { id } = req.params;
        const existing = await prisma_1.prisma.customer.findFirst({
            where: { ...scope, id },
        });
        if (!existing) {
            res.status(404).json({ success: false, message: 'Customer not found' });
            return;
        }
        const updated = await prisma_1.prisma.customer.update({
            where: { id: existing.id },
            data: { isDeleted: true },
        });
        res.status(200).json({
            success: true,
            message: 'Customer deleted successfully',
            data: { id: updated.id },
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('Error deleting customer:', err);
        res.status(500).json({
            success: false,
            message: 'Error deleting customer',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function getStatement(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const from = req.query.from;
        const to = req.query.to;
        const toDate = to ? new Date(to) : new Date();
        const fromDate = from ? new Date(from) : new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
        toDate.setHours(23, 59, 59, 999);
        fromDate.setHours(0, 0, 0, 0);
        const customer = await prisma_1.prisma.customer.findFirst({
            where: { id, userId, isDeleted: false },
            select: { id: true, name: true, email: true, phone: true, billingAddress: true, shippingAddress: true, currencyCode: true },
        });
        if (!customer) {
            res.status(404).json({ success: false, message: 'Customer not found' });
            return;
        }
        const companyDefault = await resolveDefaultCurrencyCode();
        const custCurrency = customer.currencyCode ?? companyDefault ?? null;
        const effCur = (c) => c ?? custCurrency ?? companyDefault ?? 'UNKNOWN';
        const allInvoices = await prisma_1.prisma.invoice.findMany({
            where: { billTo: id, userId, isDeleted: false, invoiceType: 'INVOICE', invoiceDate: { lte: toDate } },
            select: { id: true, invoiceNumber: true, invoiceDate: true, TotalAmount: true, status: true, currencyCode: true },
            orderBy: { invoiceDate: 'asc' },
        });
        const allPayments = await prisma_1.prisma.invoicePayment.findMany({
            where: { invoice: { billTo: id, userId, isDeleted: false }, received_on: { lte: toDate }, isVoided: false },
            select: {
                id: true,
                invoiceId: true,
                amount: true,
                received_on: true,
                notes: true,
                invoice: { select: { invoiceNumber: true, currencyCode: true } },
            },
            orderBy: { received_on: 'asc' },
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
                b.lines.push({
                    date: inv.invoiceDate,
                    kind: 'INVOICE',
                    reference: inv.invoiceNumber ?? inv.id.slice(0, 8),
                    description: `Invoice (${inv.status})`,
                    debit: amt,
                    credit: 0,
                });
            }
        }
        for (const p of allPayments) {
            const b = getBucket(effCur(p.invoice?.currencyCode));
            const amt = Number(p.amount ?? 0);
            if (p.received_on < fromDate) {
                b.openingBalance -= amt;
            }
            else {
                b.lines.push({
                    date: p.received_on,
                    kind: 'PAYMENT',
                    reference: p.invoice?.invoiceNumber ?? p.invoiceId.slice(0, 8),
                    description: p.notes || 'Payment received',
                    debit: 0,
                    credit: amt,
                });
            }
        }
        const byCurrency = Array.from(buckets.values()).map((b) => {
            b.lines.sort((a, c) => a.date.getTime() - c.date.getTime());
            const totalDebit = b.lines.reduce((s, l) => s + l.debit, 0);
            const totalCredit = b.lines.reduce((s, l) => s + l.credit, 0);
            return {
                currencyCode: b.currencyCode,
                openingBalance: b.openingBalance,
                lines: b.lines,
                totals: { debit: totalDebit, credit: totalCredit },
                closingBalance: b.openingBalance + totalDebit - totalCredit,
            };
        });
        byCurrency.sort((a, c) => {
            if (a.currencyCode === custCurrency)
                return -1;
            if (c.currencyCode === custCurrency)
                return 1;
            return a.currencyCode.localeCompare(c.currencyCode);
        });
        if (byCurrency.length === 0 && custCurrency) {
            byCurrency.push({ currencyCode: custCurrency, openingBalance: 0, lines: [], totals: { debit: 0, credit: 0 }, closingBalance: 0 });
        }
        res.json({
            success: true,
            data: {
                customer,
                period: { from: fromDate, to: toDate },
                byCurrency,
            },
        });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('getStatement error:', err);
        res.status(500).json({ success: false, message: 'Failed to generate statement' });
    }
}
async function customerImportPreview(req, res) {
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
            const name = row.name || row.Name || row.customer_name || '';
            const email = row.email || row.Email || '';
            const phone = row.phone || row.Phone || row.mobile || '';
            const errors = [];
            if (!name.trim())
                errors.push('name required');
            if (!email.trim())
                errors.push('email required');
            else if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))
                errors.push('invalid email');
            if (!phone.trim())
                errors.push('phone required');
            return {
                rowIndex: idx,
                name,
                email,
                phone,
                website: row.website || row.Website || '',
                notes: row.notes || row.Notes || '',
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
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('customerImportPreview error:', err);
        res.status(500).json({ success: false, message: 'Failed to parse CSV' });
    }
}
async function customerImportConfirm(req, res) {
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
            try {
                const existing = await prisma_1.prisma.customer.findFirst({
                    where: { userId, email: row.email, isDeleted: false },
                });
                if (existing) {
                    results.push({ rowIndex: i, status: 'SKIPPED', error: 'email already exists' });
                    continue;
                }
                const created = await prisma_1.prisma.customer.create({
                    data: {
                        userId,
                        name: row.name,
                        email: row.email,
                        phone: row.phone,
                        website: row.website ?? '',
                        notes: row.notes ?? '',
                        status: 'Active',
                    },
                });
                results.push({ rowIndex: i, status: 'CREATED', id: created.id });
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
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('customerImportConfirm error:', err);
        res.status(500).json({ success: false, message: 'Failed to import customers' });
    }
}
module.exports = {
    createCustomer,
    createMinimalCustomer,
    getCustomers,
    getCustomerById,
    updateCustomer,
    deleteCustomer,
    getStatement,
    customerImportPreview,
    customerImportConfirm,
};
module.exports.createCustomer = createCustomer;
module.exports.createMinimalCustomer = createMinimalCustomer;
module.exports.getCustomers = getCustomers;
module.exports.getCustomerById = getCustomerById;
module.exports.updateCustomer = updateCustomer;
module.exports.deleteCustomer = deleteCustomer;
module.exports.getStatement = getStatement;
module.exports.customerImportPreview = customerImportPreview;
module.exports.customerImportConfirm = customerImportConfirm;
//# sourceMappingURL=customerController.js.map