"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.encrypt = encrypt;
exports.decrypt = decrypt;
exports.maskApiKey = maskApiKey;
const crypto_1 = __importDefault(require("crypto"));
const IV_LEN = 12;
const TAG_LEN = 16;
const KEY_LEN = 32;
const ALGO = 'aes-256-gcm';
let warnedFallback = false;
function loadKey() {
    const hex = process.env.AI_ENCRYPTION_KEY;
    if (hex && /^[0-9a-fA-F]{64}$/.test(hex)) {
        return Buffer.from(hex, 'hex');
    }
    const jwt = process.env.JWT_SECRET;
    if (!jwt) {
        throw new Error('aiCrypto: AI_ENCRYPTION_KEY and JWT_SECRET both unset; cannot encrypt');
    }
    if (!warnedFallback) {
        console.warn('[aiCrypto] AI_ENCRYPTION_KEY not set or not 32-byte hex; deriving key from JWT_SECRET. ' +
            'Set AI_ENCRYPTION_KEY=$(openssl rand -hex 32) in production to keep encrypted keys ' +
            'recoverable across JWT_SECRET rotations.');
        warnedFallback = true;
    }
    return crypto_1.default.createHash('sha256').update(jwt).digest();
}
function encrypt(plaintext) {
    if (typeof plaintext !== 'string') {
        throw new TypeError('aiCrypto.encrypt: plaintext must be a string');
    }
    const key = loadKey();
    if (key.length !== KEY_LEN) {
        throw new Error(`aiCrypto: derived key must be ${KEY_LEN} bytes`);
    }
    const iv = crypto_1.default.randomBytes(IV_LEN);
    const cipher = crypto_1.default.createCipheriv(ALGO, key, iv);
    const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return Buffer.concat([iv, tag, ciphertext]).toString('base64');
}
function decrypt(envelope) {
    if (typeof envelope !== 'string' || envelope.length === 0) {
        throw new Error('aiCrypto.decrypt: envelope must be a non-empty string');
    }
    let buf;
    try {
        buf = Buffer.from(envelope, 'base64');
    }
    catch {
        throw new Error('aiCrypto.decrypt: envelope is not valid base64');
    }
    if (buf.length < IV_LEN + TAG_LEN + 1) {
        throw new Error('aiCrypto.decrypt: envelope too short');
    }
    const iv = buf.subarray(0, IV_LEN);
    const tag = buf.subarray(IV_LEN, IV_LEN + TAG_LEN);
    const ciphertext = buf.subarray(IV_LEN + TAG_LEN);
    const key = loadKey();
    const decipher = crypto_1.default.createDecipheriv(ALGO, key, iv);
    decipher.setAuthTag(tag);
    const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return plaintext.toString('utf8');
}
function maskApiKey(key) {
    const tail = (key || '').slice(-4);
    return `sk-...${tail}`;
}
//# sourceMappingURL=aiCrypto.js.map