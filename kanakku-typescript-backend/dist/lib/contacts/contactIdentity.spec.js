"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const contactIdentity_1 = require("./contactIdentity");
(0, vitest_1.describe)('resolveDisplayName', () => {
    (0, vitest_1.it)('prefers organisation', () => {
        (0, vitest_1.expect)((0, contactIdentity_1.resolveDisplayName)({ organisation: 'Dreams Technologies', firstName: 'Vijaya', lastName: 'Kumar' })).toBe('Dreams Technologies');
    });
    (0, vitest_1.it)('falls back to person name', () => {
        (0, vitest_1.expect)((0, contactIdentity_1.resolveDisplayName)({ firstName: 'Vijaya', lastName: 'Kumar' })).toBe('Vijaya Kumar');
    });
    (0, vitest_1.it)('empty when nothing', () => {
        (0, vitest_1.expect)((0, contactIdentity_1.resolveDisplayName)({})).toBe('');
    });
});
(0, vitest_1.describe)('validateContactIdentity', () => {
    (0, vitest_1.it)('accepts organisation only', () => {
        (0, vitest_1.expect)((0, contactIdentity_1.validateContactIdentity)({ organisation: 'Acme' })).toEqual({ ok: true });
    });
    (0, vitest_1.it)('accepts full person name only', () => {
        (0, vitest_1.expect)((0, contactIdentity_1.validateContactIdentity)({ firstName: 'A', lastName: 'B' })).toEqual({ ok: true });
    });
    (0, vitest_1.it)('rejects first-name only with no org', () => {
        (0, vitest_1.expect)((0, contactIdentity_1.validateContactIdentity)({ firstName: 'A' })).toEqual({ ok: false, error: 'A contact needs an organisation, or both a first and last name.' });
    });
    (0, vitest_1.it)('rejects empty', () => {
        (0, vitest_1.expect)((0, contactIdentity_1.validateContactIdentity)({})).toEqual({ ok: false, error: 'A contact needs an organisation, or both a first and last name.' });
    });
});
//# sourceMappingURL=contactIdentity.spec.js.map