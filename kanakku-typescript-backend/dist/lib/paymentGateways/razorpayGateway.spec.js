"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const crypto_1 = require("crypto");
const vitest_1 = require("vitest");
const razorpayGateway_1 = require("./razorpayGateway");
const SECRET = 'test-webhook-secret-abc123';
function sign(body, secret = SECRET) {
    return (0, crypto_1.createHmac)('sha256', secret).update(body).digest('hex');
}
const VALID_BODY = JSON.stringify({
    event: 'payment.captured',
    payload: {
        payment: {
            entity: { id: 'pay_ABCDEF123456', order_id: 'order_XYZ789' },
        },
    },
});
const VALID_CONFIG = {
    keyId: 'rzp_test_key',
    keySecret: 'rzp_test_secret',
    webhookSecret: SECRET,
};
const VALID_HEADERS = { 'x-razorpay-signature': sign(VALID_BODY) };
(0, vitest_1.describe)('razorpayGateway.verifyWebhook', () => {
    (0, vitest_1.it)('accepts a valid signature and returns a WebhookEvent', () => {
        const result = razorpayGateway_1.razorpayGateway.verifyWebhook(VALID_HEADERS, VALID_BODY, VALID_CONFIG);
        (0, vitest_1.expect)(result).not.toBeNull();
        (0, vitest_1.expect)(result.type).toBe('payment.captured');
        (0, vitest_1.expect)(result.paymentId).toBe('pay_ABCDEF123456');
        (0, vitest_1.expect)(result.orderId).toBe('order_XYZ789');
    });
    (0, vitest_1.it)('rejects a tampered body (signature mismatch)', () => {
        const tamperedBody = VALID_BODY.replace('payment.captured', 'payment.failed');
        const result = razorpayGateway_1.razorpayGateway.verifyWebhook(VALID_HEADERS, tamperedBody, VALID_CONFIG);
        (0, vitest_1.expect)(result).toBeNull();
    });
    (0, vitest_1.it)('rejects when the wrong webhook secret is used', () => {
        const wrongSecretConfig = { ...VALID_CONFIG, webhookSecret: 'completely-wrong-secret' };
        const result = razorpayGateway_1.razorpayGateway.verifyWebhook(VALID_HEADERS, VALID_BODY, wrongSecretConfig);
        (0, vitest_1.expect)(result).toBeNull();
    });
    (0, vitest_1.it)('rejects when the signature header is missing', () => {
        const result = razorpayGateway_1.razorpayGateway.verifyWebhook({}, VALID_BODY, VALID_CONFIG);
        (0, vitest_1.expect)(result).toBeNull();
    });
    (0, vitest_1.it)('rejects when no webhookSecret is configured', () => {
        const noSecretConfig = { keyId: 'rzp_test_key', keySecret: 'rzp_test_secret' };
        const result = razorpayGateway_1.razorpayGateway.verifyWebhook(VALID_HEADERS, VALID_BODY, noSecretConfig);
        (0, vitest_1.expect)(result).toBeNull();
    });
});
//# sourceMappingURL=razorpayGateway.spec.js.map