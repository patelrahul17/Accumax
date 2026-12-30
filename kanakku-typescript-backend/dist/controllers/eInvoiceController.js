"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.list = list;
exports.getByInvoice = getByInvoice;
exports.generate = generate;
exports.cancel = cancel;
const prisma_1 = require("../lib/prisma");
const tenantScope_1 = require("../lib/tenantScope");
const mockProvider_1 = require("../lib/einvoiceProviders/mockProvider");
function getProvider(_providerName) {
    return mockProvider_1.mockEInvoiceProvider;
}
async function list(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const page = Math.max(1, parseInt(req.query.page ?? '1', 10));
        const limit = Math.min(100, Math.max(1, parseInt(req.query.limit ?? '20', 10)));
        const where = { userId };
        const status = req.query.status;
        if (status)
            where.status = status;
        const [rows, total] = await Promise.all([
            prisma_1.prisma.eInvoiceRecord.findMany({
                where,
                include: { invoice: { select: { id: true, invoiceNumber: true, TotalAmount: true } } },
                orderBy: { createdAt: 'desc' },
                skip: (page - 1) * limit,
                take: limit,
            }),
            prisma_1.prisma.eInvoiceRecord.count({ where }),
        ]);
        res.json({
            success: true,
            data: {
                eInvoices: rows.map((r) => ({
                    id: r.id,
                    irn: r.irn,
                    ackNo: r.ackNo,
                    ackDate: r.ackDate,
                    status: r.status,
                    provider: r.provider,
                    errorMessage: r.errorMessage,
                    invoice: r.invoice ? { id: r.invoice.id, invoiceNumber: r.invoice.invoiceNumber, totalAmount: r.invoice.TotalAmount } : null,
                    createdAt: r.createdAt,
                })),
                pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
            },
        });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('eInvoice list error:', err);
        res.status(500).json({ success: false, message: 'Failed to list e-invoices' });
    }
}
async function getByInvoice(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { invoiceId } = req.params;
        const row = await prisma_1.prisma.eInvoiceRecord.findFirst({
            where: { invoiceId, userId },
            orderBy: { createdAt: 'desc' },
            include: { invoice: { select: { id: true, invoiceNumber: true } } },
        });
        if (!row) {
            res.json({ success: true, data: { eInvoice: null } });
            return;
        }
        res.json({ success: true, data: { eInvoice: { ...row } } });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('eInvoice getByInvoice error:', err);
        res.status(500).json({ success: false, message: 'Failed to fetch e-invoice' });
    }
}
async function generate(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { invoiceId } = req.params;
        const invoice = await prisma_1.prisma.invoice.findFirst({
            where: { id: invoiceId, userId, isDeleted: false },
            include: { billToCustomer: { select: { name: true, gstin: true } } },
        });
        if (!invoice) {
            res.status(404).json({ success: false, message: 'Invoice not found' });
            return;
        }
        const existing = await prisma_1.prisma.eInvoiceRecord.findFirst({
            where: { invoiceId, status: 'GENERATED' },
        });
        if (existing) {
            res.json({ success: true, message: 'IRN already generated', data: { eInvoice: { ...existing } } });
            return;
        }
        const sellerGstin = '';
        const items = invoice.items ?? [];
        const payload = {
            invoiceId: invoice.id,
            invoiceNumber: invoice.invoiceNumber ?? invoice.id.slice(0, 8),
            invoiceDate: invoice.invoiceDate,
            sellerGstin,
            buyerGstin: invoice.billToCustomer?.gstin ?? null,
            totalAmount: Number(invoice.TotalAmount ?? 0),
            taxableAmount: Number(invoice.taxableAmount ?? 0),
            totalTax: Number(invoice.vat ?? 0),
            items: items.map((i) => ({
                name: i.name ?? '',
                qty: Number(i.qty ?? 0),
                rate: Number(i.rate ?? 0),
                amount: Number(i.amount ?? 0),
                tax: Number(i.totalTax ?? 0),
            })),
        };
        const provider = getProvider('mock');
        let result;
        try {
            result = await provider.generate(payload, {});
        }
        catch (e) {
            const record = await prisma_1.prisma.eInvoiceRecord.create({
                data: {
                    userId,
                    invoiceId: invoice.id,
                    provider: provider.name,
                    status: 'FAILED',
                    errorMessage: e instanceof Error ? e.message : String(e),
                },
            });
            res.status(500).json({ success: false, message: 'IRN generation failed', data: { eInvoice: record } });
            return;
        }
        const created = await prisma_1.prisma.eInvoiceRecord.create({
            data: {
                userId,
                invoiceId: invoice.id,
                provider: provider.name,
                status: 'GENERATED',
                irn: result.irn,
                ackNo: result.ackNo,
                ackDate: result.ackDate,
                signedInvoice: result.signedInvoice,
                signedQRCode: result.signedQRCode,
                metadata: (result.metadata ?? {}),
            },
        });
        res.status(201).json({ success: true, message: 'IRN generated', data: { eInvoice: { ...created } } });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('eInvoice generate error:', err);
        res.status(500).json({ success: false, message: 'Failed to generate IRN' });
    }
}
async function cancel(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const body = req.body;
        const record = await prisma_1.prisma.eInvoiceRecord.findFirst({ where: { id, userId } });
        if (!record) {
            res.status(404).json({ success: false, message: 'E-invoice record not found' });
            return;
        }
        if (record.status === 'CANCELLED') {
            res.status(400).json({ success: false, message: 'Already cancelled' });
            return;
        }
        if (record.status !== 'GENERATED' || !record.irn) {
            res.status(400).json({ success: false, message: 'Only GENERATED records can be cancelled' });
            return;
        }
        const provider = getProvider(record.provider);
        const result = await provider.cancel(record.irn, body.reason ?? 'No reason given', {});
        const updated = await prisma_1.prisma.eInvoiceRecord.update({
            where: { id },
            data: {
                status: 'CANCELLED',
                cancelledAt: result.cancelledAt,
                cancelReason: body.reason ?? null,
            },
        });
        res.json({ success: true, message: 'IRN cancelled', data: { eInvoice: { ...updated } } });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('eInvoice cancel error:', err);
        res.status(500).json({ success: false, message: 'Failed to cancel IRN' });
    }
}
const handlers = { list, getByInvoice, generate, cancel };
module.exports = handlers;
module.exports.default = handlers;
//# sourceMappingURL=eInvoiceController.js.map