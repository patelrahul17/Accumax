"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getConfig = getConfig;
exports.upsertConfig = upsertConfig;
exports.sendMessage = sendMessage;
exports.sendInvoiceWhatsapp = sendInvoiceWhatsapp;
const prisma_1 = require("../lib/prisma");
const tenantScope_1 = require("../lib/tenantScope");
const configSecret_1 = require("../lib/configSecret");
function sanitizePhone(phone) {
    return phone.replace(/[^0-9+]/g, '').replace(/^\+/, '');
}
function waMeUrl(phone, message) {
    const cleaned = sanitizePhone(phone);
    return `https://wa.me/${cleaned}?text=${encodeURIComponent(message)}`;
}
async function getConfig(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const row = await prisma_1.prisma.messagingConfig.findUnique({ where: { userId } });
        res.json({
            success: true,
            data: {
                config: row
                    ? {
                        whatsappEnabled: row.whatsappEnabled,
                        whatsappProvider: row.whatsappProvider,
                        defaultTemplate: row.defaultTemplate,
                        hasCredentials: !!row.whatsappConfig,
                        whatsappConfig: (0, configSecret_1.maskConfig)(row.whatsappConfig, configSecret_1.WHATSAPP_SECRET_KEYS),
                    }
                    : { whatsappEnabled: false, whatsappProvider: null, defaultTemplate: null, hasCredentials: false },
            },
        });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('whatsapp getConfig error:', err);
        res.status(500).json({ success: false, message: 'Failed to load messaging config' });
    }
}
async function upsertConfig(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const body = req.body;
        const existing = await prisma_1.prisma.messagingConfig.findUnique({ where: { userId } });
        const encryptedConfig = (0, configSecret_1.mergeAndEncryptConfig)(body.whatsappConfig ?? {}, existing?.whatsappConfig, configSecret_1.WHATSAPP_SECRET_KEYS);
        const data = {
            whatsappEnabled: body.whatsappEnabled === true,
            whatsappProvider: body.whatsappProvider ?? null,
            whatsappConfig: encryptedConfig,
            defaultTemplate: body.defaultTemplate ?? null,
        };
        const row = await prisma_1.prisma.messagingConfig.upsert({
            where: { userId },
            update: data,
            create: { userId, ...data },
        });
        res.json({ success: true, message: 'Messaging config saved', data: { id: row.id } });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('whatsapp upsertConfig error:', err);
        res.status(500).json({ success: false, message: 'Failed to save messaging config' });
    }
}
async function sendMessage(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const body = req.body;
        if (!body.phone || !body.message) {
            res.status(400).json({ success: false, message: 'phone + message required' });
            return;
        }
        const config = await prisma_1.prisma.messagingConfig.findUnique({ where: { userId } });
        if (!config?.whatsappEnabled || !config.whatsappProvider) {
            res.json({
                success: true,
                data: {
                    mode: 'fallback_link',
                    waMeUrl: waMeUrl(body.phone, body.message),
                },
            });
            return;
        }
        res.json({
            success: true,
            data: {
                mode: 'stub',
                stub: true,
                provider: config.whatsappProvider,
                waMeUrl: waMeUrl(body.phone, body.message),
                note: 'Provider integration is stubbed in v1; returning wa.me URL as backup',
            },
        });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('whatsapp sendMessage error:', err);
        res.status(500).json({ success: false, message: 'Failed to send message' });
    }
}
async function sendInvoiceWhatsapp(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { invoiceId } = req.params;
        const invoice = await prisma_1.prisma.invoice.findFirst({
            where: { id: invoiceId, userId, isDeleted: false },
            include: { billToCustomer: { select: { name: true, phone: true } } },
        });
        if (!invoice) {
            res.status(404).json({ success: false, message: 'Invoice not found' });
            return;
        }
        const phone = invoice.billToCustomer?.phone;
        if (!phone) {
            res.status(400).json({ success: false, message: 'Customer has no phone number' });
            return;
        }
        const company = await prisma_1.prisma.companySettings.findUnique({ where: { userId } });
        const baseUrl = company?.publicBaseUrl ?? '';
        const link = invoice.publicViewToken && baseUrl
            ? `${baseUrl.replace(/\/$/, '')}/invoice/${invoice.publicViewToken}`
            : '';
        const messageTemplate = (await prisma_1.prisma.messagingConfig.findUnique({ where: { userId } }))?.defaultTemplate
            ?? 'Hi {customer}, your invoice {invoiceNumber} for {amount} is ready. {link}';
        const message = messageTemplate
            .replace('{customer}', invoice.billToCustomer?.name ?? '')
            .replace('{invoiceNumber}', invoice.invoiceNumber ?? '')
            .replace('{amount}', String(invoice.TotalAmount ?? ''))
            .replace('{link}', link);
        res.json({
            success: true,
            data: {
                waMeUrl: waMeUrl(phone, message),
                phone,
                message,
                publicLink: link || null,
            },
        });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('whatsapp sendInvoiceWhatsapp error:', err);
        res.status(500).json({ success: false, message: 'Failed to compose invoice message' });
    }
}
const handlers = { getConfig, upsertConfig, sendMessage, sendInvoiceWhatsapp };
module.exports = handlers;
module.exports.default = handlers;
//# sourceMappingURL=whatsappController.js.map