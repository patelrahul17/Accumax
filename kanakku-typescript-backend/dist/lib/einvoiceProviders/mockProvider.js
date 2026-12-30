"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.mockEInvoiceProvider = exports.MockEInvoiceProvider = void 0;
const crypto_1 = require("crypto");
class MockEInvoiceProvider {
    name = 'mock';
    async generate(payload, _config) {
        const irn = (0, crypto_1.randomBytes)(32).toString('hex');
        const ackNo = String(Math.floor(Math.random() * 1e15)).padStart(15, '0');
        return {
            irn,
            ackNo,
            ackDate: new Date(),
            signedInvoice: `MOCK_SIGNED_INV_${payload.invoiceNumber}`,
            signedQRCode: `MOCK_QR_${irn.slice(0, 16)}`,
            metadata: { provider: 'mock', payloadInvoiceNumber: payload.invoiceNumber },
        };
    }
    async cancel(_irn, _reason, _config) {
        return { cancelledAt: new Date() };
    }
    async getStatus(_irn, _config) {
        return { status: 'GENERATED' };
    }
}
exports.MockEInvoiceProvider = MockEInvoiceProvider;
exports.mockEInvoiceProvider = new MockEInvoiceProvider();
//# sourceMappingURL=mockProvider.js.map