"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const emailSecret_1 = require("./emailSecret");
(0, vitest_1.describe)('emailSecret', () => {
    (0, vitest_1.beforeAll)(() => {
        process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret';
    });
    (0, vitest_1.it)('round-trips a secret through encrypt/decrypt', () => {
        const plain = 'imic moje iovx fyny';
        const enc = (0, emailSecret_1.encryptSecret)(plain);
        (0, vitest_1.expect)(enc.startsWith('enc::')).toBe(true);
        (0, vitest_1.expect)(enc).not.toContain(plain);
        (0, vitest_1.expect)((0, emailSecret_1.decryptSecret)(enc)).toBe(plain);
    });
    (0, vitest_1.it)('produces a different ciphertext each time (random IV)', () => {
        (0, vitest_1.expect)((0, emailSecret_1.encryptSecret)('same')).not.toBe((0, emailSecret_1.encryptSecret)('same'));
    });
    (0, vitest_1.it)('passes through legacy plaintext (no marker) unchanged', () => {
        (0, vitest_1.expect)((0, emailSecret_1.decryptSecret)('legacy-plaintext-password')).toBe('legacy-plaintext-password');
        (0, vitest_1.expect)((0, emailSecret_1.isEncrypted)('legacy-plaintext-password')).toBe(false);
    });
    (0, vitest_1.it)('returns empty string for null/empty', () => {
        (0, vitest_1.expect)((0, emailSecret_1.decryptSecret)(null)).toBe('');
        (0, vitest_1.expect)((0, emailSecret_1.decryptSecret)(undefined)).toBe('');
        (0, vitest_1.expect)((0, emailSecret_1.decryptSecret)('')).toBe('');
    });
});
//# sourceMappingURL=emailSecret.spec.js.map