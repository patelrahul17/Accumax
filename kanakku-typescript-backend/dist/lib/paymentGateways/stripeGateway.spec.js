"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const stripe_1 = __importDefault(require("stripe"));
const vitest_1 = require("vitest");
const stripeGateway_1 = require("./stripeGateway");
const STRIPE_SECRET_KEY = 'sk_test_aaaabbbbccccddddeeeeffffgggghhhh';
const WEBHOOK_SECRET = 'whsec_testsecret1234567890abcdef';
const RAW_BODY = JSON.stringify({
    id: 'evt_test_001',
    type: 'checkout.session.completed',
    data: { object: { id: 'cs_test_001', payment_intent: 'pi_test_001' } },
});
function buildSignedHeader(body, secret) {
    const stripe = new stripe_1.default(STRIPE_SECRET_KEY);
    return stripe.webhooks.generateTestHeaderString({ payload: body, secret });
}
const VALID_CONFIG = {
    secretKey: STRIPE_SECRET_KEY,
    webhookSecret: WEBHOOK_SECRET,
};
(0, vitest_1.describe)('stripeGateway.verifyWebhook', () => {
    (0, vitest_1.it)('accepts a valid signed webhook and returns a WebhookEvent', () => {
        const sig = buildSignedHeader(RAW_BODY, WEBHOOK_SECRET);
        const result = stripeGateway_1.stripeGateway.verifyWebhook({ 'stripe-signature': sig }, RAW_BODY, VALID_CONFIG);
        (0, vitest_1.expect)(result).not.toBeNull();
        (0, vitest_1.expect)(result.type).toBe('checkout.session.completed');
    });
    (0, vitest_1.it)('rejects a webhook with a tampered signature', () => {
        const wrongSig = buildSignedHeader(RAW_BODY, 'whsec_wrongsecretxxxxxxxxxxxxxxxx');
        const result = stripeGateway_1.stripeGateway.verifyWebhook({ 'stripe-signature': wrongSig }, RAW_BODY, VALID_CONFIG);
        (0, vitest_1.expect)(result).toBeNull();
    });
});
//# sourceMappingURL=stripeGateway.spec.js.map