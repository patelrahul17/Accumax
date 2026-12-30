"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.POSTING_RULES = void 0;
const money_1 = require("./money");
const sum = (a, b) => (0, money_1.toDecimal)(a).plus((0, money_1.toDecimal)(b)).toString();
const isPositive = (v) => (0, money_1.toDecimal)(v).greaterThan(0);
exports.POSTING_RULES = {
    'invoice.issued': ({ net, tax }) => {
        const lines = [
            { roleKey: 'AR', side: 'debit', amount: sum(net, tax) },
            { roleKey: 'SALES_REVENUE', side: 'credit', amount: net },
        ];
        if (isPositive(tax))
            lines.push({ roleKey: 'OUTPUT_TAX', side: 'credit', amount: tax, taxRoleKey: 'OUTPUT_TAX' });
        return lines;
    },
    'invoice.payment': ({ amount, into }) => [
        { roleKey: into, side: 'debit', amount },
        { roleKey: 'AR', side: 'credit', amount },
    ],
    'creditNote.issued': ({ net, tax }) => {
        const lines = [{ roleKey: 'SALES_RETURNS', side: 'debit', amount: net }];
        if (isPositive(tax))
            lines.push({ roleKey: 'OUTPUT_TAX', side: 'debit', amount: tax, taxRoleKey: 'OUTPUT_TAX' });
        lines.push({ roleKey: 'AR', side: 'credit', amount: sum(net, tax) });
        return lines;
    },
    'purchase.received': ({ net, tax, asset }) => {
        const lines = [{ roleKey: asset, side: 'debit', amount: net }];
        if (isPositive(tax))
            lines.push({ roleKey: 'INPUT_TAX', side: 'debit', amount: tax, taxRoleKey: 'INPUT_TAX' });
        lines.push({ roleKey: 'AP', side: 'credit', amount: sum(net, tax) });
        return lines;
    },
    'purchase.payment': ({ amount, from }) => [
        { roleKey: 'AP', side: 'debit', amount },
        { roleKey: from, side: 'credit', amount },
    ],
    'debitNote.issued': ({ net, tax, asset }) => {
        const lines = [{ roleKey: 'AP', side: 'debit', amount: sum(net, tax) }];
        if (isPositive(tax))
            lines.push({ roleKey: 'INPUT_TAX', side: 'credit', amount: tax, taxRoleKey: 'INPUT_TAX' });
        lines.push({ roleKey: asset, side: 'credit', amount: net });
        return lines;
    },
    'expense.recorded': ({ net, tax, expenseAccountId, paidFrom }) => {
        const lines = [{ accountId: expenseAccountId, side: 'debit', amount: net }];
        if (isPositive(tax))
            lines.push({ roleKey: 'INPUT_TAX', side: 'debit', amount: tax, taxRoleKey: 'INPUT_TAX' });
        lines.push({ roleKey: paidFrom, side: 'credit', amount: sum(net, tax) });
        return lines;
    },
    'cogs.recognized': ({ cost }) => [
        { roleKey: 'COGS', side: 'debit', amount: cost },
        { roleKey: 'INVENTORY', side: 'credit', amount: cost },
    ],
};
//# sourceMappingURL=postingRules.js.map