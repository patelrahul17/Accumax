"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.generateToken = generateToken;
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const JWT_EXPIRES_IN = '7d';
function generateToken(userId, tenantId) {
    const secret = process.env.JWT_SECRET;
    if (!secret) {
        throw new Error('JWT_SECRET is not set in the environment.');
    }
    return jsonwebtoken_1.default.sign({ id: userId, tenantId: tenantId ?? userId }, secret, { expiresIn: JWT_EXPIRES_IN });
}
//# sourceMappingURL=generateToken.js.map