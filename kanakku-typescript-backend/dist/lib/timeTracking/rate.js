"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.resolveEntryRate = resolveEntryRate;
function resolveEntryRate({ memberRate, projectRate }) {
    return memberRate ?? projectRate ?? 0;
}
//# sourceMappingURL=rate.js.map