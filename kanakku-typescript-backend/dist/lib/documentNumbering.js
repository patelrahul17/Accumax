"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MAX_NUMBER_RETRIES = void 0;
exports.nextDocumentNumber = nextDocumentNumber;
exports.isNumberFieldConflict = isNumberFieldConflict;
exports.withDocumentNumberRetry = withDocumentNumberRetry;
exports.handleNumberConflict = handleNumberConflict;
exports.MAX_NUMBER_RETRIES = 3;
function extractTrailingNumber(value) {
    if (typeof value !== 'string')
        return 0;
    const match = value.match(/\d+$/);
    return match ? parseInt(match[0], 10) : 0;
}
async function nextDocumentNumber(options) {
    const { model, field, prefix, width = 6, tenantWhere } = options;
    const last = await model.findFirst({
        where: { [field]: { not: null }, ...tenantWhere },
        orderBy: { createdAt: 'desc' },
        select: { [field]: true },
    });
    const candidate = `${prefix}${String(extractTrailingNumber(last?.[field]) + 1).padStart(width, '0')}`;
    const clash = await model.findFirst({
        where: { [field]: candidate },
        select: { id: true },
    });
    if (!clash)
        return candidate;
    const globalLast = await model.findFirst({
        where: { [field]: { not: null } },
        orderBy: { [field]: 'desc' },
        select: { [field]: true },
    });
    const globalNumber = extractTrailingNumber(globalLast?.[field]);
    return `${prefix}${String(globalNumber + 1).padStart(width, '0')}`;
}
function isNumberFieldConflict(err, field) {
    if (!err || typeof err !== 'object' || err.code !== 'P2002')
        return false;
    const target = err.meta?.target;
    if (Array.isArray(target)) {
        return target.some((t) => typeof t === 'string' && t.toLowerCase().includes(field.toLowerCase()));
    }
    if (typeof target === 'string')
        return target.toLowerCase().includes(field.toLowerCase());
    return true;
}
async function withDocumentNumberRetry(field, attempt, maxAttempts = exports.MAX_NUMBER_RETRIES) {
    let lastErr;
    for (let i = 0; i < maxAttempts; i++) {
        try {
            return await attempt();
        }
        catch (err) {
            lastErr = err;
            if (!isNumberFieldConflict(err, field) || i === maxAttempts - 1)
                throw err;
        }
    }
    throw lastErr;
}
function handleNumberConflict(res, err, field) {
    if (isNumberFieldConflict(err, field)) {
        res.status(409).json({
            success: false,
            message: 'Could not allocate a unique document number — please retry.',
        });
        return true;
    }
    return false;
}
//# sourceMappingURL=documentNumbering.js.map