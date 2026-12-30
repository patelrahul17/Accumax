"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.listQuotations = listQuotations;
exports.saveQuotation = saveQuotation;
exports.deleteQuotation = deleteQuotation;
const crypto_1 = require("crypto");
const client_1 = require("@prisma/client");
const prisma_1 = require("../lib/prisma");
const statuses = new Set(['Draft', 'Sent', 'Accepted', 'Declined']);
const billingCycles = new Set(['Monthly', 'Yearly']);
const taxTreatments = new Set(['Standard', 'Zero-rated', 'Exempt', 'Reverse Charge', 'Out of scope']);
const itemKinds = new Set(['plan', 'module', 'submodule', 'feature']);
function text(value) {
    return typeof value === 'string' && value.trim() ? value.trim() : null;
}
function optionalText(value) {
    if (value === undefined || value === null || value === '')
        return null;
    return typeof value === 'string' ? value.trim() : undefined;
}
function dateValue(value) {
    if (typeof value !== 'string' || !value.trim())
        return null;
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
}
function lineItems(value) {
    if (!Array.isArray(value) || value.length === 0)
        return null;
    const items = [];
    for (const candidate of value) {
        if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate))
            return null;
        const item = candidate;
        const id = text(item.id);
        const kind = text(item.kind);
        const name = text(item.name);
        const description = typeof item.description === 'string' ? item.description : '';
        const unit = text(item.unit);
        const quantity = Number(item.quantity);
        const rate = Number(item.rate);
        const discount = Number(item.discount);
        const tax = Number(item.tax);
        const catalogItemId = optionalText(item.catalogItemId);
        if (!id || !kind || !itemKinds.has(kind) || !name || !unit || catalogItemId === undefined
            || ![quantity, rate, discount, tax].every(Number.isFinite)
            || quantity <= 0 || rate < 0 || discount < 0 || discount > 100 || tax < 0)
            return null;
        items.push({
            id,
            ...(catalogItemId ? { catalogItemId } : {}),
            kind,
            name,
            description,
            unit,
            quantity,
            rate,
            discount,
            tax,
        });
    }
    return items;
}
function parseQuotation(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value))
        return null;
    const body = value;
    const productId = optionalText(body.productId);
    const productName = optionalText(body.productName);
    const customerId = text(body.customerId);
    const customerName = text(body.customerName);
    const customerEmail = typeof body.customerEmail === 'string' ? body.customerEmail.trim() : null;
    const customerMobile = typeof body.customerMobile === 'string' ? body.customerMobile.trim() : null;
    const planIdValue = optionalText(body.planId);
    const planNameValue = optionalText(body.planName);
    const billingCycle = text(body.billingCycle);
    const quotationDate = dateValue(body.quotationDate);
    const expiryDate = dateValue(body.expiryDate);
    const salesPerson = typeof body.salesPerson === 'string' ? body.salesPerson.trim() : '';
    const currencyCode = typeof body.currencyCode === 'string' && body.currencyCode.trim() ? body.currencyCode.trim() : 'INR';
    const taxTreatment = text(body.taxTreatment);
    const status = text(body.status);
    const items = lineItems(body.items);
    const notes = typeof body.notes === 'string' ? body.notes : '';
    if (productId === undefined || productName === undefined || !customerId || !customerName || customerEmail === null
        || customerMobile === null || planIdValue === undefined || planNameValue === undefined || !billingCycle || !billingCycles.has(billingCycle)
        || !quotationDate || !expiryDate || expiryDate < quotationDate || !taxTreatment || !taxTreatments.has(taxTreatment)
        || !status || !statuses.has(status) || !items || notes.length > 6000)
        return null;
    return {
        productId,
        productName,
        customerId,
        customerName,
        customerEmail,
        customerMobile,
        planId: planIdValue ?? '',
        planName: planNameValue ?? '',
        billingCycle,
        quotationDate,
        expiryDate,
        salesPerson,
        currencyCode,
        taxTreatment,
        status,
        items,
        notes,
    };
}
function fail(res, status, message) {
    res.status(status).json({ success: false, message });
}
function handleError(res, error) {
    if (error instanceof client_1.Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2002') {
            fail(res, 409, 'A quotation with this number already exists.');
            return;
        }
        if (error.code === 'P2025') {
            fail(res, 404, 'Quotation not found.');
            return;
        }
    }
    console.error('Super Admin quotation request failed:', error);
    fail(res, 500, 'Unable to complete the quotation request.');
}
function quotationDto(row) {
    let items = row.items;
    if (typeof items === 'string') {
        try {
            items = JSON.parse(items);
        }
        catch {
            items = [];
        }
    }
    return {
        ...row,
        quotationDate: row.quotationDate.toISOString(),
        expiryDate: row.expiryDate.toISOString(),
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
        items: Array.isArray(items) ? items : [],
    };
}
const quotationSelect = 'SELECT id, quotationNumber, productId, productName, customerId, customerName, customerEmail, customerMobile, planId, planName, billingCycle, quotationDate, expiryDate, salesPerson, currencyCode, taxTreatment, status, items, notes, createdAt, updatedAt FROM SuperAdminQuotation';
async function updateQuotationRow(id, data) {
    const updatedAt = new Date();
    const changed = await prisma_1.prisma.$executeRawUnsafe('UPDATE SuperAdminQuotation SET productId = ?, productName = ?, customerId = ?, customerName = ?, customerEmail = ?, customerMobile = ?, planId = ?, planName = ?, billingCycle = ?, quotationDate = ?, expiryDate = ?, salesPerson = ?, currencyCode = ?, taxTreatment = ?, status = ?, items = ?, notes = ?, updatedAt = ? WHERE id = ?', data.productId, data.productName, data.customerId, data.customerName, data.customerEmail, data.customerMobile, data.planId, data.planName, data.billingCycle, data.quotationDate, data.expiryDate, data.salesPerson, data.currencyCode, data.taxTreatment, data.status, JSON.stringify(data.items), data.notes, updatedAt, id);
    if (changed === 0)
        return null;
    const rows = await prisma_1.prisma.$queryRawUnsafe(`${quotationSelect} WHERE id = ?`, id);
    return rows[0] ?? null;
}
async function listQuotations(_req, res) {
    try {
        const quotations = await prisma_1.prisma.$queryRawUnsafe(`${quotationSelect} ORDER BY createdAt DESC`);
        res.json({ success: true, data: quotations.map(quotationDto) });
    }
    catch (error) {
        handleError(res, error);
    }
}
async function saveQuotation(req, res) {
    const data = parseQuotation(req.body);
    if (!data) {
        fail(res, 400, 'Provide valid customer, plan, dates, status, and at least one valid line item.');
        return;
    }
    const id = req.params.id === undefined ? undefined : Number(req.params.id);
    if (id !== undefined && (!Number.isSafeInteger(id) || id <= 0)) {
        fail(res, 400, 'Quotation id must be a positive integer.');
        return;
    }
    try {
        if (id !== undefined) {
            const quotation = await updateQuotationRow(id, data);
            if (!quotation) {
                fail(res, 404, 'Quotation not found.');
                return;
            }
            res.json({ success: true, data: quotationDto(quotation) });
            return;
        }
        const quotation = await prisma_1.prisma.$transaction(async (tx) => {
            const pendingNumber = `SA-QT-PENDING-${(0, crypto_1.randomUUID)()}`;
            const now = new Date();
            await tx.$executeRawUnsafe('INSERT INTO SuperAdminQuotation (quotationNumber, productId, productName, customerId, customerName, customerEmail, customerMobile, planId, planName, billingCycle, quotationDate, expiryDate, salesPerson, currencyCode, taxTreatment, status, items, notes, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', pendingNumber, data.productId, data.productName, data.customerId, data.customerName, data.customerEmail, data.customerMobile, data.planId, data.planName, data.billingCycle, data.quotationDate, data.expiryDate, data.salesPerson, data.currencyCode, data.taxTreatment, data.status, JSON.stringify(data.items), data.notes, now, now);
            const [inserted] = await tx.$queryRawUnsafe('SELECT id FROM SuperAdminQuotation WHERE quotationNumber = ?', pendingNumber);
            if (!inserted)
                throw new Error('Quotation insert did not return an id.');
            const finalNumber = `SA-QT-${String(inserted.id).padStart(6, '0')}`;
            await tx.$executeRawUnsafe('UPDATE SuperAdminQuotation SET quotationNumber = ?, updatedAt = ? WHERE id = ?', finalNumber, new Date(), inserted.id);
            const [created] = await tx.$queryRawUnsafe(`${quotationSelect} WHERE id = ?`, inserted.id);
            if (!created)
                throw new Error('Created quotation could not be read back.');
            return created;
        });
        res.status(201).json({ success: true, data: quotationDto(quotation) });
    }
    catch (error) {
        handleError(res, error);
    }
}
async function deleteQuotation(req, res) {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id <= 0) {
        fail(res, 400, 'Quotation id must be a positive integer.');
        return;
    }
    try {
        const deleted = await prisma_1.prisma.$executeRawUnsafe('DELETE FROM SuperAdminQuotation WHERE id = ?', id);
        if (deleted === 0) {
            fail(res, 404, 'Quotation not found.');
            return;
        }
        res.json({ success: true, message: 'Quotation deleted.' });
    }
    catch (error) {
        handleError(res, error);
    }
}
//# sourceMappingURL=superAdminQuotationController.js.map