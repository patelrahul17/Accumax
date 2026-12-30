"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createEmailTemplate = createEmailTemplate;
exports.listEmailTemplates = listEmailTemplates;
exports.updateEmailTemplate = updateEmailTemplate;
exports.deleteEmailTemplate = deleteEmailTemplate;
exports.listNotificationTypes = listNotificationTypes;
exports.resolveDocumentTemplate = resolveDocumentTemplate;
const prisma_1 = require("../lib/prisma");
const contactIdentity_1 = require("../lib/contacts/contactIdentity");
async function createEmailTemplate(req, res) {
    try {
        const body = req.body;
        const { title, description, subject, sms_content, notification_content, status = 'active', } = body;
        const notificationTypeId = body.notification_type ?? body.notificationTypeId;
        if (!title || !notificationTypeId || !subject) {
            res.status(400).json({
                success: false,
                message: 'Title, notification_type, and subject are required',
            });
            return;
        }
        const notificationTypeExists = await prisma_1.prisma.notificationType.findUnique({
            where: { id: notificationTypeId },
        });
        if (!notificationTypeExists) {
            res.status(404).json({
                success: false,
                message: 'Notification type not found',
            });
            return;
        }
        const emailTemplate = await prisma_1.prisma.emailTemplate.create({
            data: {
                title,
                notificationTypeId,
                description,
                subject,
                sms_content,
                notification_content,
                status: status,
            },
        });
        if (emailTemplate.status === 'active') {
            await prisma_1.prisma.emailTemplate.updateMany({
                where: { notificationTypeId, status: 'active', id: { not: emailTemplate.id } },
                data: { status: 'inactive' },
            });
        }
        res.status(201).json({
            success: true,
            message: 'Email template created successfully',
            data: emailTemplate,
        });
    }
    catch (err) {
        console.error('Email template creation error:', err);
        res.status(500).json({
            success: false,
            message: 'Error creating email template',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function listEmailTemplates(req, res) {
    try {
        const { page = '1', limit = '10', search = '', status } = req.query;
        const pageNum = Number(page);
        const limitNum = Number(limit);
        const where = {};
        if (search) {
            where.OR = [
                { title: { contains: search } },
                { subject: { contains: search } },
            ];
        }
        if (status) {
            where.status = status;
        }
        const [total, templates] = await Promise.all([
            prisma_1.prisma.emailTemplate.count({ where }),
            prisma_1.prisma.emailTemplate.findMany({
                where,
                include: {
                    notificationType: { select: { id: true, title: true, slug: true } },
                },
                orderBy: { createdAt: 'desc' },
                skip: (pageNum - 1) * limitNum,
                take: limitNum,
            }),
        ]);
        const mapped = templates.map((t) => ({
            ...t,
            notification_type: t.notificationType,
        }));
        res.status(200).json({
            success: true,
            message: 'Email templates fetched successfully',
            data: {
                templates: mapped,
                pagination: {
                    total,
                    page: pageNum,
                    limit: limitNum,
                    totalPages: Math.ceil(total / limitNum),
                },
            },
        });
    }
    catch (err) {
        console.error('Error fetching email templates:', err);
        res.status(500).json({
            success: false,
            message: 'Error fetching email templates',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function updateEmailTemplate(req, res) {
    try {
        const { id } = req.params;
        const body = req.body;
        const updates = { ...body };
        const incomingNotificationTypeId = body.notification_type ?? body.notificationTypeId ?? undefined;
        delete updates.notification_type;
        delete updates.notificationTypeId;
        if (incomingNotificationTypeId) {
            const notificationTypeExists = await prisma_1.prisma.notificationType.findUnique({
                where: { id: incomingNotificationTypeId },
            });
            if (!notificationTypeExists) {
                res.status(404).json({
                    success: false,
                    message: 'Notification type not found',
                });
                return;
            }
            updates.notificationTypeId = incomingNotificationTypeId;
        }
        const existing = await prisma_1.prisma.emailTemplate.findUnique({ where: { id } });
        if (!existing) {
            res.status(404).json({
                success: false,
                message: 'Email template not found',
            });
            return;
        }
        const updatedTemplate = await prisma_1.prisma.emailTemplate.update({
            where: { id },
            data: updates,
        });
        if (updatedTemplate.status === 'active') {
            await prisma_1.prisma.emailTemplate.updateMany({
                where: {
                    notificationTypeId: updatedTemplate.notificationTypeId,
                    status: 'active',
                    id: { not: updatedTemplate.id },
                },
                data: { status: 'inactive' },
            });
        }
        res.status(200).json({
            success: true,
            message: 'Email template updated successfully',
            data: updatedTemplate,
        });
    }
    catch (err) {
        console.error('Error updating email template:', err);
        res.status(500).json({
            success: false,
            message: 'Error updating email template',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function deleteEmailTemplate(req, res) {
    try {
        const { id } = req.params;
        const existing = await prisma_1.prisma.emailTemplate.findUnique({ where: { id } });
        if (!existing) {
            res.status(404).json({
                success: false,
                message: 'Email template not found',
            });
            return;
        }
        await prisma_1.prisma.emailTemplate.delete({ where: { id } });
        res.status(200).json({
            success: true,
            message: 'Email template deleted successfully',
        });
    }
    catch (err) {
        console.error('Error deleting email template:', err);
        res.status(500).json({
            success: false,
            message: 'Error deleting email template',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function listNotificationTypes(req, res) {
    try {
        const { search = '', status, tagId } = req.query;
        const where = {};
        if (status) {
            where.status = status;
        }
        if (search) {
            where.title = { contains: search };
        }
        if (tagId) {
            where.tags = { some: { notificationTagId: tagId } };
        }
        const data = await prisma_1.prisma.notificationType.findMany({
            where,
            include: {
                tags: {
                    include: {
                        notificationTag: { select: { id: true, title: true, status: true } },
                    },
                },
            },
            orderBy: { createdAt: 'desc' },
        });
        const flattened = data.map((nt) => ({
            ...nt,
            tags: nt.tags.map((joinRow) => joinRow.notificationTag),
        }));
        res.status(200).json({
            success: true,
            message: 'Notification types fetched successfully',
            data: flattened,
            count: flattened.length,
        });
    }
    catch (err) {
        console.error('Error fetching notification types:', err);
        res.status(500).json({
            success: false,
            message: 'Error fetching notification types',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
function fmtMoney(amount, code) {
    const c = (code || 'USD').toString().toUpperCase();
    const n = Number(amount ?? 0);
    try {
        return new Intl.NumberFormat('en-US', { style: 'currency', currency: c }).format(n);
    }
    catch {
        return `${c} ${n.toFixed(2)}`;
    }
}
function fmtDate(d) {
    if (!d)
        return '';
    const date = new Date(d);
    if (isNaN(date.getTime()))
        return '';
    return date.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
}
function humanizeStatus(s) {
    return String(s ?? '')
        .replace(/_/g, ' ')
        .toLowerCase()
        .replace(/\b\w/g, (c) => c.toUpperCase());
}
function applyPlaceholders(text, map) {
    let out = text ?? '';
    for (const [key, value] of Object.entries(map)) {
        const safe = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        out = out.replace(new RegExp(`\\{\\s*${safe}\\s*\\}`, 'g'), value);
    }
    return out;
}
function appBaseUrl() {
    return (process.env.FRONTEND_URL || 'http://localhost:8080').replace(/\/+$/, '');
}
async function activeTemplateForSlug(slug) {
    return prisma_1.prisma.emailTemplate.findFirst({
        where: { status: 'active', notificationType: { slug } },
        orderBy: { updatedAt: 'desc' },
    });
}
async function buildInvoiceMap(invoiceId) {
    const invoice = await prisma_1.prisma.invoice.findUnique({
        where: { id: invoiceId },
        include: {
            billToCustomer: true,
            customer: true,
            contact: {
                select: {
                    id: true,
                    firstName: true,
                    lastName: true,
                    organisation: true,
                    email: true,
                    mobile: true,
                    telephone: true,
                    image: true,
                },
            },
            billToContact: {
                select: {
                    id: true,
                    firstName: true,
                    lastName: true,
                    organisation: true,
                    email: true,
                    mobile: true,
                    telephone: true,
                    image: true,
                },
            },
            payments: { where: { isVoided: false } },
        },
    });
    if (!invoice)
        return null;
    const company = await prisma_1.prisma.companySettings.findFirst({ orderBy: { createdAt: 'desc' } });
    const party = invoice.contact ?? invoice.billToContact ?? null;
    const legacy = invoice.billToCustomer ?? invoice.customer;
    const customerName = (party ? (0, contactIdentity_1.resolveDisplayName)(party) : '') || legacy?.name || '';
    const total = Number(invoice.TotalAmount ?? 0);
    const paid = (invoice.payments ?? []).reduce((s, p) => s + Number(p.amount ?? 0), 0);
    return {
        'Customer Name': customerName,
        'Company Name': company?.companyName ?? '',
        'Invoice Number': invoice.invoiceNumber ?? '',
        'Invoice Date': fmtDate(invoice.invoiceDate),
        'Due Date': fmtDate(invoice.dueDate),
        'Invoice Amount': fmtMoney(total, invoice.currencyCode),
        'Invoice Status': humanizeStatus(invoice.status),
        'Amount Paid': fmtMoney(paid, invoice.currencyCode),
        'Balance Due': fmtMoney(total - paid, invoice.currencyCode),
        'View Invoice Link': `${appBaseUrl()}/admin/view-invoice/${invoice.id}`,
    };
}
async function buildQuotationMap(quotationId) {
    const q = await prisma_1.prisma.quotation.findUnique({
        where: { id: quotationId },
        include: {
            billToCustomer: true,
            customer: true,
            contact: {
                select: {
                    id: true,
                    firstName: true,
                    lastName: true,
                    organisation: true,
                    email: true,
                    mobile: true,
                    telephone: true,
                    image: true,
                },
            },
            billToContact: {
                select: {
                    id: true,
                    firstName: true,
                    lastName: true,
                    organisation: true,
                    email: true,
                    mobile: true,
                    telephone: true,
                    image: true,
                },
            },
        },
    });
    if (!q)
        return null;
    const company = await prisma_1.prisma.companySettings.findFirst({ orderBy: { createdAt: 'desc' } });
    const party = q.contact ?? q.billToContact ?? null;
    const legacy = q.billToCustomer ?? q.customer;
    const customerName = (party ? (0, contactIdentity_1.resolveDisplayName)(party) : '') || legacy?.name || '';
    return {
        'Customer Name': customerName,
        'Company Name': company?.companyName ?? '',
        'Quotation Number': q.quotationId ?? '',
        'Quotation Date': fmtDate(q.quotationDate),
        'Expiry Date': fmtDate(q.expiryDate),
        'Quotation Amount': fmtMoney(q.TotalAmount, q.currencyCode),
        'View Quotation Link': `${appBaseUrl()}/admin/view-quotation/${q.id}`,
    };
}
async function resolveDocumentTemplate(req, res) {
    try {
        const { docType, id } = req.params;
        const slugByType = {
            invoice: 'invoice-generated',
            quotation: 'new-quotation-created',
        };
        const slug = slugByType[docType];
        if (!slug) {
            res.status(400).json({ success: false, message: `Unsupported document type: ${docType}` });
            return;
        }
        const template = await activeTemplateForSlug(slug);
        if (!template) {
            res.status(200).json({ success: true, data: { hasTemplate: false, subject: '', html: '' } });
            return;
        }
        const map = docType === 'invoice' ? await buildInvoiceMap(id) : await buildQuotationMap(id);
        if (!map) {
            res.status(404).json({ success: false, message: `${docType} not found` });
            return;
        }
        res.status(200).json({
            success: true,
            data: {
                hasTemplate: true,
                subject: applyPlaceholders(template.subject, map),
                html: applyPlaceholders(template.description, map),
            },
        });
    }
    catch (err) {
        console.error('resolveDocumentTemplate error:', err);
        res.status(500).json({
            success: false,
            message: 'Error resolving email template',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
module.exports = {
    createEmailTemplate,
    listEmailTemplates,
    updateEmailTemplate,
    listNotificationTypes,
    deleteEmailTemplate,
    resolveDocumentTemplate,
};
module.exports.createEmailTemplate = createEmailTemplate;
module.exports.listEmailTemplates = listEmailTemplates;
module.exports.updateEmailTemplate = updateEmailTemplate;
module.exports.listNotificationTypes = listNotificationTypes;
module.exports.deleteEmailTemplate = deleteEmailTemplate;
module.exports.resolveDocumentTemplate = resolveDocumentTemplate;
//# sourceMappingURL=emailTeamplateController.js.map