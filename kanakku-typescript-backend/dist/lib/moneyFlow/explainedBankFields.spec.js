"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const explainedBankFields_1 = require("./explainedBankFields");
(0, vitest_1.describe)('explainedBankFields', () => {
    (0, vitest_1.it)('always returns explainStatus EXPLAINED', () => {
        const out = (0, explainedBankFields_1.explainedBankFields)({ posted: true });
        (0, vitest_1.expect)(out.explainStatus).toBe('EXPLAINED');
    });
    (0, vitest_1.it)('mirrors isReconciled from posted=true', () => {
        const out = (0, explainedBankFields_1.explainedBankFields)({ posted: true });
        (0, vitest_1.expect)(out.isReconciled).toBe(true);
    });
    (0, vitest_1.it)('mirrors isReconciled from posted=false', () => {
        const out = (0, explainedBankFields_1.explainedBankFields)({ posted: false });
        (0, vitest_1.expect)(out.isReconciled).toBe(false);
    });
    (0, vitest_1.it)('passes the posted-source pointer through', () => {
        const out = (0, explainedBankFields_1.explainedBankFields)({
            posted: true,
            postedSourceType: 'INVOICE_PAYMENT',
            postedSourceId: 'pmt-123',
        });
        (0, vitest_1.expect)(out.postedSourceType).toBe('INVOICE_PAYMENT');
        (0, vitest_1.expect)(out.postedSourceId).toBe('pmt-123');
    });
    (0, vitest_1.it)('passes the approver through', () => {
        const when = new Date('2026-06-25T10:00:00.000Z');
        const out = (0, explainedBankFields_1.explainedBankFields)({
            posted: true,
            approvedById: 'user-9',
            approvedAt: when,
        });
        (0, vitest_1.expect)(out.approvedById).toBe('user-9');
        (0, vitest_1.expect)(out.approvedAt).toBe(when);
    });
    (0, vitest_1.it)('defaults missing pointers/approver to null', () => {
        const out = (0, explainedBankFields_1.explainedBankFields)({ posted: true });
        (0, vitest_1.expect)(out.postedSourceType).toBeNull();
        (0, vitest_1.expect)(out.postedSourceId).toBeNull();
        (0, vitest_1.expect)(out.approvedById).toBeNull();
        (0, vitest_1.expect)(out.approvedAt).toBeNull();
    });
});
//# sourceMappingURL=explainedBankFields.spec.js.map