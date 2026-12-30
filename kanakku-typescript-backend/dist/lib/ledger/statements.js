"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.trialBalanceFrom = trialBalanceFrom;
exports.sumBankCashWithChildren = sumBankCashWithChildren;
exports.profitLossFrom = profitLossFrom;
exports.balanceSheetFrom = balanceSheetFrom;
const money_1 = require("./money");
const n = (v) => Number((0, money_1.toDecimal)(v).toFixed(4));
const debitNet = (a) => n(a.debit) - n(a.credit);
const creditNet = (a) => n(a.credit) - n(a.debit);
function trialBalanceFrom(accounts) {
    const rows = accounts.map((a) => ({
        id: a.id, code: a.code, name: a.name, accountType: a.accountType,
        totalDebit: n(a.debit), totalCredit: n(a.credit), net: n(a.debit) - n(a.credit),
    })).sort((x, y) => x.code.localeCompare(y.code));
    const totalDebit = rows.reduce((s, r) => s + r.totalDebit, 0);
    const totalCredit = rows.reduce((s, r) => s + r.totalCredit, 0);
    return { accounts: rows, totals: { debit: totalDebit, credit: totalCredit }, balanced: Math.abs(totalDebit - totalCredit) < 0.01 };
}
function byRole(accounts, role) {
    return accounts.filter((a) => a.role === role);
}
function sumDebitNet(accounts) { return accounts.reduce((s, a) => s + debitNet(a), 0); }
function sumCreditNet(accounts) { return accounts.reduce((s, a) => s + creditNet(a), 0); }
function sumBankCashWithChildren(accounts) {
    const roots = new Set(accounts.filter((a) => a.role === 'BANK' || a.role === 'CASH').map((a) => a.id));
    if (roots.size === 0)
        return 0;
    const byId = new Map(accounts.map((a) => [a.id, a]));
    const inScope = (a) => {
        if (roots.has(a.id))
            return true;
        let cur = a.parentId ? byId.get(a.parentId) : undefined;
        const seen = new Set();
        while (cur && !seen.has(cur.id)) {
            if (roots.has(cur.id))
                return true;
            seen.add(cur.id);
            cur = cur.parentId ? byId.get(cur.parentId) : undefined;
        }
        return false;
    };
    return accounts.filter(inScope).reduce((s, a) => s + debitNet(a), 0);
}
function profitLossFrom(accounts) {
    const income = accounts.filter((a) => a.accountType === 'INCOME');
    const expenses = accounts.filter((a) => a.accountType === 'EXPENSE');
    const cogsAccts = expenses.filter((a) => a.role === 'COGS');
    const opex = expenses.filter((a) => a.role !== 'COGS');
    const revenueTotal = sumCreditNet(income);
    const cogsTotal = sumDebitNet(cogsAccts);
    const opexTotal = sumDebitNet(opex);
    const grossProfit = revenueTotal - cogsTotal;
    const operatingIncome = grossProfit - opexTotal;
    const outputTax = sumCreditNet(byRole(accounts, 'OUTPUT_TAX'));
    const inputTax = sumDebitNet(byRole(accounts, 'INPUT_TAX'));
    return {
        revenue: { total: revenueTotal, byCategory: income.map((a) => ({ name: a.name, total: creditNet(a) })) },
        costOfGoodsSold: { total: cogsTotal },
        grossProfit,
        operatingExpenses: { total: opexTotal, byCategory: opex.map((a) => ({ name: a.name, total: debitNet(a) })) },
        operatingIncome,
        netIncome: operatingIncome,
        taxes: { outputTax, inputTax, netTax: outputTax - inputTax },
    };
}
function balanceSheetFrom(accounts) {
    const assetsTotal = sumDebitNet(accounts.filter((a) => a.accountType === 'ASSET'));
    const liabilitiesTotal = sumCreditNet(accounts.filter((a) => a.accountType === 'LIABILITY'));
    const equityAccountsTotal = sumCreditNet(accounts.filter((a) => a.accountType === 'EQUITY'));
    const incomeTotal = sumCreditNet(accounts.filter((a) => a.accountType === 'INCOME'));
    const expenseTotal = sumDebitNet(accounts.filter((a) => a.accountType === 'EXPENSE'));
    const netIncome = incomeTotal - expenseTotal;
    const equityTotal = equityAccountsTotal + netIncome;
    const cashAndBank = sumBankCashWithChildren(accounts);
    const receivables = sumDebitNet(byRole(accounts, 'AR'));
    const inventory = sumDebitNet(byRole(accounts, 'INVENTORY'));
    const fixedAssets = sumDebitNet(byRole(accounts, 'FIXED_ASSET'));
    const payables = sumCreditNet(byRole(accounts, 'AP'));
    const recoverableInputTax = byRole(accounts, 'INPUT_TAX').filter((a) => a.accountType === 'ASSET');
    const taxLiability = sumCreditNet(byRole(accounts, 'OUTPUT_TAX')) - sumDebitNet(recoverableInputTax);
    const otherLiabilities = liabilitiesTotal - payables - taxLiability;
    return {
        assets: { current: { cashAndBank, receivables, inventory }, fixed: { total: fixedAssets }, total: assetsTotal },
        liabilities: { current: { payables, taxLiability, other: otherLiabilities }, longTerm: { total: 0 }, total: liabilitiesTotal },
        equity: { ownerEquity: equityAccountsTotal, retainedEarnings: netIncome, total: equityTotal },
        totalLiabilitiesAndEquity: liabilitiesTotal + equityTotal,
    };
}
//# sourceMappingURL=statements.js.map