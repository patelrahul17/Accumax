"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createOrUpdateTemplate = createOrUpdateTemplate;
exports.getMyTemplate = getMyTemplate;
exports.getAllTemplates = getAllTemplates;
const prisma_1 = require("../lib/prisma");
const tenantScope_1 = require("../lib/tenantScope");
function handleUnauthorized(res, err) {
    if (err instanceof tenantScope_1.UnauthorizedError) {
        res.status(err.status).json({ success: false, message: err.message });
        return true;
    }
    return false;
}
async function createOrUpdateTemplate(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { default_invoice_template } = req.body;
        const defaultTemplate = default_invoice_template !== undefined ? String(default_invoice_template) : undefined;
        const existing = await prisma_1.prisma.invoiceTemplate.findFirst({ where: { userId } });
        if (existing) {
            const template = await prisma_1.prisma.invoiceTemplate.update({
                where: { id: existing.id },
                data: { default_invoice_template: defaultTemplate ?? existing.default_invoice_template },
            });
            res.status(200).json({ success: true, message: 'Template updated successfully', data: template });
            return;
        }
        const template = await prisma_1.prisma.invoiceTemplate.create({
            data: {
                default_invoice_template: defaultTemplate ?? '',
                userId,
            },
        });
        res.status(201).json({ success: true, message: 'Template created successfully', data: template });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('Template upsert error:', err);
        res.status(500).json({ success: false, message: 'Server error', error: err instanceof Error ? err.message : String(err) });
    }
}
async function getMyTemplate(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const template = await prisma_1.prisma.invoiceTemplate.findFirst({ where: { userId } });
        if (!template) {
            res.status(404).json({ success: false, message: 'Template not found for this user' });
            return;
        }
        res.status(200).json({ success: true, data: template });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('Get template error:', err);
        res.status(500).json({ success: false, message: 'Server error', error: err instanceof Error ? err.message : String(err) });
    }
}
async function getAllTemplates(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const templates = await prisma_1.prisma.invoiceTemplate.findMany({
            where: { userId },
            include: {
                user: { select: { firstName: true, email: true } },
            },
        });
        res.status(200).json({ success: true, count: templates.length, data: templates });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('Get all templates error:', err);
        res.status(500).json({ success: false, message: 'Server error', error: err instanceof Error ? err.message : String(err) });
    }
}
module.exports = { createOrUpdateTemplate, getMyTemplate, getAllTemplates };
module.exports.createOrUpdateTemplate = createOrUpdateTemplate;
module.exports.getMyTemplate = getMyTemplate;
module.exports.getAllTemplates = getAllTemplates;
//# sourceMappingURL=invoiceTemplateController.js.map