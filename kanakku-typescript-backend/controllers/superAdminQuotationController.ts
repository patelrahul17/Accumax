import { randomUUID } from 'crypto';
import type { Request, Response } from 'express';
import { Prisma } from '@prisma/client';

import { prisma } from '../lib/prisma';

const statuses = new Set(['Draft', 'Sent', 'Accepted', 'Declined']);
const billingCycles = new Set(['Monthly', 'Yearly']);
const taxTreatments = new Set(['Standard', 'Zero-rated', 'Exempt', 'Reverse Charge', 'Out of scope']);
const itemKinds = new Set(['plan', 'module', 'submodule', 'feature']);

type QuotationPayload = {
    productId: string | null;
    productName: string | null;
    templateId: string | null;
    customerId: string;
    customerName: string;
    customerEmail: string;
    customerMobile: string;
    planId: string;
    planName: string;
    billingCycle: string;
    quotationDate: Date;
    expiryDate: Date;
    salesPerson: string;
    currencyCode: string;
    taxTreatment: string;
    status: string;
    items: Prisma.InputJsonValue;
    notes: string;
};

function text(value: unknown): string | null {
    return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function optionalText(value: unknown): string | null | undefined {
    if (value === undefined || value === null || value === '') return null;
    return typeof value === 'string' ? value.trim() : undefined;
}

function dateValue(value: unknown): Date | null {
    if (typeof value !== 'string' || !value.trim()) return null;
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
}

function lineItems(value: unknown): Prisma.InputJsonValue | null {
    if (!Array.isArray(value) || value.length === 0) return null;
    const items: Record<string, string | number>[] = [];
    for (const candidate of value) {
        if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) return null;
        const item = candidate as Record<string, unknown>;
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
            || quantity <= 0 || rate < 0 || discount < 0 || discount > 100 || tax < 0) return null;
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
    return items as Prisma.InputJsonValue;
}

function parseQuotation(value: unknown): QuotationPayload | null {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    const body = value as Record<string, unknown>;
    const productId = optionalText(body.productId);
    const productName = optionalText(body.productName);
    const templateId = optionalText(body.templateId);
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

    if (productId === undefined || productName === undefined || templateId === undefined || (templateId && templateId.length > 191)
        || !customerId || !customerName || customerEmail === null
        || customerMobile === null || planIdValue === undefined || planNameValue === undefined || !billingCycle || !billingCycles.has(billingCycle)
        || !quotationDate || !expiryDate || expiryDate < quotationDate || !taxTreatment || !taxTreatments.has(taxTreatment)
        || !status || !statuses.has(status) || !items || notes.length > 6000) return null;

    return {
        productId,
        productName,
        templateId,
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

function fail(res: Response, status: number, message: string): void {
    res.status(status).json({ success: false, message });
}

function handleError(res: Response, error: unknown): void {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2002') {
            fail(res, 409, 'A quotation with this number already exists.');
            return;
        }
        if (error.code === 'P2025') {
            fail(res, 404, 'Quotation not found.');
            return;
        }
        if (error.code === 'P2003') {
            fail(res, 400, 'The selected Product Matrix template is no longer available.');
            return;
        }
    }
    console.error('Super Admin quotation request failed:', error);
    fail(res, 500, 'Unable to complete the quotation request.');
}

    type QuotationRow = {
        id: number;
        quotationNumber: string;
        productId: string | null;
        productName: string | null;
        templateId: string | null;
        templateName: string | null;
        customerId: string;
        customerName: string;
        customerEmail: string;
        customerMobile: string;
        planId: string;
        planName: string;
        billingCycle: string;
        quotationDate: Date;
        expiryDate: Date;
        salesPerson: string;
        currencyCode: string;
        taxTreatment: string;
        status: string;
        items: unknown;
        notes: string;
        createdAt: Date;
        updatedAt: Date;
    };

    function quotationDto(row: QuotationRow) {
        let items = row.items;
        if (typeof items === 'string') {
            try {
                items = JSON.parse(items);
            } catch {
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

    const quotationSelect = 'SELECT quotation.id, quotation.quotationNumber, quotation.productId, quotation.productName, quotation.templateId, matrixTemplate.templateName, quotation.customerId, quotation.customerName, quotation.customerEmail, quotation.customerMobile, quotation.planId, quotation.planName, quotation.billingCycle, quotation.quotationDate, quotation.expiryDate, quotation.salesPerson, quotation.currencyCode, quotation.taxTreatment, quotation.status, quotation.items, quotation.notes, quotation.createdAt, quotation.updatedAt FROM SuperAdminQuotation AS quotation LEFT JOIN SuperAdminProductMatrixTemplate AS matrixTemplate ON matrixTemplate.id = quotation.templateId';

    async function updateQuotationRow(id: number, data: QuotationPayload): Promise<QuotationRow | null> {
        const updatedAt = new Date();
        const changed = await prisma.$executeRawUnsafe(
            'UPDATE SuperAdminQuotation SET productId = ?, productName = ?, templateId = ?, customerId = ?, customerName = ?, customerEmail = ?, customerMobile = ?, planId = ?, planName = ?, billingCycle = ?, quotationDate = ?, expiryDate = ?, salesPerson = ?, currencyCode = ?, taxTreatment = ?, status = ?, items = ?, notes = ?, updatedAt = ? WHERE id = ?',
            data.productId,
            data.productName,
            data.templateId,
            data.customerId,
            data.customerName,
            data.customerEmail,
            data.customerMobile,
            data.planId,
            data.planName,
            data.billingCycle,
            data.quotationDate,
            data.expiryDate,
            data.salesPerson,
            data.currencyCode,
            data.taxTreatment,
            data.status,
            JSON.stringify(data.items),
            data.notes,
            updatedAt,
            id,
        );
        if (changed === 0) return null;
        const rows = await prisma.$queryRawUnsafe<QuotationRow[]>(`${quotationSelect} WHERE quotation.id = ?`, id);
        return rows[0] ?? null;
    }

export async function listQuotations(_req: Request, res: Response): Promise<void> {
    try {
            const quotations = await prisma.$queryRawUnsafe<QuotationRow[]>(`${quotationSelect} ORDER BY quotation.createdAt DESC`);
            res.json({ success: true, data: quotations.map(quotationDto) });
    } catch (error) {
        handleError(res, error);
    }
}

export async function saveQuotation(req: Request, res: Response): Promise<void> {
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
        if (data.templateId) {
            const template = await prisma.superAdminProductMatrixTemplate.findUnique({
                where: { id: data.templateId },
                select: { productId: true },
            });
            if (!template || String(template.productId) !== data.productId) {
                fail(res, 400, 'The selected template must belong to the selected product.');
                return;
            }
        }

        if (id !== undefined) {
            const quotation = await updateQuotationRow(id, data);
            if (!quotation) {
                fail(res, 404, 'Quotation not found.');
                return;
            }
            res.json({ success: true, data: quotationDto(quotation) });
            return;
        }

        const quotation = await prisma.$transaction(async (tx) => {
            const pendingNumber = `SA-QT-PENDING-${randomUUID()}`;
            const now = new Date();
            await tx.$executeRawUnsafe(
                'INSERT INTO SuperAdminQuotation (quotationNumber, productId, productName, templateId, customerId, customerName, customerEmail, customerMobile, planId, planName, billingCycle, quotationDate, expiryDate, salesPerson, currencyCode, taxTreatment, status, items, notes, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
                pendingNumber,
                data.productId,
                data.productName,
                data.templateId,
                data.customerId,
                data.customerName,
                data.customerEmail,
                data.customerMobile,
                data.planId,
                data.planName,
                data.billingCycle,
                data.quotationDate,
                data.expiryDate,
                data.salesPerson,
                data.currencyCode,
                data.taxTreatment,
                data.status,
                JSON.stringify(data.items),
                data.notes,
                now,
                now,
            );
            const [inserted] = await tx.$queryRawUnsafe<Array<{ id: number }>>(
                'SELECT id FROM SuperAdminQuotation WHERE quotationNumber = ?',
                pendingNumber,
            );
            if (!inserted) throw new Error('Quotation insert did not return an id.');
            const finalNumber = `SA-QT-${String(inserted.id).padStart(6, '0')}`;
            await tx.$executeRawUnsafe(
                'UPDATE SuperAdminQuotation SET quotationNumber = ?, updatedAt = ? WHERE id = ?',
                finalNumber,
                new Date(),
                inserted.id,
            );
            const [created] = await tx.$queryRawUnsafe<QuotationRow[]>(`${quotationSelect} WHERE quotation.id = ?`, inserted.id);
            if (!created) throw new Error('Created quotation could not be read back.');
            return created;
        });
        res.status(201).json({ success: true, data: quotationDto(quotation) });
    } catch (error) {
        handleError(res, error);
    }
}

export async function deleteQuotation(req: Request, res: Response): Promise<void> {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id <= 0) {
        fail(res, 400, 'Quotation id must be a positive integer.');
        return;
    }
    try {
        const deleted = await prisma.$executeRawUnsafe('DELETE FROM SuperAdminQuotation WHERE id = ?', id);
        if (deleted === 0) {
            fail(res, 404, 'Quotation not found.');
            return;
        }
        res.json({ success: true, message: 'Quotation deleted.' });
    } catch (error) {
        handleError(res, error);
    }
}