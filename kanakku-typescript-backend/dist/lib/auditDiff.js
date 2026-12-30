"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.REDACTED = void 0;
exports.computeDiff = computeDiff;
exports.redactChanges = redactChanges;
exports.REDACTED = '[REDACTED]';
const SENSITIVE = /pass(word)?|token|secret|api_?key|_key$|\botp\b|mfa|salt|hash/i;
function equal(a, b) {
    if (a === b)
        return true;
    if (a == null || b == null)
        return a === b;
    if (typeof a === 'object' || typeof b === 'object') {
        return JSON.stringify(a) === JSON.stringify(b);
    }
    return false;
}
function computeDiff(before, after) {
    const b = before ?? {};
    const a = after ?? {};
    const keys = new Set([...Object.keys(b), ...Object.keys(a)]);
    const changes = [];
    for (const field of keys) {
        if (!equal(b[field], a[field])) {
            changes.push({ field, old: b[field], new: a[field] });
        }
    }
    return changes;
}
function redactChanges(changes) {
    return changes.map((c) => SENSITIVE.test(c.field) ? { field: c.field, old: exports.REDACTED, new: exports.REDACTED } : c);
}
module.exports = { REDACTED: exports.REDACTED, computeDiff, redactChanges };
module.exports.REDACTED = exports.REDACTED;
module.exports.computeDiff = computeDiff;
module.exports.redactChanges = redactChanges;
//# sourceMappingURL=auditDiff.js.map