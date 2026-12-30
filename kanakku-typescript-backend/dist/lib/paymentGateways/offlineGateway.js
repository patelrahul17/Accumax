"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.offlineGateway = exports.OfflineGateway = void 0;
const crypto_1 = require("crypto");
class OfflineGateway {
    kind = 'OFFLINE';
    async createOrder(_input) {
        return {
            gatewayOrderId: `offline_${(0, crypto_1.randomBytes)(8).toString('hex')}`,
            metadata: { mode: 'offline' },
        };
    }
    verifyPayment(_) {
        return true;
    }
    verifyWebhook(_, __, ___) {
        return null;
    }
    async refund(_input) {
        return {
            gatewayRefundId: `offline_refund_${(0, crypto_1.randomBytes)(8).toString('hex')}`,
            status: 'CAPTURED',
        };
    }
}
exports.OfflineGateway = OfflineGateway;
exports.offlineGateway = new OfflineGateway();
//# sourceMappingURL=offlineGateway.js.map