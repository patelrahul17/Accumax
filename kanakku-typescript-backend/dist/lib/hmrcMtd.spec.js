"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const hmrcMtd_1 = require("./hmrcMtd");
const liveCfg = {
    enabled: true,
    clientId: 'client-abc',
    clientSecret: 'secret-xyz',
    accessToken: 'access-token-1',
    refreshToken: 'refresh-token-1',
    tokenExpiresAt: new Date(Date.now() + 3600_000),
    vrn: '123456789',
    useSandbox: true,
};
const ctx = {
    deviceId: 'device-uuid-1',
    userId: 'user-1',
    publicIp: '203.0.113.7',
    timezone: 'UTC+00:00',
};
const nineBox = {
    vatDueSales: 100.0,
    vatDueAcquisitions: 0.0,
    totalVatDue: 100.0,
    vatReclaimedCurrPeriod: 20.0,
    netVatDue: 80.0,
    totalValueSalesExVAT: 500,
    totalValuePurchasesExVAT: 100,
    totalValueGoodsSuppliedExVAT: 0,
    totalAcquisitionsExVAT: 0,
};
function jsonResponse(status, body) {
    return {
        ok: status >= 200 && status < 300,
        status,
        json: async () => body,
        text: async () => JSON.stringify(body),
    };
}
let fetchMock;
(0, vitest_1.beforeEach)(() => {
    process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret';
    fetchMock = vitest_1.vi.fn();
    vitest_1.vi.stubGlobal('fetch', fetchMock);
});
(0, vitest_1.afterEach)(() => {
    vitest_1.vi.unstubAllGlobals();
    vitest_1.vi.restoreAllMocks();
});
(0, vitest_1.describe)('buildAuthUrl', () => {
    (0, vitest_1.it)('builds a sandbox OAuth2 authorize URL with read:vat write:vat scope', () => {
        const url = (0, hmrcMtd_1.buildAuthUrl)(liveCfg, 'state-123', 'https://app/callback');
        (0, vitest_1.expect)(url.startsWith(`${hmrcMtd_1.SANDBOX_BASE_URL}/oauth/authorize?`)).toBe(true);
        (0, vitest_1.expect)(url).toContain('response_type=code');
        (0, vitest_1.expect)(url).toContain('client_id=client-abc');
        (0, vitest_1.expect)(url).toContain('scope=read%3Avat+write%3Avat');
        (0, vitest_1.expect)(url).toContain('state=state-123');
        (0, vitest_1.expect)(url).toContain(`redirect_uri=${encodeURIComponent('https://app/callback')}`);
    });
    (0, vitest_1.it)('uses the production base URL when useSandbox is false', () => {
        const url = (0, hmrcMtd_1.buildAuthUrl)({ ...liveCfg, useSandbox: false }, 's', 'https://app/cb');
        (0, vitest_1.expect)(url.startsWith(`${hmrcMtd_1.PROD_BASE_URL}/oauth/authorize?`)).toBe(true);
    });
});
(0, vitest_1.describe)('exchangeCode', () => {
    (0, vitest_1.it)('POSTs the token endpoint and parses tokens', async () => {
        fetchMock.mockResolvedValueOnce(jsonResponse(200, {
            access_token: 'AT',
            refresh_token: 'RT',
            expires_in: 14400,
        }));
        const out = await (0, hmrcMtd_1.exchangeCode)(liveCfg, 'auth-code', 'https://app/cb');
        (0, vitest_1.expect)(out.accessToken).toBe('AT');
        (0, vitest_1.expect)(out.refreshToken).toBe('RT');
        (0, vitest_1.expect)(out.expiresAt.getTime()).toBeGreaterThan(Date.now());
        const [calledUrl, init] = fetchMock.mock.calls[0];
        (0, vitest_1.expect)(calledUrl).toBe(`${hmrcMtd_1.SANDBOX_BASE_URL}/oauth/token`);
        (0, vitest_1.expect)(init.method).toBe('POST');
    });
});
(0, vitest_1.describe)('refreshAccessToken', () => {
    (0, vitest_1.it)('POSTs grant_type=refresh_token and parses new tokens', async () => {
        fetchMock.mockResolvedValueOnce(jsonResponse(200, { access_token: 'AT2', refresh_token: 'RT2', expires_in: 100 }));
        const out = await (0, hmrcMtd_1.refreshAccessToken)(liveCfg);
        (0, vitest_1.expect)(out.accessToken).toBe('AT2');
        (0, vitest_1.expect)(out.refreshToken).toBe('RT2');
        const [, init] = fetchMock.mock.calls[0];
        (0, vitest_1.expect)(String(init.body)).toContain('grant_type=refresh_token');
    });
});
(0, vitest_1.describe)('fraudHeaders', () => {
    (0, vitest_1.it)('emits the required Gov-Client-*/Gov-Vendor-* fraud-prevention headers', () => {
        const h = (0, hmrcMtd_1.fraudHeaders)(ctx);
        (0, vitest_1.expect)(h['Gov-Client-Connection-Method']).toBeDefined();
        (0, vitest_1.expect)(h['Gov-Client-Device-ID']).toBe('device-uuid-1');
        (0, vitest_1.expect)(h['Gov-Client-User-IDs']).toContain('user-1');
        (0, vitest_1.expect)(h['Gov-Client-Timezone']).toBe('UTC+00:00');
        (0, vitest_1.expect)(h['Gov-Vendor-Product-Name']).toBeDefined();
        (0, vitest_1.expect)(h['Gov-Vendor-Version']).toBeDefined();
    });
});
(0, vitest_1.describe)('getObligations', () => {
    (0, vitest_1.it)('live mode: calls the MTD API with Bearer auth + fraud headers', async () => {
        fetchMock.mockResolvedValueOnce(jsonResponse(200, {
            obligations: [{ periodKey: '18A1', start: '2024-01-01', end: '2024-03-31', due: '2024-05-07', status: 'O' }],
        }));
        const out = await (0, hmrcMtd_1.getObligations)(liveCfg, { from: '2024-01-01', to: '2024-12-31' }, ctx);
        (0, vitest_1.expect)(out.mode).toBe('live');
        (0, vitest_1.expect)(out.obligations[0].periodKey).toBe('18A1');
        const [url, init] = fetchMock.mock.calls[0];
        (0, vitest_1.expect)(String(url)).toContain('/organisations/vat/123456789/obligations');
        const headers = init.headers;
        (0, vitest_1.expect)(headers.Authorization).toBe('Bearer access-token-1');
        (0, vitest_1.expect)(headers.Accept).toBe('application/vnd.hmrc.1.0+json');
        (0, vitest_1.expect)(headers['Gov-Client-Device-ID']).toBe('device-uuid-1');
    });
    (0, vitest_1.it)('on 401 refreshes the token then retries ONCE', async () => {
        fetchMock
            .mockResolvedValueOnce(jsonResponse(401, { code: 'INVALID_CREDENTIALS' }))
            .mockResolvedValueOnce(jsonResponse(200, { access_token: 'AT3', refresh_token: 'RT3', expires_in: 100 }))
            .mockResolvedValueOnce(jsonResponse(200, { obligations: [{ periodKey: 'X', start: 'a', end: 'b', due: 'c', status: 'O' }] }));
        const out = await (0, hmrcMtd_1.getObligations)(liveCfg, { from: 'a', to: 'b' }, ctx);
        (0, vitest_1.expect)(out.mode).toBe('live');
        (0, vitest_1.expect)(out.obligations[0].periodKey).toBe('X');
        (0, vitest_1.expect)(fetchMock).toHaveBeenCalledTimes(3);
        const retryHeaders = fetchMock.mock.calls[2][1].headers;
        (0, vitest_1.expect)(retryHeaders.Authorization).toBe('Bearer AT3');
    });
});
(0, vitest_1.describe)('submitVatReturn', () => {
    (0, vitest_1.it)('live mode: POSTs the 9-box and returns the receipt', async () => {
        fetchMock.mockResolvedValueOnce(jsonResponse(201, { formBundleNumber: '256660290587', processingDate: '2024-05-01T10:00:00.000Z' }));
        const out = await (0, hmrcMtd_1.submitVatReturn)(liveCfg, '18A1', nineBox, ctx);
        (0, vitest_1.expect)(out.mode).toBe('live');
        (0, vitest_1.expect)(out.formBundleNumber).toBe('256660290587');
        const [url, init] = fetchMock.mock.calls[0];
        (0, vitest_1.expect)(String(url)).toContain('/organisations/vat/123456789/returns');
        (0, vitest_1.expect)(init.method).toBe('POST');
        const sent = JSON.parse(String(init.body));
        (0, vitest_1.expect)(sent.periodKey).toBe('18A1');
        (0, vitest_1.expect)(sent.vatDueSales).toBe(100.0);
        (0, vitest_1.expect)(sent.finalised).toBe(true);
    });
});
(0, vitest_1.describe)('getLiabilities', () => {
    (0, vitest_1.it)('live mode: fetches liabilities', async () => {
        fetchMock.mockResolvedValueOnce(jsonResponse(200, { liabilities: [{ type: 'VAT', originalAmount: 80 }] }));
        const out = await (0, hmrcMtd_1.getLiabilities)(liveCfg, { from: 'a', to: 'b' }, ctx);
        (0, vitest_1.expect)(out.mode).toBe('live');
        (0, vitest_1.expect)(out.liabilities[0].originalAmount).toBe(80);
        (0, vitest_1.expect)(String(fetchMock.mock.calls[0][0])).toContain('/organisations/vat/123456789/liabilities');
    });
});
(0, vitest_1.describe)('mock mode (off by default / no creds)', () => {
    (0, vitest_1.it)('getObligations returns mock data WITHOUT calling fetch when disabled', async () => {
        const out = await (0, hmrcMtd_1.getObligations)({ enabled: false, clientId: 'x' }, { from: 'a', to: 'b' }, ctx);
        (0, vitest_1.expect)(out.mode).toBe('mock');
        (0, vitest_1.expect)(out.obligations[0].periodKey).toBe('#001');
        (0, vitest_1.expect)(out.obligations[0].status).toBe('O');
        (0, vitest_1.expect)(fetchMock).not.toHaveBeenCalled();
    });
    (0, vitest_1.it)('getObligations returns mock data WITHOUT calling fetch when clientId missing', async () => {
        const out = await (0, hmrcMtd_1.getObligations)({ enabled: true }, { from: 'a', to: 'b' }, ctx);
        (0, vitest_1.expect)(out.mode).toBe('mock');
        (0, vitest_1.expect)(fetchMock).not.toHaveBeenCalled();
    });
    (0, vitest_1.it)('submitVatReturn returns a mock receipt WITHOUT calling fetch', async () => {
        const out = await (0, hmrcMtd_1.submitVatReturn)({ enabled: false }, '#001', nineBox, ctx);
        (0, vitest_1.expect)(out.mode).toBe('mock');
        (0, vitest_1.expect)(out.formBundleNumber).toMatch(/^MOCK-/);
        (0, vitest_1.expect)(out.processingDate).toBeDefined();
        (0, vitest_1.expect)(fetchMock).not.toHaveBeenCalled();
    });
    (0, vitest_1.it)('getLiabilities returns mock data WITHOUT calling fetch', async () => {
        const out = await (0, hmrcMtd_1.getLiabilities)({ enabled: true }, { from: 'a', to: 'b' }, ctx);
        (0, vitest_1.expect)(out.mode).toBe('mock');
        (0, vitest_1.expect)(fetchMock).not.toHaveBeenCalled();
    });
});
(0, vitest_1.describe)('timeout / abort handling', () => {
    (0, vitest_1.it)('rejects with a timeout error when fetch aborts', async () => {
        fetchMock.mockImplementationOnce((_url, init) => {
            return new Promise((_resolve, reject) => {
                const signal = init.signal;
                if (signal.aborted) {
                    reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
                    return;
                }
                signal.addEventListener('abort', () => {
                    reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
                });
            });
        });
        await (0, vitest_1.expect)((0, hmrcMtd_1.getObligations)(liveCfg, { from: 'a', to: 'b' }, ctx, { timeoutMs: 5 })).rejects.toThrow(/timed out|aborted/i);
    });
});
//# sourceMappingURL=hmrcMtd.spec.js.map