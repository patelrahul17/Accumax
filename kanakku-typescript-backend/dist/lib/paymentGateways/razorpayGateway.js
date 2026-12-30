"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.razorpayGateway = exports.RazorpayGateway = void 0;
const razorpay_1 = __importDefault(require("razorpay"));
const crypto_1 = require("crypto");
function asConfig(c) {
    const obj = (c ?? {});
    return {
        keyId: obj.keyId ?? '',
        keySecret: obj.keySecret ?? '',
        webhookSecret: obj.webhookSecret ?? undefined,
    };
}
class RazorpayGateway {
    kind = 'RAZORPAY';
    client(config) {
        if (!config.keyId || !config.keySecret)
            throw new Error('Razorpay keyId + keySecret required');
        return new razorpay_1.default({ key_id: config.keyId, key_secret: config.keySecret });
    }
    async createOrder(input) {
        const cfg = asConfig(input.config);
        const rp = this.client(cfg);
        const order = await rp.orders.create({
            amount: Math.round(input.amount * 100),
            currency: input.currency || 'INR',
            receipt: input.receipt ?? `inv_${Date.now()}`,
            notes: input.notes,
        });
        return {
            gatewayOrderId: order.id,
            metadata: { keyId: cfg.keyId, currency: order.currency, amount: order.amount },
        };
    }
    verifyPayment(input) {
        const cfg = asConfig(input.config);
        if (!cfg.keySecret)
            return false;
        const expected = (0, crypto_1.createHmac)('sha256', cfg.keySecret)
            .update(`${input.gatewayOrderId}|${input.gatewayPaymentId}`)
            .digest('hex');
        return expected === input.gatewaySignature;
    }
    verifyWebhook(headers, rawBody, config) {
        const cfg = asConfig(config);
        if (!cfg.webhookSecret)
            return null;
        const signature = headers['x-razorpay-signature'] ?? headers['X-Razorpay-Signature'];
        if (!signature)
            return null;
        const expected = (0, crypto_1.createHmac)('sha256', cfg.webhookSecret).update(rawBody).digest('hex');
        if (expected !== signature)
            return null;
        try {
            const parsed = JSON.parse(rawBody);
            const paymentEntity = parsed.payload?.payment?.entity;
            const refundEntity = parsed.payload?.refund?.entity;
            return {
                type: parsed.event,
                paymentId: paymentEntity?.id,
                orderId: paymentEntity?.order_id,
                refundId: refundEntity?.id,
                raw: parsed,
            };
        }
        catch {
            return null;
        }
    }
    async refund(input) {
        const cfg = asConfig(input.config);
        const rp = this.client(cfg);
        const refund = await rp.payments.refund(input.gatewayPaymentId, {
            amount: Math.round(input.amount * 100),
            notes: input.reason ? { reason: input.reason } : undefined,
        });
        return {
            gatewayRefundId: refund.id,
            status: refund.status === 'processed' ? 'CAPTURED' : refund.status === 'failed' ? 'FAILED' : 'PENDING',
        };
    }
}
exports.RazorpayGateway = RazorpayGateway;
exports.razorpayGateway = new RazorpayGateway();
//# sourceMappingURL=razorpayGateway.js.map