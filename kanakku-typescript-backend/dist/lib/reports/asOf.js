"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.parseAsOf = parseAsOf;
function parseAsOf(value) {
    const base = value ? new Date(String(value)) : new Date();
    const d = Number.isNaN(base.getTime()) ? new Date() : base;
    return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 23, 59, 59, 999));
}
//# sourceMappingURL=asOf.js.map