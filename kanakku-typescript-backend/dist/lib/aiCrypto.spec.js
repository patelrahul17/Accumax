"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const aiCrypto_1 = require("./aiCrypto");
(0, vitest_1.describe)('aiCrypto', () => {
    let originalKey;
    let originalJwt;
    (0, vitest_1.beforeAll)(() => {
        originalKey = process.env.AI_ENCRYPTION_KEY;
        originalJwt = process.env.JWT_SECRET;
        process.env.AI_ENCRYPTION_KEY = '0'.repeat(64);
    });
    (0, vitest_1.afterAll)(() => {
        if (originalKey === undefined)
            delete process.env.AI_ENCRYPTION_KEY;
        else
            process.env.AI_ENCRYPTION_KEY = originalKey;
        if (originalJwt === undefined)
            delete process.env.JWT_SECRET;
        else
            process.env.JWT_SECRET = originalJwt;
    });
    (0, vitest_1.it)('round-trips an arbitrary string', () => {
        const plaintext = 'sk-ant-api03-abcdefghijklmnopqrstuvwxyz0123456789';
        const envelope = (0, aiCrypto_1.encrypt)(plaintext);
        (0, vitest_1.expect)(envelope).toBeTypeOf('string');
        (0, vitest_1.expect)(envelope).not.toBe(plaintext);
        (0, vitest_1.expect)(envelope.length).toBeGreaterThan(0);
        (0, vitest_1.expect)((0, aiCrypto_1.decrypt)(envelope)).toBe(plaintext);
    });
    (0, vitest_1.it)('produces a different ciphertext for repeated encrypts (random IV)', () => {
        const a = (0, aiCrypto_1.encrypt)('hello');
        const b = (0, aiCrypto_1.encrypt)('hello');
        (0, vitest_1.expect)(a).not.toBe(b);
        (0, vitest_1.expect)((0, aiCrypto_1.decrypt)(a)).toBe('hello');
        (0, vitest_1.expect)((0, aiCrypto_1.decrypt)(b)).toBe('hello');
    });
    (0, vitest_1.it)('throws when ciphertext is tampered with', () => {
        const envelope = (0, aiCrypto_1.encrypt)('important-secret');
        const buf = Buffer.from(envelope, 'base64');
        buf[buf.length - 1] = buf[buf.length - 1] ^ 0x01;
        const tampered = buf.toString('base64');
        (0, vitest_1.expect)(() => (0, aiCrypto_1.decrypt)(tampered)).toThrow();
    });
    (0, vitest_1.it)('throws when envelope is garbage', () => {
        (0, vitest_1.expect)(() => (0, aiCrypto_1.decrypt)('not-a-real-envelope')).toThrow();
    });
    (0, vitest_1.it)('falls back to JWT_SECRET-derived key when AI_ENCRYPTION_KEY is missing', () => {
        const savedKey = process.env.AI_ENCRYPTION_KEY;
        delete process.env.AI_ENCRYPTION_KEY;
        process.env.JWT_SECRET = 'fallback-jwt-secret';
        try {
            const envelope = (0, aiCrypto_1.encrypt)('payload');
            (0, vitest_1.expect)((0, aiCrypto_1.decrypt)(envelope)).toBe('payload');
        }
        finally {
            process.env.AI_ENCRYPTION_KEY = savedKey;
        }
    });
    (0, vitest_1.it)('maskApiKey returns sk-...XXXX format for normal keys', () => {
        (0, vitest_1.expect)((0, aiCrypto_1.maskApiKey)('sk-ant-api03-abcdef1234')).toBe('sk-...1234');
        (0, vitest_1.expect)((0, aiCrypto_1.maskApiKey)('sk-proj-9876543210xyz')).toBe('sk-...0xyz');
    });
    (0, vitest_1.it)('maskApiKey handles short keys gracefully', () => {
        (0, vitest_1.expect)((0, aiCrypto_1.maskApiKey)('ab')).toBe('sk-...ab');
        (0, vitest_1.expect)((0, aiCrypto_1.maskApiKey)('')).toBe('sk-...');
    });
});
//# sourceMappingURL=aiCrypto.spec.js.map