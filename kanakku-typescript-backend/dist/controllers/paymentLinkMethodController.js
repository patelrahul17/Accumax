"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.list = list;
exports.create = create;
exports.update = update;
exports.remove = remove;
const prisma_1 = require("../lib/prisma");
const tenantScope_1 = require("../lib/tenantScope");
function handleUnauthorized(res, err) {
    if (err instanceof tenantScope_1.UnauthorizedError) {
        res.status(err.status).json({ success: false, message: err.message });
        return true;
    }
    return false;
}
async function list(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const enabledOnly = req.query.enabledOnly === 'true';
        const rows = await prisma_1.prisma.paymentLinkMethod.findMany({
            where: { userId, isDeleted: false, ...(enabledOnly ? { enabled: true } : {}) },
            orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
        });
        res.json({ success: true, data: rows });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        res.status(500).json({ success: false, message: 'Failed to load payment methods' });
    }
}
async function create(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { name, defaultUrl, enabled, sortOrder } = req.body;
        if (!name || !name.trim()) {
            res.status(400).json({ success: false, message: 'Name is required' });
            return;
        }
        const row = await prisma_1.prisma.paymentLinkMethod.create({
            data: {
                userId,
                name: name.trim(),
                defaultUrl: defaultUrl?.trim() || null,
                enabled: enabled ?? true,
                sortOrder: typeof sortOrder === 'number' ? sortOrder : 0,
            },
        });
        res.status(201).json({ success: true, data: row });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        res.status(500).json({ success: false, message: 'Failed to create payment method' });
    }
}
async function update(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const existing = await prisma_1.prisma.paymentLinkMethod.findFirst({ where: { id, userId, isDeleted: false } });
        if (!existing) {
            res.status(404).json({ success: false, message: 'Payment method not found' });
            return;
        }
        const { name, defaultUrl, enabled, sortOrder } = req.body;
        const row = await prisma_1.prisma.paymentLinkMethod.update({
            where: { id },
            data: {
                ...(name !== undefined ? { name: name.trim() } : {}),
                ...(defaultUrl !== undefined ? { defaultUrl: defaultUrl?.trim() || null } : {}),
                ...(enabled !== undefined ? { enabled } : {}),
                ...(sortOrder !== undefined ? { sortOrder } : {}),
            },
        });
        res.json({ success: true, data: row });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        res.status(500).json({ success: false, message: 'Failed to update payment method' });
    }
}
async function remove(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const existing = await prisma_1.prisma.paymentLinkMethod.findFirst({ where: { id, userId, isDeleted: false } });
        if (!existing) {
            res.status(404).json({ success: false, message: 'Payment method not found' });
            return;
        }
        await prisma_1.prisma.paymentLinkMethod.update({ where: { id }, data: { isDeleted: true } });
        res.json({ success: true, message: 'Payment method deleted' });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        res.status(500).json({ success: false, message: 'Failed to delete payment method' });
    }
}
//# sourceMappingURL=paymentLinkMethodController.js.map