"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const contactController_1 = require("./contactController");
(0, vitest_1.describe)('validateContactBody', () => {
    (0, vitest_1.it)('rejects when no identity', () => {
        (0, vitest_1.expect)((0, contactController_1.validateContactBody)({})).toEqual({ ok: false, errors: { identity: 'A contact needs an organisation, or both a first and last name.' } });
    });
    (0, vitest_1.it)('accepts organisation only', () => {
        (0, vitest_1.expect)((0, contactController_1.validateContactBody)({ organisation: 'Acme' })).toEqual({ ok: true });
    });
    (0, vitest_1.it)('rejects negative payment term', () => {
        (0, vitest_1.expect)((0, contactController_1.validateContactBody)({ organisation: 'Acme', defaultPaymentTermDays: -1 })).toEqual({ ok: false, errors: { defaultPaymentTermDays: 'Payment term must be zero or more days.' } });
    });
});
//# sourceMappingURL=contactController.spec.js.map