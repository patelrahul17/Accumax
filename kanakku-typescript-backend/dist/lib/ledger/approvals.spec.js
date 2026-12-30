"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const approvals_1 = require("./approvals");
(0, vitest_1.describe)('initialApprovalStatus', () => {
    (0, vitest_1.it)('returns PENDING when approvals are enabled', () => {
        (0, vitest_1.expect)((0, approvals_1.initialApprovalStatus)(true)).toBe('PENDING');
    });
    (0, vitest_1.it)('returns NOT_REQUIRED when approvals are disabled', () => {
        (0, vitest_1.expect)((0, approvals_1.initialApprovalStatus)(false)).toBe('NOT_REQUIRED');
    });
});
(0, vitest_1.describe)('shouldPostOnCreate', () => {
    (0, vitest_1.it)('returns true (post immediately) when approvals disabled', () => {
        (0, vitest_1.expect)((0, approvals_1.shouldPostOnCreate)(false)).toBe(true);
    });
    (0, vitest_1.it)('returns false (defer) when approvals enabled', () => {
        (0, vitest_1.expect)((0, approvals_1.shouldPostOnCreate)(true)).toBe(false);
    });
});
//# sourceMappingURL=approvals.spec.js.map