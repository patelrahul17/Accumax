"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.stripeGateway = exports.StripeGateway = void 0;
const stripe_1 = __importDefault(require("stripe"));
function asConfig(c) {
    const obj = (c ?? {});
    return {
        secretKey: obj.secretKey ?? '',
        publishableKey: obj.publishableKey ?? undefined,
        webhookSecret: obj.webhookSecret ?? undefined,
        successUrl: obj.successUrl ?? undefined,
        cancelUrl: obj.cancelUrl ?? undefined,
    };
}
class StripeGateway {
    kind = 'STRIPE';
    client(config) {
        if (!config.secretKey)
            throw new Error('Stripe secretKey required');
        return new stripe_1.default(config.secretKey);
    }
    async createOrder(input) {
        const cfg = asConfig(input.config);
        const stripe = this.client(cfg);
        const successUrl = cfg.successUrl ?? `${process.env.BASE_URL ?? 'http://localhost:8080'}/admin/invoices`;
        const cancelUrl = cfg.cancelUrl ?? `${process.env.BASE_URL ?? 'http://localhost:8080'}/admin/invoices`;
        const session = await stripe.checkout.sessions.create({
            mode: 'payment',
            payment_method_types: ['card'],
            line_items: [
                {
                    price_data: {
                        currency: (input.currency || 'usd').toLowerCase(),
                        product_data: { name: input.receipt ?? 'Invoice payment' },
                        unit_amount: Math.round(input.amount * 100),
                    },
                    quantity: 1,
                },
            ],
            metadata: input.notes ?? {},
            success_url: successUrl,
            cancel_url: cancelUrl,
        });
        return {
            gatewayOrderId: session.id,
            metadata: {
                publishableKey: cfg.publishableKey ?? '',
                sessionUrl: session.url ?? '',
                currency: input.currency,
                amount: input.amount,
            },
        };
    }
    verifyPayment(_) {
        return true;
    }
    verifyWebhook(headers, rawBody, config) {
        const cfg = asConfig(config);
        if (!cfg.webhookSecret)
            return null;
        const signature = headers['stripe-signature'];
        if (!signature)
            return null;
        try {
            const stripe = this.client(cfg);
            const event = stripe.webhooks.constructEvent(rawBody, signature, cfg.webhookSecret);
            const obj = event.data.object;
            return {
                type: event.type,
                paymentId: obj.payment_intent ?? obj.id,
                orderId: obj.id,
                refundId: obj.id,
                raw: event,
            };
        }
        catch {
            return null;
        }
    }
    async refund(input) {
        const cfg = asConfig(input.config);
        const stripe = this.client(cfg);
        const refund = await stripe.refunds.create({
            payment_intent: input.gatewayPaymentId,
            amount: Math.round(input.amount * 100),
            reason: input.reason,
        });
        return {
            gatewayRefundId: refund.id,
            status: refund.status === 'succeeded' ? 'CAPTURED' : refund.status === 'failed' ? 'FAILED' : 'PENDING',
        };
    }
}
exports.StripeGateway = StripeGateway;
exports.stripeGateway = new StripeGateway();
//# sourceMappingURL=stripeGateway.js.map