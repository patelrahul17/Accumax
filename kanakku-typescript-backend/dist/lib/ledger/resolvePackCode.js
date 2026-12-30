"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.resolvePackCode = resolvePackCode;
const packs_1 = require("./packs");
const euVat_1 = require("../euVat");
function resolvePackCode(iso2) {
    const c = (iso2 || '').toUpperCase();
    if (c === 'UK')
        return 'GB';
    if ((0, euVat_1.isEuMember)(c))
        return 'EU';
    return packs_1.COUNTRY_CODES.includes(c) ? c : 'GB';
}
//# sourceMappingURL=resolvePackCode.js.map