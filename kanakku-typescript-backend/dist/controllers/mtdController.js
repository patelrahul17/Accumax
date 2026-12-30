"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.computeNineBox = computeNineBox;
exports.getConfig = getConfig;
exports.putConfig = putConfig;
exports.getAuthUrl = getAuthUrl;
exports.callback = callback;
exports.obligations = obligations;
exports.submit = submit;
exports.liabilities = liabilities;
const crypto_1 = require("crypto");
const prisma_1 = require("../lib/prisma");
const tenantScope_1 = require("../lib/tenantScope");
const emailSecret_1 = require("../lib/emailSecret");
const hmrcMtd_1 = require("../lib/hmrcMtd");
const taxReturns_1 = require("../lib/reports/taxReturns");
const taxReturnController_1 = require("./taxReturnController");
function handleUnauthorized(res, err) {
    if (err instanceof tenantScope_1.UnauthorizedError) {
        res.status(err.status).json({ success: false, message: err.message });
        return true;
    }
    return false;
}
class BadRequestError extends Error {
}
function handleError(res, err, what) {
    if (err instanceof BadRequestError) {
        res.status(400).json({ success: false, message: err.message });
        return;
    }
    if (handleUnauthorized(res, err))
        return;
    console.error(`MTD ${what} error:`, err);
    res.status(500).json({
        success: false,
        message: `Failed to ${what}`,
        error: err instanceof Error ? err.message : String(err),
    });
}
function parseDateParam(value, kind) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        throw new BadRequestError(`Query param "${kind}" is required as YYYY-MM-DD`);
    }
    const [y, m, d] = value.split('-').map(Number);
    const ms = kind === 'from'
        ? Date.UTC(y, m - 1, d, 0, 0, 0, 0)
        : Date.UTC(y, m - 1, d, 23, 59, 59, 999);
    const date = new Date(ms);
    if (Number.isNaN(date.getTime()) ||
        date.getUTCFullYear() !== y ||
        date.getUTCMonth() !== m - 1 ||
        date.getUTCDate() !== d) {
        throw new BadRequestError(`Query param "${kind}" is not a valid YYYY-MM-DD date`);
    }
    return date;
}
function parseRange(source) {
    const fromDate = parseDateParam(source.from, 'from');
    const toDate = parseDateParam(source.to, 'to');
    if (fromDate.getTime() > toDate.getTime()) {
        throw new BadRequestError('Query param "from" must not be after "to"');
    }
    return {
        fromStr: fromDate.toISOString().slice(0, 10),
        toStr: toDate.toISOString().slice(0, 10),
        fromDate,
        toDate,
    };
}
async function loadDecryptedCfg(userId) {
    const row = (await prisma_1.prisma.mtdConfig.findUnique({ where: { userId } }));
    if (!row)
        return null;
    const cfg = {
        enabled: row.enabled,
        clientId: row.clientId,
        clientSecret: (0, emailSecret_1.decryptSecret)(row.clientSecret),
        accessToken: (0, emailSecret_1.decryptSecret)(row.accessToken),
        refreshToken: (0, emailSecret_1.decryptSecret)(row.refreshToken),
        tokenExpiresAt: row.tokenExpiresAt,
        vrn: row.vrn,
        useSandbox: row.useSandbox,
    };
    return { row, cfg };
}
async function persistTokens(userId, tokens) {
    await prisma_1.prisma.mtdConfig.update({
        where: { userId },
        data: {
            accessToken: (0, emailSecret_1.encryptSecret)(tokens.accessToken),
            refreshToken: (0, emailSecret_1.encryptSecret)(tokens.refreshToken),
            tokenExpiresAt: tokens.expiresAt,
        },
    });
}
async function withFreshTokens(userId, loaded) {
    const { row, cfg } = loaded;
    const isLive = Boolean(cfg.enabled && cfg.clientId);
    if (!isLive || !cfg.refreshToken)
        return cfg;
    const expiry = row.tokenExpiresAt ? row.tokenExpiresAt.getTime() : 0;
    const skewMs = 60_000;
    if (expiry && expiry - skewMs > Date.now())
        return cfg;
    const refreshed = await (0, hmrcMtd_1.refreshAccessToken)(cfg);
    await persistTokens(userId, refreshed);
    cfg.accessToken = refreshed.accessToken;
    cfg.refreshToken = refreshed.refreshToken;
    cfg.tokenExpiresAt = refreshed.expiresAt;
    return cfg;
}
function fraudCtx(req, userId) {
    const fwd = req.headers['x-forwarded-for'];
    const publicIp = (typeof fwd === 'string' ? fwd.split(',')[0]?.trim() : Array.isArray(fwd) ? fwd[0] : undefined) ||
        req.socket?.remoteAddress ||
        undefined;
    const ua = req.headers['user-agent'];
    return {
        userId,
        connectionMethod: 'OTHER_DIRECT',
        publicIp,
        userAgent: typeof ua === 'string' ? ua : undefined,
    };
}
async function computeNineBox(userId, from, to) {
    const figures = await (0, taxReturns_1.loadTaxFigures)(userId, from, to);
    const b = (0, taxReturnController_1.buildUkVatBoxes)(figures);
    return {
        vatDueSales: Number(b.box1),
        vatDueAcquisitions: Number(b.box2),
        totalVatDue: Number(b.box3),
        vatReclaimedCurrPeriod: Number(b.box4),
        netVatDue: Number(b.box5),
        totalValueSalesExVAT: Number(b.box6),
        totalValuePurchasesExVAT: Number(b.box7),
        totalValueGoodsSuppliedExVAT: Number(b.box8),
        totalAcquisitionsExVAT: Number(b.box9),
    };
}
async function getConfig(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const row = (await prisma_1.prisma.mtdConfig.findUnique({ where: { userId } }));
        res.json({
            success: true,
            data: {
                enabled: row?.enabled ?? false,
                useSandbox: row?.useSandbox ?? true,
                vrn: row?.vrn ?? null,
                hasClientId: Boolean(row?.clientId),
                hasClientSecret: Boolean(row?.clientSecret),
                connected: Boolean(row?.accessToken),
            },
        });
    }
    catch (err) {
        handleError(res, err, 'load MTD config');
    }
}
async function putConfig(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const body = req.body;
        const existing = (await prisma_1.prisma.mtdConfig.findUnique({ where: { userId } }));
        const incomingSecret = typeof body.clientSecret === 'string' ? body.clientSecret.trim() : '';
        const clientSecret = incomingSecret !== '' ? (0, emailSecret_1.encryptSecret)(incomingSecret) : existing?.clientSecret ?? null;
        const data = {
            enabled: typeof body.enabled === 'boolean' ? body.enabled : existing?.enabled ?? false,
            useSandbox: typeof body.useSandbox === 'boolean' ? body.useSandbox : existing?.useSandbox ?? true,
            vrn: body.vrn !== undefined ? body.vrn : existing?.vrn ?? null,
            clientId: body.clientId !== undefined ? body.clientId : existing?.clientId ?? null,
            clientSecret,
        };
        await prisma_1.prisma.mtdConfig.upsert({
            where: { userId },
            update: data,
            create: { userId, ...data },
        });
        res.json({
            success: true,
            message: 'MTD config saved',
            data: {
                enabled: data.enabled,
                useSandbox: data.useSandbox,
                vrn: data.vrn,
                hasClientId: Boolean(data.clientId),
                hasClientSecret: Boolean(data.clientSecret),
                connected: Boolean(existing?.accessToken),
            },
        });
    }
    catch (err) {
        handleError(res, err, 'save MTD config');
    }
}
async function getAuthUrl(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const redirectUri = typeof req.query.redirectUri === 'string' ? req.query.redirectUri : '';
        if (!redirectUri) {
            throw new BadRequestError('Query param "redirectUri" is required');
        }
        const loaded = await loadDecryptedCfg(userId);
        const cfg = loaded?.cfg;
        if (!cfg || !cfg.clientId) {
            res.json({
                success: true,
                data: {
                    mode: 'mock',
                    authUrl: null,
                    note: 'HMRC credentials not configured — running in demo/mock mode. Set a client id to connect for real.',
                },
            });
            return;
        }
        const state = (0, crypto_1.randomBytes)(16).toString('hex');
        const authUrl = (0, hmrcMtd_1.buildAuthUrl)(cfg, state, redirectUri);
        res.json({ success: true, data: { mode: 'live', authUrl, state } });
    }
    catch (err) {
        handleError(res, err, 'build MTD auth URL');
    }
}
async function callback(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const code = (typeof req.query.code === 'string' && req.query.code) ||
            (typeof req.body?.code === 'string' && req.body.code) ||
            '';
        const redirectUri = (typeof req.query.redirectUri === 'string' && req.query.redirectUri) ||
            (typeof req.body?.redirectUri === 'string' &&
                req.body.redirectUri) ||
            '';
        const loaded = await loadDecryptedCfg(userId);
        const cfg = loaded?.cfg;
        if (!cfg || !cfg.enabled || !cfg.clientId) {
            const expiresAt = new Date(Date.now() + 4 * 60 * 60 * 1000);
            await prisma_1.prisma.mtdConfig.upsert({
                where: { userId },
                update: {
                    accessToken: (0, emailSecret_1.encryptSecret)('mock-access-token'),
                    refreshToken: (0, emailSecret_1.encryptSecret)('mock-refresh-token'),
                    tokenExpiresAt: expiresAt,
                },
                create: {
                    userId,
                    accessToken: (0, emailSecret_1.encryptSecret)('mock-access-token'),
                    refreshToken: (0, emailSecret_1.encryptSecret)('mock-refresh-token'),
                    tokenExpiresAt: expiresAt,
                },
            });
            res.json({ success: true, mode: 'mock', message: 'Connected (mock mode)', data: { connected: true } });
            return;
        }
        if (!code) {
            throw new BadRequestError('Authorization code required');
        }
        const tokens = await (0, hmrcMtd_1.exchangeCode)(cfg, code, redirectUri);
        await persistTokens(userId, tokens);
        res.json({ success: true, mode: 'live', message: 'Connected to HMRC', data: { connected: true } });
    }
    catch (err) {
        handleError(res, err, 'complete MTD OAuth');
    }
}
async function obligations(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { fromStr, toStr } = parseRange(req.query);
        const statusRaw = req.query.status;
        const status = statusRaw === 'O' || statusRaw === 'F' ? statusRaw : undefined;
        const loaded = await loadDecryptedCfg(userId);
        const cfg = loaded
            ? await withFreshTokens(userId, loaded)
            : { enabled: false };
        const result = await (0, hmrcMtd_1.getObligations)(cfg, { from: fromStr, to: toStr, status }, fraudCtx(req, userId));
        res.json({ success: true, data: result });
    }
    catch (err) {
        handleError(res, err, 'fetch MTD obligations');
    }
}
async function submit(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const body = req.body;
        const periodKey = typeof body.periodKey === 'string' ? body.periodKey.trim() : '';
        if (!periodKey) {
            throw new BadRequestError('Field "periodKey" is required');
        }
        const { fromStr, toStr, fromDate, toDate } = parseRange(body);
        const loaded = await loadDecryptedCfg(userId);
        const cfg = loaded
            ? await withFreshTokens(userId, loaded)
            : { enabled: false };
        const isLive = Boolean(cfg.enabled && cfg.clientId);
        if (isLive && !cfg.vrn) {
            throw new BadRequestError('A VAT registration number (VRN) is required to file for real');
        }
        const nineBox = await computeNineBox(userId, fromDate, toDate);
        const receipt = await (0, hmrcMtd_1.submitVatReturn)(cfg, periodKey, nineBox, fraudCtx(req, userId));
        res.json({ success: true, data: { receipt, nineBox, period: { from: fromStr, to: toStr } } });
    }
    catch (err) {
        handleError(res, err, 'submit MTD VAT return');
    }
}
async function liabilities(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { fromStr, toStr } = parseRange(req.query);
        const loaded = await loadDecryptedCfg(userId);
        const cfg = loaded
            ? await withFreshTokens(userId, loaded)
            : { enabled: false };
        const result = await (0, hmrcMtd_1.getLiabilities)(cfg, { from: fromStr, to: toStr }, fraudCtx(req, userId));
        res.json({ success: true, data: result });
    }
    catch (err) {
        handleError(res, err, 'fetch MTD liabilities');
    }
}
const handlers = {
    getConfig,
    putConfig,
    getAuthUrl,
    callback,
    obligations,
    submit,
    liabilities,
    computeNineBox,
};
module.exports = handlers;
module.exports.default = handlers;
//# sourceMappingURL=mtdController.js.map