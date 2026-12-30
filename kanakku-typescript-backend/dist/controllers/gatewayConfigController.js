"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.list = list;
exports.get = get;
exports.upsert = upsert;
exports.remove = remove;
const prisma_1 = require("../lib/prisma");
const tenantScope_1 = require("../lib/tenantScope");
const configSecret_1 = require("../lib/configSecret");
const KINDS = ['RAZORPAY', 'STRIPE', 'OFFLINE'];
function isKind(s) {
    return !!s && KINDS.includes(s);
}
function safeConfig(kind, config) {
    return (0, configSecret_1.maskConfig)(config, (0, configSecret_1.gatewaySecretKeys)(kind));
}
async function list(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const rows = await prisma_1.prisma.gatewayConfig.findMany({ where: { userId } });
        res.json({
            success: true,
            data: {
                gatewayConfigs: rows.map((r) => ({
                    id: r.id,
                    kind: r.kind,
                    enabled: r.enabled,
                    livemode: r.livemode,
                    config: safeConfig(r.kind, r.config),
                    createdAt: r.createdAt,
                    updatedAt: r.updatedAt,
                })),
            },
        });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('gatewayConfig list error:', err);
        res.status(500).json({ success: false, message: 'Failed to list gateway configs' });
    }
}
async function get(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { kind } = req.params;
        if (!isKind(kind)) {
            res.status(400).json({ success: false, message: 'Invalid kind' });
            return;
        }
        const row = await prisma_1.prisma.gatewayConfig.findUnique({ where: { userId_kind: { userId, kind: kind } } });
        if (!row) {
            res.status(404).json({ success: false, message: 'Gateway not configured' });
            return;
        }
        res.json({
            success: true,
            data: {
                gatewayConfig: {
                    id: row.id,
                    kind: row.kind,
                    enabled: row.enabled,
                    livemode: row.livemode,
                    config: safeConfig(row.kind, row.config),
                },
            },
        });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('gatewayConfig get error:', err);
        res.status(500).json({ success: false, message: 'Failed to get gateway config' });
    }
}
async function upsert(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { kind } = req.params;
        if (!isKind(kind)) {
            res.status(400).json({ success: false, message: 'Invalid kind' });
            return;
        }
        const body = req.body;
        const existing = await prisma_1.prisma.gatewayConfig.findUnique({
            where: { userId_kind: { userId, kind: kind } },
        });
        const encryptedConfig = (0, configSecret_1.mergeAndEncryptConfig)(body.config ?? {}, existing?.config, (0, configSecret_1.gatewaySecretKeys)(kind));
        const data = {
            enabled: body.enabled === true,
            livemode: body.livemode === true,
            config: encryptedConfig,
        };
        const updated = await prisma_1.prisma.gatewayConfig.upsert({
            where: { userId_kind: { userId, kind: kind } },
            update: data,
            create: { userId, kind: kind, ...data },
        });
        res.json({
            success: true,
            message: 'Gateway config saved',
            data: { gatewayConfig: { id: updated.id, kind: updated.kind, enabled: updated.enabled, livemode: updated.livemode } },
        });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('gatewayConfig upsert error:', err);
        res.status(500).json({ success: false, message: 'Failed to save gateway config' });
    }
}
async function remove(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { kind } = req.params;
        if (!isKind(kind)) {
            res.status(400).json({ success: false, message: 'Invalid kind' });
            return;
        }
        await prisma_1.prisma.gatewayConfig.deleteMany({ where: { userId, kind: kind } });
        res.json({ success: true, message: 'Gateway config removed' });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('gatewayConfig remove error:', err);
        res.status(500).json({ success: false, message: 'Failed to remove gateway config' });
    }
}
const handlers = { list, get, upsert, remove };
module.exports = handlers;
module.exports.default = handlers;
//# sourceMappingURL=gatewayConfigController.js.map