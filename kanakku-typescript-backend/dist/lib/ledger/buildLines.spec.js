"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const buildLines_1 = require("./buildLines");
const resolver = (role, accountId) => {
    if (accountId)
        return accountId;
    const map = { AR: 'acc-ar', SALES_REVENUE: 'acc-rev', OUTPUT_TAX: 'acc-tax' };
    const id = role ? map[role] : undefined;
    if (!id)
        throw new buildLines_1.LedgerError(`no account for role ${role}`);
    return id;
};
const base = {
    userId: 'u1', sourceType: 'Invoice', sourceId: 'inv1', event: 'issued',
    date: new Date('2026-06-06'), currencyCode: 'INR', instructions: [],
};
(0, vitest_1.describe)('buildLines', () => {
    (0, vitest_1.it)('builds balanced lines with base amounts (rate=1 default)', () => {
        const lines = (0, buildLines_1.buildLines)({
            ...base,
            instructions: [
                { roleKey: 'AR', side: 'debit', amount: '118.00' },
                { roleKey: 'SALES_REVENUE', side: 'credit', amount: '100.00' },
                { roleKey: 'OUTPUT_TAX', side: 'credit', amount: '18.00', taxRoleKey: 'OUTPUT_TAX' },
            ],
        }, resolver);
        (0, vitest_1.expect)(lines).toHaveLength(3);
        (0, vitest_1.expect)(lines[0]).toMatchObject({ accountId: 'acc-ar', debit: '118.0000', credit: '0.0000', baseDebit: '118.0000' });
        (0, vitest_1.expect)(lines[2]).toMatchObject({ accountId: 'acc-tax', credit: '18.0000', taxRoleKey: 'OUTPUT_TAX' });
    });
    (0, vitest_1.it)('applies exchange rate to base amounts', () => {
        const lines = (0, buildLines_1.buildLines)({
            ...base, currencyCode: 'USD', exchangeRate: '80',
            instructions: [
                { roleKey: 'AR', side: 'debit', amount: '10' },
                { roleKey: 'SALES_REVENUE', side: 'credit', amount: '10' },
            ],
        }, resolver);
        (0, vitest_1.expect)(lines[0].baseDebit).toBe('800.0000');
        (0, vitest_1.expect)(lines[1].baseCredit).toBe('800.0000');
    });
    (0, vitest_1.it)('throws when not balanced in base currency', () => {
        (0, vitest_1.expect)(() => (0, buildLines_1.buildLines)({
            ...base,
            instructions: [
                { roleKey: 'AR', side: 'debit', amount: '100' },
                { roleKey: 'SALES_REVENUE', side: 'credit', amount: '90' },
            ],
        }, resolver)).toThrow(buildLines_1.LedgerError);
    });
    (0, vitest_1.it)('throws when an instruction has neither roleKey nor accountId', () => {
        (0, vitest_1.expect)(() => (0, buildLines_1.buildLines)({
            ...base, instructions: [{ side: 'debit', amount: '1' }],
        }, resolver)).toThrow(buildLines_1.LedgerError);
    });
    (0, vitest_1.it)('throws when an instruction has both roleKey and accountId', () => {
        (0, vitest_1.expect)(() => (0, buildLines_1.buildLines)({
            ...base, instructions: [{ roleKey: 'AR', accountId: 'x', side: 'debit', amount: '1' }],
        }, resolver)).toThrow(buildLines_1.LedgerError);
    });
    (0, vitest_1.it)('rejects negative amounts', () => {
        (0, vitest_1.expect)(() => (0, buildLines_1.buildLines)({
            ...base, instructions: [{ roleKey: 'AR', side: 'debit', amount: '-1' }],
        }, resolver)).toThrow(buildLines_1.LedgerError);
    });
    (0, vitest_1.it)('normal line: base = amount × rate when no baseAmount override', () => {
        const lines = (0, buildLines_1.buildLines)({
            ...base, currencyCode: 'USD', exchangeRate: '83',
            instructions: [
                { roleKey: 'AR', side: 'debit', amount: '100' },
                { roleKey: 'SALES_REVENUE', side: 'credit', amount: '100' },
            ],
        }, resolver);
        (0, vitest_1.expect)(lines[0].baseDebit).toBe('8300.0000');
        (0, vitest_1.expect)(lines[0].exchangeRate).toBe('83.00000000');
    });
    (0, vitest_1.it)('line with baseAmount override uses it instead of amount×rate', () => {
        const lines = (0, buildLines_1.buildLines)({
            ...base, currencyCode: 'USD', exchangeRate: '83',
            instructions: [
                { roleKey: 'AR', side: 'debit', amount: '100', baseAmount: '8000' },
                { roleKey: 'SALES_REVENUE', side: 'credit', amount: '100', baseAmount: '8000' },
            ],
        }, resolver);
        (0, vitest_1.expect)(lines[0].baseDebit).toBe('8000.0000');
        (0, vitest_1.expect)(lines[0].exchangeRate).toBe('80.00000000');
    });
    (0, vitest_1.it)('entry that balances only via baseAmount override passes balance check', () => {
        (0, vitest_1.expect)(() => (0, buildLines_1.buildLines)({
            ...base, currencyCode: 'USD', exchangeRate: '83',
            instructions: [
                { roleKey: 'AR', side: 'debit', amount: '1000' },
                { roleKey: 'SALES_REVENUE', side: 'credit', amount: '1000', baseAmount: '80000' },
                { accountId: 'acc-fx', side: 'credit', amount: '0', baseAmount: '3000' },
            ],
        }, resolver)).not.toThrow();
    });
    (0, vitest_1.it)('unbalanced base (even with overrides) still throws', () => {
        (0, vitest_1.expect)(() => (0, buildLines_1.buildLines)({
            ...base, currencyCode: 'USD', exchangeRate: '83',
            instructions: [
                { roleKey: 'AR', side: 'debit', amount: '100', baseAmount: '8300' },
                { roleKey: 'SALES_REVENUE', side: 'credit', amount: '100', baseAmount: '7000' },
            ],
        }, resolver)).toThrow(buildLines_1.LedgerError);
    });
    (0, vitest_1.it)('allows amount=0 with positive baseAmount (FX adjustment leg)', () => {
        const lines = (0, buildLines_1.buildLines)({
            ...base, currencyCode: 'USD', exchangeRate: '83',
            instructions: [
                { roleKey: 'AR', side: 'debit', amount: '100' },
                { roleKey: 'SALES_REVENUE', side: 'credit', amount: '100', baseAmount: '8000' },
                { accountId: 'acc-fx', side: 'credit', amount: '0', baseAmount: '300' },
            ],
        }, resolver);
        (0, vitest_1.expect)(lines[2].credit).toBe('0.0000');
        (0, vitest_1.expect)(lines[2].baseCredit).toBe('300.0000');
        (0, vitest_1.expect)(lines[2].exchangeRate).toBe('83.00000000');
    });
    (0, vitest_1.it)('rejects negative baseAmount', () => {
        (0, vitest_1.expect)(() => (0, buildLines_1.buildLines)({
            ...base, instructions: [
                { roleKey: 'AR', side: 'debit', amount: '100', baseAmount: '-50' },
                { roleKey: 'SALES_REVENUE', side: 'credit', amount: '100' },
            ],
        }, resolver)).toThrow(buildLines_1.LedgerError);
    });
    (0, vitest_1.it)('absorbs a half-ulp base rounding residual on an FX invoice (rate 1.115, 3 legs)', () => {
        let lines;
        (0, vitest_1.expect)(() => {
            lines = (0, buildLines_1.buildLines)({
                ...base, currencyCode: 'USD', exchangeRate: '1.115',
                instructions: [
                    { roleKey: 'AR', side: 'debit', amount: '11.02' },
                    { roleKey: 'SALES_REVENUE', side: 'credit', amount: '10.01' },
                    { roleKey: 'OUTPUT_TAX', side: 'credit', amount: '1.01', taxRoleKey: 'OUTPUT_TAX' },
                ],
            }, resolver);
        }).not.toThrow();
        const dr = lines.reduce((s, l) => s + Number(l.baseDebit), 0);
        const cr = lines.reduce((s, l) => s + Number(l.baseCredit), 0);
        (0, vitest_1.expect)(dr.toFixed(4)).toBe(cr.toFixed(4));
        (0, vitest_1.expect)(lines[0].debit).toBe('11.0200');
        (0, vitest_1.expect)(lines[1].credit).toBe('10.0100');
        (0, vitest_1.expect)(lines[2].credit).toBe('1.0100');
    });
    (0, vitest_1.it)('still throws on a real (non-rounding) base imbalance with >2 legs', () => {
        (0, vitest_1.expect)(() => (0, buildLines_1.buildLines)({
            ...base, currencyCode: 'USD', exchangeRate: '1.115',
            instructions: [
                { roleKey: 'AR', side: 'debit', amount: '100' },
                { roleKey: 'SALES_REVENUE', side: 'credit', amount: '10' },
                { roleKey: 'OUTPUT_TAX', side: 'credit', amount: '1', taxRoleKey: 'OUTPUT_TAX' },
            ],
        }, resolver)).toThrow(buildLines_1.LedgerError);
    });
});
//# sourceMappingURL=buildLines.spec.js.map