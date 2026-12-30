"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.resolveDisplayName = resolveDisplayName;
exports.validateContactIdentity = validateContactIdentity;
const has = (v) => !!v && v.trim().length > 0;
function resolveDisplayName(c) {
    if (has(c.organisation))
        return c.organisation.trim();
    const person = [c.firstName, c.lastName].filter(has).map((s) => s.trim()).join(' ');
    return person;
}
function validateContactIdentity(c) {
    if (has(c.organisation) || (has(c.firstName) && has(c.lastName)))
        return { ok: true };
    return { ok: false, error: 'A contact needs an organisation, or both a first and last name.' };
}
//# sourceMappingURL=contactIdentity.js.map