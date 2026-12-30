"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.list = list;
exports.connect = connect;
exports.callback = callback;
exports.syncNow = syncNow;
exports.disconnect = disconnect;
const crypto_1 = require("crypto");
const prisma_1 = require("../lib/prisma");
const tenantScope_1 = require("../lib/tenantScope");
const xeroProvider_1 = require("../lib/accountingIntegrations/xeroProvider");
const quickbooksProvider_1 = require("../lib/accountingIntegrations/quickbooksProvider");
const configSecret_1 = require("../lib/configSecret");
const KINDS = ['XERO', 'QUICKBOOKS'];
function isKind(s) {
    return !!s && KINDS.includes(s);
}
function getProvider(kind) {
    return kind === 'XERO' ? xeroProvider_1.xeroProvider : quickbooksProvider_1.quickbooksProvider;
}
async function list(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const rows = await prisma_1.prisma.accountingIntegration.findMany({ where: { userId } });
        res.json({
            success: true,
            data: {
                integrations: rows.map((r) => ({
                    id: r.id,
                    kind: r.kind,
                    enabled: r.enabled,
                    lastSyncedAt: r.lastSyncedAt,
                    syncStatus: r.syncStatus,
                    errorMessage: r.errorMessage,
                })),
            },
        });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('accountingIntegration list error:', err);
        res.status(500).json({ success: false, message: 'Failed to list integrations' });
    }
}
async function connect(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { kind } = req.params;
        if (!isKind(kind)) {
            res.status(400).json({ success: false, message: 'Invalid kind' });
            return;
        }
        const body = req.body;
        const provider = getProvider(kind);
        const state = (0, crypto_1.randomBytes)(16).toString('hex');
        await prisma_1.prisma.accountingIntegration.upsert({
            where: { userId_kind: { userId, kind } },
            update: { config: { state, clientId: body.clientId ?? '', redirectUri: body.redirectUri ?? '' } },
            create: {
                userId,
                kind,
                enabled: false,
                config: { state, clientId: body.clientId ?? '', redirectUri: body.redirectUri ?? '' },
            },
        });
        const oauthUrl = provider.buildOAuthUrl(state, { clientId: body.clientId, redirectUri: body.redirectUri });
        res.json({ success: true, data: { oauthUrl, state } });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('accountingIntegration connect error:', err);
        res.status(500).json({ success: false, message: 'Failed to start OAuth' });
    }
}
async function callback(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { kind } = req.params;
        if (!isKind(kind)) {
            res.status(400).json({ success: false, message: 'Invalid kind' });
            return;
        }
        const code = req.query.code ?? '';
        if (!code) {
            res.status(400).json({ success: false, message: 'Authorization code required' });
            return;
        }
        const existing = await prisma_1.prisma.accountingIntegration.findUnique({ where: { userId_kind: { userId, kind } } });
        const provider = getProvider(kind);
        const tokens = await provider.exchangeCode(code, existing?.config);
        const newConfig = (0, configSecret_1.encryptConfigSecrets)({
            ...(existing?.config ?? {}),
            accessToken: tokens.accessToken,
            refreshToken: tokens.refreshToken,
            tenantId: tokens.tenantId,
            connectedAt: new Date().toISOString(),
        }, configSecret_1.ACCOUNTING_SECRET_KEYS);
        const updated = await prisma_1.prisma.accountingIntegration.update({
            where: { userId_kind: { userId, kind } },
            data: {
                enabled: true,
                config: newConfig,
                syncStatus: 'CONNECTED',
                errorMessage: null,
            },
        });
        res.json({ success: true, message: 'OAuth complete', mode: 'stub', data: { integration: { id: updated.id, kind: updated.kind, enabled: updated.enabled } } });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('accountingIntegration callback error:', err);
        res.status(500).json({ success: false, message: 'OAuth callback failed' });
    }
}
async function syncNow(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { kind } = req.params;
        if (!isKind(kind)) {
            res.status(400).json({ success: false, message: 'Invalid kind' });
            return;
        }
        const integration = await prisma_1.prisma.accountingIntegration.findUnique({ where: { userId_kind: { userId, kind } } });
        if (!integration || !integration.enabled) {
            res.status(400).json({ success: false, message: 'Integration not connected' });
            return;
        }
        const provider = getProvider(kind);
        try {
            const decryptedConfig = (0, configSecret_1.decryptConfigSecrets)(integration.config, configSecret_1.ACCOUNTING_SECRET_KEYS);
            const result = await provider.syncInvoices(decryptedConfig);
            await prisma_1.prisma.accountingIntegration.update({
                where: { userId_kind: { userId, kind } },
                data: { lastSyncedAt: new Date(), syncStatus: 'SUCCESS', errorMessage: null },
            });
            res.json({ success: true, message: `Synced: pushed=${result.pushed}, pulled=${result.pulled}`, mode: 'stub', data: result });
        }
        catch (e) {
            await prisma_1.prisma.accountingIntegration.update({
                where: { userId_kind: { userId, kind } },
                data: { syncStatus: 'ERROR', errorMessage: e instanceof Error ? e.message : String(e) },
            });
            res.status(500).json({ success: false, message: e instanceof Error ? e.message : 'Sync failed' });
        }
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('accountingIntegration syncNow error:', err);
        res.status(500).json({ success: false, message: 'Failed to sync' });
    }
}
async function disconnect(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { kind } = req.params;
        if (!isKind(kind)) {
            res.status(400).json({ success: false, message: 'Invalid kind' });
            return;
        }
        await prisma_1.prisma.accountingIntegration.deleteMany({ where: { userId, kind } });
        res.json({ success: true, message: 'Disconnected' });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('accountingIntegration disconnect error:', err);
        res.status(500).json({ success: false, message: 'Failed to disconnect' });
    }
}
const handlers = { list, connect, callback, syncNow, disconnect };
module.exports = handlers;
module.exports.default = handlers;
//# sourceMappingURL=accountingIntegrationController.js.map