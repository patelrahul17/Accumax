"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const postingRules_1 = require("./postingRules");
const money_1 = require("./money");
const baseSum = (lines) => {
    const d = (0, money_1.sumDecimals)(lines.filter((l) => l.side === 'debit').map((l) => (0, money_1.toDecimal)(l.amount)));
    const c = (0, money_1.sumDecimals)(lines.filter((l) => l.side === 'credit').map((l) => (0, money_1.toDecimal)(l.amount)));
    return { d, c };
};
const balanced = (lines) => {
    const { d, c } = baseSum(lines);
    return d.equals(c);
};
(0, vitest_1.describe)('posting rules', () => {
    (0, vitest_1.it)('invoice.issued: Dr AR total, Cr SALES_REVENUE net, Cr OUTPUT_TAX tax', () => {
        const lines = postingRules_1.POSTING_RULES['invoice.issued']({ net: '100', tax: '18' });
        (0, vitest_1.expect)(lines).toEqual([
            { roleKey: 'AR', side: 'debit', amount: '118' },
            { roleKey: 'SALES_REVENUE', side: 'credit', amount: '100' },
            { roleKey: 'OUTPUT_TAX', side: 'credit', amount: '18', taxRoleKey: 'OUTPUT_TAX' },
        ]);
        (0, vitest_1.expect)(balanced(lines)).toBe(true);
    });
    (0, vitest_1.it)('invoice.issued omits the tax line when tax is zero', () => {
        const lines = postingRules_1.POSTING_RULES['invoice.issued']({ net: '100', tax: '0' });
        (0, vitest_1.expect)(lines).toHaveLength(2);
        (0, vitest_1.expect)(balanced(lines)).toBe(true);
    });
    (0, vitest_1.it)('invoice.payment: Dr cash/bank, Cr AR', () => {
        const lines = postingRules_1.POSTING_RULES['invoice.payment']({ amount: '50', into: 'BANK' });
        (0, vitest_1.expect)(lines).toEqual([
            { roleKey: 'BANK', side: 'debit', amount: '50' },
            { roleKey: 'AR', side: 'credit', amount: '50' },
        ]);
    });
    (0, vitest_1.it)('creditNote.issued: Dr SALES_RETURNS net + Dr OUTPUT_TAX tax, Cr AR total', () => {
        const lines = postingRules_1.POSTING_RULES['creditNote.issued']({ net: '100', tax: '18' });
        (0, vitest_1.expect)(lines).toEqual([
            { roleKey: 'SALES_RETURNS', side: 'debit', amount: '100' },
            { roleKey: 'OUTPUT_TAX', side: 'debit', amount: '18', taxRoleKey: 'OUTPUT_TAX' },
            { roleKey: 'AR', side: 'credit', amount: '118' },
        ]);
        (0, vitest_1.expect)(balanced(lines)).toBe(true);
    });
    (0, vitest_1.it)('creditNote.issued omits the tax line when tax is zero', () => {
        const lines = postingRules_1.POSTING_RULES['creditNote.issued']({ net: '100', tax: '0' });
        (0, vitest_1.expect)(lines).toHaveLength(2);
        (0, vitest_1.expect)(balanced(lines)).toBe(true);
    });
    (0, vitest_1.it)('purchase.received: Dr asset net + Dr INPUT_TAX tax, Cr AP total', () => {
        const lines = postingRules_1.POSTING_RULES['purchase.received']({ net: '200', tax: '36', asset: 'INVENTORY' });
        (0, vitest_1.expect)(lines).toEqual([
            { roleKey: 'INVENTORY', side: 'debit', amount: '200' },
            { roleKey: 'INPUT_TAX', side: 'debit', amount: '36', taxRoleKey: 'INPUT_TAX' },
            { roleKey: 'AP', side: 'credit', amount: '236' },
        ]);
        (0, vitest_1.expect)(balanced(lines)).toBe(true);
    });
    (0, vitest_1.it)('purchase.received omits the tax line when tax is zero', () => {
        const lines = postingRules_1.POSTING_RULES['purchase.received']({ net: '200', tax: '0', asset: 'INVENTORY' });
        (0, vitest_1.expect)(lines).toHaveLength(2);
        (0, vitest_1.expect)(balanced(lines)).toBe(true);
    });
    (0, vitest_1.it)('purchase.payment: Dr AP, Cr cash/bank', () => {
        const lines = postingRules_1.POSTING_RULES['purchase.payment']({ amount: '120', from: 'BANK' });
        (0, vitest_1.expect)(lines).toEqual([
            { roleKey: 'AP', side: 'debit', amount: '120' },
            { roleKey: 'BANK', side: 'credit', amount: '120' },
        ]);
    });
    (0, vitest_1.it)('debitNote.issued: Dr AP total, Cr INPUT_TAX tax, Cr asset net', () => {
        const lines = postingRules_1.POSTING_RULES['debitNote.issued']({ net: '200', tax: '36', asset: 'INVENTORY' });
        (0, vitest_1.expect)(lines).toEqual([
            { roleKey: 'AP', side: 'debit', amount: '236' },
            { roleKey: 'INPUT_TAX', side: 'credit', amount: '36', taxRoleKey: 'INPUT_TAX' },
            { roleKey: 'INVENTORY', side: 'credit', amount: '200' },
        ]);
        (0, vitest_1.expect)(balanced(lines)).toBe(true);
    });
    (0, vitest_1.it)('debitNote.issued omits the tax line when tax is zero', () => {
        const lines = postingRules_1.POSTING_RULES['debitNote.issued']({ net: '200', tax: '0', asset: 'INVENTORY' });
        (0, vitest_1.expect)(lines).toHaveLength(2);
        (0, vitest_1.expect)(balanced(lines)).toBe(true);
    });
    (0, vitest_1.it)('expense.recorded: Dr expense account + Dr INPUT_TAX, Cr source', () => {
        const lines = postingRules_1.POSTING_RULES['expense.recorded']({
            net: '90', tax: '10', expenseAccountId: 'acc-rent', paidFrom: 'BANK',
        });
        (0, vitest_1.expect)(lines).toEqual([
            { accountId: 'acc-rent', side: 'debit', amount: '90' },
            { roleKey: 'INPUT_TAX', side: 'debit', amount: '10', taxRoleKey: 'INPUT_TAX' },
            { roleKey: 'BANK', side: 'credit', amount: '100' },
        ]);
        (0, vitest_1.expect)(balanced(lines)).toBe(true);
    });
    (0, vitest_1.it)('cogs.recognized: Dr COGS, Cr INVENTORY at cost', () => {
        const lines = postingRules_1.POSTING_RULES['cogs.recognized']({ cost: '70' });
        (0, vitest_1.expect)(lines).toEqual([
            { roleKey: 'COGS', side: 'debit', amount: '70' },
            { roleKey: 'INVENTORY', side: 'credit', amount: '70' },
        ]);
    });
});
//# sourceMappingURL=postingRules.spec.js.map