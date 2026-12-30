"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.UnauthorizedError = void 0;
exports.requireUserId = requireUserId;
exports.requireActingUserId = requireActingUserId;
exports.tenantScope = tenantScope;
class UnauthorizedError extends Error {
    status = 401;
    constructor(message = 'Not authorized') {
        super(message);
        this.name = 'UnauthorizedError';
    }
}
exports.UnauthorizedError = UnauthorizedError;
function requireUserId(req) {
    const tenantId = req.tenantId;
    if (tenantId && typeof tenantId === 'string') {
        return tenantId;
    }
    return requireActingUserId(req);
}
function requireActingUserId(req) {
    const userId = req.user;
    if (!userId || typeof userId !== 'string') {
        throw new UnauthorizedError();
    }
    return userId;
}
function tenantScope(req) {
    return { userId: requireUserId(req), isDeleted: false };
}
//# sourceMappingURL=tenantScope.js.map