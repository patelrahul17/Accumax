"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.xeroProvider = exports.XeroProvider = void 0;
class XeroProvider {
    kind = 'XERO';
    buildOAuthUrl(state, config) {
        const clientId = config.clientId ?? '<XERO_CLIENT_ID>';
        const redirectUri = config.redirectUri ?? 'http://localhost:8080/api/admin/accounting-integrations/xero/callback';
        const scope = 'offline_access accounting.transactions accounting.contacts';
        return `https://login.xero.com/identity/connect/authorize?response_type=code&client_id=${encodeURIComponent(clientId)}&redirect_uri=${encodeURIComponent(redirectUri)}&scope=${encodeURIComponent(scope)}&state=${encodeURIComponent(state)}`;
    }
    async exchangeCode(_code, _config) {
        return { accessToken: 'stub_access_token', refreshToken: 'stub_refresh_token', tenantId: 'stub-tenant' };
    }
    async syncInvoices(_config) {
        return { pushed: 0, pulled: 0 };
    }
}
exports.XeroProvider = XeroProvider;
exports.xeroProvider = new XeroProvider();
//# sourceMappingURL=xeroProvider.js.map