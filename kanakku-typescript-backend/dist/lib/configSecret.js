"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.WHATSAPP_SECRET_KEYS = exports.ACCOUNTING_SECRET_KEYS = exports.GATEWAY_SECRET_KEYS = void 0;
exports.gatewaySecretKeys = gatewaySecretKeys;
exports.encryptConfigSecrets = encryptConfigSecrets;
exports.decryptConfigSecrets = decryptConfigSecrets;
exports.mergeAndEncryptConfig = mergeAndEncryptConfig;
exports.maskConfig = maskConfig;
const emailSecret_1 = require("./emailSecret");
exports.GATEWAY_SECRET_KEYS = {
    RAZORPAY: ['keySecret', 'webhookSecret'],
    STRIPE: ['secretKey', 'webhookSecret'],
    OFFLINE: [],
};
exports.ACCOUNTING_SECRET_KEYS = ['accessToken', 'refreshToken'];
exports.WHATSAPP_SECRET_KEYS = [
    'authToken',
    'accessToken',
    'apiKey',
    'apiSecret',
    'token',
];
function gatewaySecretKeys(kind) {
    return exports.GATEWAY_SECRET_KEYS[kind] ?? [];
}
function asObject(config) {
    return config && typeof config === 'object' && !Array.isArray(config)
        ? { ...config }
        : {};
}
function capitalize(s) {
    return s.length ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}
function encryptConfigSecrets(config, secretKeys) {
    const out = asObject(config);
    for (const key of secretKeys) {
        const v = out[key];
        if (typeof v === 'string' && v !== '' && !(0, emailSecret_1.isEncrypted)(v)) {
            out[key] = (0, emailSecret_1.encryptSecret)(v);
        }
    }
    return out;
}
function decryptConfigSecrets(config, secretKeys) {
    const out = asObject(config);
    for (const key of secretKeys) {
        const v = out[key];
        if (typeof v === 'string' && v !== '') {
            out[key] = (0, emailSecret_1.decryptSecret)(v);
        }
    }
    return out;
}
function mergeAndEncryptConfig(incoming, stored, secretKeys) {
    const incomingObj = asObject(incoming);
    const storedObj = asObject(stored);
    const secretSet = new Set(secretKeys);
    const out = {};
    for (const [k, v] of Object.entries(incomingObj)) {
        if (!secretSet.has(k))
            out[k] = v;
    }
    for (const key of secretKeys) {
        const incomingVal = incomingObj[key];
        if (typeof incomingVal === 'string' && incomingVal.trim() !== '') {
            out[key] = (0, emailSecret_1.isEncrypted)(incomingVal) ? incomingVal : (0, emailSecret_1.encryptSecret)(incomingVal);
        }
        else if (storedObj[key] !== undefined) {
            out[key] = storedObj[key];
        }
    }
    return out;
}
function maskConfig(config, secretKeys) {
    const obj = asObject(config);
    const secretSet = new Set(secretKeys);
    const out = {};
    for (const [k, v] of Object.entries(obj)) {
        if (!secretSet.has(k))
            out[k] = v;
    }
    for (const key of secretKeys) {
        const v = obj[key];
        out[`has${capitalize(key)}`] = typeof v === 'string' && v !== '';
    }
    return out;
}
//# sourceMappingURL=configSecret.js.map