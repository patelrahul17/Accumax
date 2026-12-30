"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.extractBill = extractBill;
exports.listJobs = listJobs;
exports.getJob = getJob;
exports.confirmJob = confirmJob;
exports.discardJob = discardJob;
const promises_1 = __importDefault(require("fs/promises"));
const path_1 = __importDefault(require("path"));
const prisma_1 = require("../lib/prisma");
const tenantScope_1 = require("../lib/tenantScope");
const aiSupplierMatcher_1 = require("../lib/aiSupplierMatcher");
const billExtraction_1 = require("../lib/aiPrompts/billExtraction");
const registry_1 = require("../lib/aiProviders/registry");
const aiUsage_1 = require("../lib/aiUsage");
function toDecimal(n) {
    return n;
}
async function generateNextPurchaseId(tx) {
    const last = await tx.purchase.findFirst({
        where: { purchaseId: { not: null } },
        orderBy: { createdAt: 'desc' },
        select: { purchaseId: true },
    });
    let n = 0;
    if (last?.purchaseId) {
        const m = last.purchaseId.match(/\d+$/);
        if (m)
            n = parseInt(m[0], 10);
    }
    return `PUR-${String(n + 1).padStart(6, '0')}`;
}
async function extractBill(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        if (!req.file) {
            res.status(400).json({ success: false, message: 'No file uploaded (expected field name "bill")' });
            return;
        }
        const sourceFilePath = path_1.default.relative(path_1.default.join(__dirname, '..'), req.file.path);
        const job = await prisma_1.prisma.aiExtractionJob.create({
            data: {
                userId,
                sourceFilePath,
                mimeType: req.file.mimetype,
                status: 'PENDING',
            },
        });
        let extracted;
        let rawResponse = '';
        let costUsd = 0;
        try {
            const provider = req.aiProvider ?? (await (0, registry_1.getProviderForUser)(userId, { requireEnabled: true }));
            const fileBuffer = await promises_1.default.readFile(req.file.path);
            const result = await provider.extractDocument(fileBuffer, req.file.mimetype);
            extracted = (0, billExtraction_1.normalizeBillExtraction)(result.fields);
            rawResponse = result.rawResponse;
            costUsd = result.costUsd ?? 0;
        }
        catch (extractErr) {
            const message = extractErr instanceof Error ? extractErr.message : 'Extraction failed';
            console.error('aiExtraction.extract error:', extractErr);
            await prisma_1.prisma.aiExtractionJob.update({
                where: { id: job.id },
                data: {
                    status: 'FAILED',
                    errorMessage: message,
                },
            });
            res.status(502).json({
                success: false,
                message: 'AI extraction failed',
                data: { jobId: job.id, error: message },
            });
            return;
        }
        const supplierMatch = await (0, aiSupplierMatcher_1.matchSupplier)({ vendorName: extracted.vendorName, vendorGstin: extracted.vendorGstin }, userId);
        const updated = await prisma_1.prisma.aiExtractionJob.update({
            where: { id: job.id },
            data: {
                status: 'EXTRACTED',
                extractedData: extracted,
                rawResponse,
                confidence: toDecimal(extracted._confidence),
                costUsd: toDecimal(costUsd),
            },
        });
        await (0, aiUsage_1.logAiUsage)({
            userId,
            feature: 'extraction',
            provider: req.aiConfig?.provider ?? 'MOCK',
            model: req.aiConfig?.extractionModel ?? null,
            costUsd,
        });
        res.json({
            success: true,
            message: 'Bill extracted',
            data: {
                jobId: updated.id,
                status: updated.status,
                extractedData: extracted,
                supplierMatch,
                confidence: extracted._confidence,
                costUsd,
            },
        });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('aiExtraction.extractBill error:', err);
        res.status(500).json({ success: false, message: 'Failed to process bill upload' });
    }
}
async function listJobs(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const page = Math.max(1, parseInt(String(req.query.page ?? '1'), 10) || 1);
        const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit ?? '20'), 10) || 20));
        const status = req.query.status;
        const where = { userId };
        if (status && ['PENDING', 'EXTRACTED', 'CONFIRMED', 'FAILED', 'DISCARDED'].includes(status)) {
            where.status = status;
        }
        const [total, rows] = await Promise.all([
            prisma_1.prisma.aiExtractionJob.count({ where }),
            prisma_1.prisma.aiExtractionJob.findMany({
                where,
                orderBy: { createdAt: 'desc' },
                skip: (page - 1) * limit,
                take: limit,
                select: {
                    id: true,
                    status: true,
                    sourceFilePath: true,
                    mimeType: true,
                    extractedData: true,
                    confidence: true,
                    costUsd: true,
                    errorMessage: true,
                    resultingPurchaseId: true,
                    createdAt: true,
                },
            }),
        ]);
        res.json({
            success: true,
            data: {
                jobs: rows.map((r) => ({
                    ...r,
                    confidence: r.confidence ? Number(r.confidence) : null,
                    costUsd: r.costUsd ? Number(r.costUsd) : null,
                })),
                pagination: {
                    total,
                    page,
                    limit,
                    totalPages: Math.max(1, Math.ceil(total / limit)),
                },
            },
        });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('aiExtraction.listJobs error:', err);
        res.status(500).json({ success: false, message: 'Failed to list extraction jobs' });
    }
}
async function getJob(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const job = await prisma_1.prisma.aiExtractionJob.findFirst({
            where: { id, userId },
        });
        if (!job) {
            res.status(404).json({ success: false, message: 'Extraction job not found' });
            return;
        }
        res.json({
            success: true,
            data: {
                job: {
                    ...job,
                    confidence: job.confidence ? Number(job.confidence) : null,
                    costUsd: job.costUsd ? Number(job.costUsd) : null,
                },
            },
        });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('aiExtraction.getJob error:', err);
        res.status(500).json({ success: false, message: 'Failed to load extraction job' });
    }
}
async function confirmJob(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const body = (req.body ?? {});
        const job = await prisma_1.prisma.aiExtractionJob.findFirst({ where: { id, userId } });
        if (!job) {
            res.status(404).json({ success: false, message: 'Extraction job not found' });
            return;
        }
        if (job.status === 'CONFIRMED') {
            res.status(409).json({ success: false, message: 'Job already confirmed' });
            return;
        }
        if (job.status === 'DISCARDED') {
            res.status(409).json({ success: false, message: 'Job already discarded' });
            return;
        }
        const baseExtracted = job.extractedData ?? null;
        const extracted = (0, billExtraction_1.normalizeBillExtraction)({
            ...(baseExtracted ?? {}),
            ...(body.extractedData ?? {}),
        });
        if (!extracted.lineItems.length) {
            res.status(400).json({
                success: false,
                message: 'Cannot create a purchase with zero line items',
            });
            return;
        }
        let supplierRowId = body.supplierId ?? null;
        let supplierName = extracted.vendorName ?? '';
        if (!supplierRowId && body.createSupplier && body.createSupplier.name) {
            const created = await prisma_1.prisma.supplier.create({
                data: {
                    user_id: userId,
                    supplier_name: body.createSupplier.name,
                    supplier_email: body.createSupplier.email && body.createSupplier.email.trim()
                        ? body.createSupplier.email
                        : `ai-${Date.now()}@kanakku.local`,
                    supplier_phone: body.createSupplier.phone ?? '',
                    balance: 0,
                    status: true,
                },
            });
            supplierRowId = created.id;
            supplierName = created.supplier_name;
        }
        else if (supplierRowId) {
            const existing = await prisma_1.prisma.supplier.findFirst({
                where: { id: supplierRowId, user_id: userId },
            });
            if (existing)
                supplierName = existing.supplier_name;
        }
        const subtotal = extracted.subtotal || extracted.lineItems.reduce((sum, li) => sum + (li.amount ?? 0), 0);
        const totalTax = extracted.taxBreakdown.reduce((sum, t) => sum + (t.amount ?? 0), 0);
        const grandTotal = extracted.total || subtotal + totalTax;
        const items = extracted.lineItems.map((li) => ({
            productName: li.description,
            description: li.description,
            qty: li.quantity,
            rate: li.unitPrice,
            discount: 0,
            taxableAmount: li.amount,
            taxes: extracted.taxBreakdown.map((t) => ({
                name: t.label,
                kind: t.label.toUpperCase().includes('IGST') ? 'IGST' : t.label.toUpperCase().includes('CGST') ? 'CGST' : t.label.toUpperCase().includes('SGST') ? 'SGST' : 'OTHER',
                percent: t.rate,
                amount: t.amount,
            })),
            totalTax,
            lineTotal: li.amount,
        }));
        const purchaseDate = body.purchaseDate
            ? new Date(body.purchaseDate)
            : extracted.invoiceDate
                ? new Date(extracted.invoiceDate)
                : new Date();
        const dueDate = body.dueDate
            ? new Date(body.dueDate)
            : extracted.dueDate
                ? new Date(extracted.dueDate)
                : purchaseDate;
        const purchase = await prisma_1.prisma.$transaction(async (tx) => {
            const purchaseIdString = await generateNextPurchaseId(tx);
            const created = await tx.purchase.create({
                data: {
                    purchaseId: purchaseIdString,
                    purchaseOrderId: null,
                    purchaseDate,
                    dueDate,
                    referenceNo: body.referenceNo ?? extracted.invoiceNumber ?? '',
                    items: items,
                    status: 'pending',
                    paymentModeId: body.paymentModeId ?? null,
                    taxableAmount: toDecimal(subtotal),
                    totalDiscount: toDecimal(0),
                    totalTax: toDecimal(totalTax),
                    roundOff: false,
                    totalAmount: toDecimal(grandTotal),
                    paidAmount: toDecimal(0),
                    balanceAmount: toDecimal(grandTotal),
                    bankId: body.bankId ?? null,
                    notes: body.notes
                        ?? `Created from AI extraction (job ${job.id}). Supplier: ${supplierName || 'unknown'}.`,
                    termsAndCondition: null,
                    sign_type: 'none',
                    userId,
                    billFrom: userId,
                    billTo: userId,
                },
            });
            await tx.aiExtractionJob.update({
                where: { id: job.id },
                data: {
                    status: 'CONFIRMED',
                    resultingPurchaseId: created.id,
                },
            });
            return created;
        });
        res.json({
            success: true,
            message: 'Purchase created from extracted bill',
            data: {
                purchaseId: purchase.id,
                purchaseNumber: purchase.purchaseId,
                supplierId: supplierRowId,
            },
        });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('aiExtraction.confirmJob error:', err);
        res.status(500).json({ success: false, message: 'Failed to confirm extraction job' });
    }
}
async function discardJob(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const job = await prisma_1.prisma.aiExtractionJob.findFirst({ where: { id, userId } });
        if (!job) {
            res.status(404).json({ success: false, message: 'Extraction job not found' });
            return;
        }
        if (job.status === 'CONFIRMED') {
            res.status(409).json({ success: false, message: 'Cannot discard a confirmed job' });
            return;
        }
        if (job.sourceFilePath) {
            const absolutePath = path_1.default.isAbsolute(job.sourceFilePath)
                ? job.sourceFilePath
                : path_1.default.join(__dirname, '..', job.sourceFilePath);
            try {
                await promises_1.default.unlink(absolutePath);
            }
            catch (fsErr) {
                console.warn('aiExtraction.discardJob: failed to delete source file', absolutePath, fsErr);
            }
        }
        const updated = await prisma_1.prisma.aiExtractionJob.update({
            where: { id: job.id },
            data: { status: 'DISCARDED' },
        });
        res.json({
            success: true,
            message: 'Extraction job discarded',
            data: { jobId: updated.id, status: updated.status },
        });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('aiExtraction.discardJob error:', err);
        res.status(500).json({ success: false, message: 'Failed to discard extraction job' });
    }
}
const handlers = { extractBill, listJobs, getJob, confirmJob, discardJob };
module.exports = handlers;
module.exports.default = handlers;
//# sourceMappingURL=aiExtractionController.js.map