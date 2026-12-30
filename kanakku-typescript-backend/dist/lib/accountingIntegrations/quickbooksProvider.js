"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.quickbooksProvider = exports.QuickBooksProvider = void 0;
class QuickBooksProvider {
    kind = 'QUICKBOOKS';
    buildOAuthUrl(state, config) {
        const clientId = config.clientId ?? '<QB_CLIENT_ID>';
        const redirectUri = config.redirectUri ?? 'http://localhost:8080/api/admin/accounting-integrations/quickbooks/callback';
        const scope = 'com.intuit.quickbooks.accounting';
        return `https://appcenter.intuit.com/connect/oauth2?client_id=${encodeURIComponent(clientId)}&redirect_uri=${encodeURIComponent(redirectUri)}&response_type=code&scope=${encodeURIComponent(scope)}&state=${encodeURIComponent(state)}`;
    }
    async exchangeCode(_code, _config) {
        return { accessToken: 'stub_qb_access', refreshToken: 'stub_qb_refresh', tenantId: 'stub-realm' };
    }
    async syncInvoices(_config) {
        return { pushed: 0, pulled: 0 };
    }
}
exports.QuickBooksProvider = QuickBooksProvider;
exports.quickbooksProvider = new QuickBooksProvider();
//# sourceMappingURL=quickbooksProvider.js.map