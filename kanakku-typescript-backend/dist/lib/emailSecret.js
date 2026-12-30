"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.isEncrypted = isEncrypted;
exports.encryptSecret = encryptSecret;
exports.decryptSecret = decryptSecret;
const aiCrypto_1 = require("./aiCrypto");
const PREFIX = 'enc::';
function isEncrypted(value) {
    return typeof value === 'string' && value.startsWith(PREFIX);
}
function encryptSecret(plaintext) {
    return PREFIX + (0, aiCrypto_1.encrypt)(plaintext);
}
function decryptSecret(stored) {
    if (!stored)
        return '';
    if (isEncrypted(stored))
        return (0, aiCrypto_1.decrypt)(stored.slice(PREFIX.length));
    return stored;
}
module.exports = { isEncrypted, encryptSecret, decryptSecret };
module.exports.isEncrypted = isEncrypted;
module.exports.encryptSecret = encryptSecret;
module.exports.decryptSecret = decryptSecret;
//# sourceMappingURL=emailSecret.js.map