"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PROD_BASE_URL = exports.SANDBOX_BASE_URL = void 0;
exports.buildAuthUrl = buildAuthUrl;
exports.exchangeCode = exchangeCode;
exports.refreshAccessToken = refreshAccessToken;
exports.fraudHeaders = fraudHeaders;
exports.getObligations = getObligations;
exports.submitVatReturn = submitVatReturn;
exports.getLiabilities = getLiabilities;
exports.SANDBOX_BASE_URL = 'https://test-api.service.hmrc.gov.uk';
exports.PROD_BASE_URL = 'https://api.service.hmrc.gov.uk';
const ACCEPT_HEADER = 'application/vnd.hmrc.1.0+json';
const OAUTH_SCOPE = 'read:vat write:vat';
const DEFAULT_TIMEOUT_MS = 10_000;
const VENDOR_PRODUCT_NAME = 'Kanakku';
const VENDOR_VERSION = `${VENDOR_PRODUCT_NAME}=2.0.1`;
function isLive(cfg) {
    return Boolean(cfg.enabled && cfg.clientId);
}
function baseUrl(cfg) {
    return cfg.useSandbox === false ? exports.PROD_BASE_URL : exports.SANDBOX_BASE_URL;
}
function buildAuthUrl(cfg, state, redirectUri) {
    const params = new URLSearchParams({
        response_type: 'code',
        client_id: cfg.clientId ?? '',
        scope: OAUTH_SCOPE,
        state,
        redirect_uri: redirectUri,
    });
    return `${baseUrl(cfg)}/oauth/authorize?${params.toString()}`;
}
async function postToken(cfg, body, opts) {
    const json = await fetchJson(`${baseUrl(cfg)}/oauth/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
        body: body.toString(),
    }, opts);
    const data = json;
    const expiresInSec = typeof data.expires_in === 'number' ? data.expires_in : 14_400;
    return {
        accessToken: data.access_token,
        refreshToken: data.refresh_token,
        expiresAt: new Date(Date.now() + expiresInSec * 1000),
    };
}
function exchangeCode(cfg, code, redirectUri, opts) {
    const body = new URLSearchParams({
        grant_type: 'authorization_code',
        client_id: cfg.clientId ?? '',
        client_secret: cfg.clientSecret ?? '',
        redirect_uri: redirectUri,
        code,
    });
    return postToken(cfg, body, opts);
}
function refreshAccessToken(cfg, opts) {
    const body = new URLSearchParams({
        grant_type: 'refresh_token',
        client_id: cfg.clientId ?? '',
        client_secret: cfg.clientSecret ?? '',
        refresh_token: cfg.refreshToken ?? '',
    });
    return postToken(cfg, body, opts);
}
function fraudHeaders(ctx) {
    const headers = {
        'Gov-Client-Connection-Method': ctx.connectionMethod ?? 'OTHER_DIRECT',
        'Gov-Vendor-Version': VENDOR_VERSION,
        'Gov-Vendor-Product-Name': VENDOR_PRODUCT_NAME,
    };
    if (ctx.deviceId)
        headers['Gov-Client-Device-ID'] = ctx.deviceId;
    if (ctx.userId)
        headers['Gov-Client-User-IDs'] = `kanakku=${encodeURIComponent(ctx.userId)}`;
    if (ctx.timezone)
        headers['Gov-Client-Timezone'] = ctx.timezone;
    if (ctx.publicIp)
        headers['Gov-Client-Public-IP'] = ctx.publicIp;
    if (ctx.userAgent)
        headers['Gov-Client-User-Agent'] = ctx.userAgent;
    return headers;
}
async function fetchJson(url, init, opts) {
    const timeoutMs = opts?.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        const res = await fetch(url, { ...init, signal: controller.signal });
        return await readResponse(res, url);
    }
    catch (err) {
        if (err instanceof Error && (err.name === 'AbortError' || /abort/i.test(err.message))) {
            throw new Error(`HMRC request timed out after ${timeoutMs}ms: ${url}`);
        }
        throw err;
    }
    finally {
        clearTimeout(timer);
    }
}
async function readResponse(res, url) {
    if (!res.ok) {
        let detail = '';
        try {
            detail = await res.text();
        }
        catch {
        }
        const error = new Error(`HMRC API ${res.status} for ${url}: ${detail}`);
        error.status = res.status;
        throw error;
    }
    return res.json();
}
async function authedCall(cfg, path, ctx, init, opts) {
    const url = `${baseUrl(cfg)}${path}`;
    let accessToken = cfg.accessToken ?? '';
    const doRequest = (token) => {
        const headers = {
            Authorization: `Bearer ${token}`,
            Accept: ACCEPT_HEADER,
            ...fraudHeaders(ctx),
        };
        const requestInit = { method: init.method, headers };
        if (init.body !== undefined) {
            headers['Content-Type'] = 'application/json';
            requestInit.body = JSON.stringify(init.body);
        }
        return fetchJson(url, requestInit, opts);
    };
    try {
        return await doRequest(accessToken);
    }
    catch (err) {
        const status = err.status;
        if (status === 401 && cfg.refreshToken) {
            const refreshed = await refreshAccessToken(cfg, opts);
            accessToken = refreshed.accessToken;
            return doRequest(accessToken);
        }
        throw err;
    }
}
async function getObligations(cfg, range, ctx, opts) {
    if (!isLive(cfg)) {
        return {
            mode: 'mock',
            obligations: [
                {
                    periodKey: '#001',
                    start: range.from,
                    end: range.to,
                    due: range.to,
                    status: 'O',
                },
            ],
        };
    }
    const params = new URLSearchParams({ from: range.from, to: range.to });
    if (range.status)
        params.set('status', range.status);
    const json = (await authedCall(cfg, `/organisations/vat/${cfg.vrn}/obligations?${params.toString()}`, ctx, { method: 'GET' }, opts));
    return { mode: 'live', obligations: json.obligations ?? [] };
}
async function submitVatReturn(cfg, periodKey, nineBox, ctx, opts) {
    if (!isLive(cfg)) {
        return {
            mode: 'mock',
            formBundleNumber: `MOCK-${Date.now()}`,
            processingDate: new Date().toISOString(),
        };
    }
    const body = { periodKey, ...nineBox, finalised: true };
    const json = (await authedCall(cfg, `/organisations/vat/${cfg.vrn}/returns`, ctx, { method: 'POST', body }, opts));
    return {
        mode: 'live',
        formBundleNumber: json.formBundleNumber,
        processingDate: json.processingDate,
        chargeRefNumber: json.chargeRefNumber,
        paymentIndicator: json.paymentIndicator,
    };
}
async function getLiabilities(cfg, range, ctx, opts) {
    if (!isLive(cfg)) {
        return {
            mode: 'mock',
            liabilities: [
                {
                    type: 'VAT',
                    originalAmount: 0,
                    outstandingAmount: 0,
                    taxPeriod: { from: range.from, to: range.to },
                },
            ],
        };
    }
    const params = new URLSearchParams({ from: range.from, to: range.to });
    const json = (await authedCall(cfg, `/organisations/vat/${cfg.vrn}/liabilities?${params.toString()}`, ctx, { method: 'GET' }, opts));
    return { mode: 'live', liabilities: json.liabilities ?? [] };
}
//# sourceMappingURL=hmrcMtd.js.map