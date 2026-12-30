"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.buildExpensesOwed = buildExpensesOwed;
exports.getMyMoney = getMyMoney;
const prisma_1 = require("../lib/prisma");
const tenantScope_1 = require("../lib/tenantScope");
const taxYear_1 = require("../lib/payroll/taxYear");
const salaryOwed_1 = require("../lib/payroll/salaryOwed");
function toNum(v) {
    if (v === null || v === undefined)
        return 0;
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
}
function isPosted(txn) {
    return (txn.explainStatus === 'EXPLAINED' &&
        (txn.isReconciled === true || txn.postedSourceId != null));
}
function classifyTxn(txn) {
    const key = txn.transactionTypeKey ?? '';
    const reason = txn.userPaymentReason ?? '';
    if (key === 'money_paid_to_user') {
        if (reason === 'net_salary' || reason === 'benefit_in_kind')
            return 'salary';
        if (reason === 'dividend')
            return 'dividend';
        if (reason === 'director_loan_repayment')
            return 'director_loan_out';
        if (reason === 'expense_payment')
            return 'expense_payment';
        if (reason === 'payroll_settlement')
            return 'payroll_settlement';
        return null;
    }
    if (key === 'money_received_from_user') {
        if (reason === 'director_loan')
            return 'director_loan_in';
        if (reason === 'unpaid_shares' || reason === 'share_capital_introduced')
            return 'share_capital';
        return null;
    }
    if (key === 'net_salary' || key === 'benefit_in_kind')
        return 'salary';
    if (key === 'dividend')
        return 'dividend';
    if (key === 'owner_loan_out')
        return 'director_loan_out';
    if (key === 'expense_payment')
        return 'expense_payment';
    if (key === 'payroll_settlement')
        return 'payroll_settlement';
    if (key === 'owner_loan_in')
        return 'director_loan_in';
    if (key === 'unpaid_shares' || key === 'share_capital')
        return 'share_capital';
    return null;
}
function buildExpensesOwed(reimbursableExpenses, settlements) {
    const entries = [
        ...reimbursableExpenses.map((e) => ({ date: e.date, description: e.description, owed: e.amount, reimbursed: 0 })),
        ...settlements.map((s) => ({ date: s.date, description: s.description, owed: 0, reimbursed: s.amount })),
    ].sort((a, b) => a.date.getTime() - b.date.getTime());
    const owed = reimbursableExpenses.reduce((s, e) => s + e.amount, 0);
    const reimbursed = settlements.reduce((s, e) => s + e.amount, 0);
    return { entries, owed, reimbursed, outstanding: owed - reimbursed };
}
async function getMyMoney(req, res) {
    try {
        const tenantUserId = (0, tenantScope_1.requireUserId)(req);
        const targetUserId = req.params.userId;
        const taxYearParam = req.query.taxYear;
        const now = new Date();
        const taxYear = taxYearParam ? (0, taxYear_1.taxYearByLabel)(taxYearParam) : (0, taxYear_1.currentTaxYear)(now);
        const targetUser = await prisma_1.prisma.user.findFirst({
            where: {
                id: targetUserId,
                isDeleted: false,
                OR: [
                    { id: tenantUserId },
                    { ownerId: tenantUserId },
                ],
            },
            select: { id: true, firstName: true, lastName: true },
        });
        if (!targetUser) {
            res.status(404).json({ success: false, message: 'User not found in your workspace' });
            return;
        }
        const userName = [targetUser.firstName, targetUser.lastName].filter(Boolean).join(' ');
        const allTxnsRaw = await prisma_1.prisma.bankTransaction.findMany({
            where: {
                isDeleted: false,
                payToUserId: targetUserId,
                bankAccount: {
                    isDeleted: false,
                    OR: [
                        { userId: tenantUserId },
                        { user: { ownerId: tenantUserId } },
                    ],
                },
                explainStatus: 'EXPLAINED',
            },
            select: {
                id: true,
                transactionDate: true,
                type: true,
                amount: true,
                explainStatus: true,
                isReconciled: true,
                postedSourceType: true,
                postedSourceId: true,
                transactionTypeKey: true,
                userPaymentReason: true,
                explainedDescription: true,
                remarks: true,
            },
            orderBy: { transactionDate: 'asc' },
        });
        const allTxns = allTxnsRaw;
        const postedTxns = allTxns.filter((t) => isPosted(t));
        const beforeWindow = [];
        const inWindow = [];
        for (const txn of postedTxns) {
            if (txn.transactionDate < taxYear.start) {
                beforeWindow.push(txn);
            }
            else if (txn.transactionDate <= taxYear.end) {
                inWindow.push(txn);
            }
        }
        const salaryEntries = [];
        const dividendEntries = [];
        const dlEntries = [];
        const scEntries = [];
        for (const txn of inWindow) {
            const bucket = classifyTxn(txn);
            if (bucket === null)
                continue;
            const amount = toNum(txn.amount);
            const desc = txn.explainedDescription ?? txn.remarks ?? '';
            if (bucket === 'salary') {
                salaryEntries.push({ date: txn.transactionDate, description: desc, paid: amount });
            }
            else if (bucket === 'dividend') {
                dividendEntries.push({ date: txn.transactionDate, description: desc, paid: amount });
            }
            else if (bucket === 'director_loan_in') {
                dlEntries.push({ date: txn.transactionDate, description: desc, in: amount, out: 0 });
            }
            else if (bucket === 'director_loan_out') {
                dlEntries.push({ date: txn.transactionDate, description: desc, in: 0, out: amount });
            }
            else if (bucket === 'share_capital') {
                scEntries.push({ date: txn.transactionDate, description: desc, in: amount });
            }
        }
        const settlementRows = [];
        for (const txn of inWindow) {
            if (classifyTxn(txn) === 'expense_payment') {
                settlementRows.push({
                    date: txn.transactionDate,
                    description: txn.explainedDescription ?? txn.remarks ?? 'Reimbursement',
                    amount: toNum(txn.amount),
                });
            }
        }
        const reimbursableExpensesRaw = await prisma_1.prisma.expense.findMany({
            where: {
                isDeleted: false,
                sourceType: 'EMPLOYEE_PAID',
                paidByUserId: targetUserId,
                expenseDate: { gte: taxYear.start, lte: taxYear.end },
                OR: [{ userId: tenantUserId }, { user: { ownerId: tenantUserId } }],
            },
            select: { expenseDate: true, amount: true, description: true, referenceNo: true },
        });
        const reimbursableRows = reimbursableExpensesRaw.map((e) => ({
            date: e.expenseDate ?? taxYear.start,
            description: e.description || e.referenceNo || 'Reimbursable expense',
            amount: toNum(e.amount),
        }));
        const expensesOwedResult = buildExpensesOwed(reimbursableRows, settlementRows);
        const salarySettlementRows = [];
        for (const txn of inWindow) {
            if (classifyTxn(txn) === 'payroll_settlement') {
                salarySettlementRows.push({
                    date: txn.transactionDate,
                    description: txn.explainedDescription ?? txn.remarks ?? 'Salary payment',
                    amount: toNum(txn.amount),
                });
            }
        }
        const runLineRowsRaw = await (prisma_1.prisma.payRunLine.findMany)({
            where: {
                employeeUserId: targetUserId,
                payRun: { is: { userId: tenantUserId, status: 'FINALIZED', isDeleted: false } },
            },
            select: {
                net: true,
                payRun: { select: { periodEnd: true, taxMonth: true, taxYearLabel: true } },
            },
        });
        const runLineRows = runLineRowsRaw
            .filter((l) => l.payRun.periodEnd >= taxYear.start && l.payRun.periodEnd <= taxYear.end)
            .map((l) => ({
            date: l.payRun.periodEnd,
            description: `Pay run — month ${l.payRun.taxMonth} ${l.payRun.taxYearLabel}`,
            amount: toNum(l.net),
        }));
        const salaryOwedResult = (0, salaryOwed_1.buildSalaryOwed)(runLineRows, salarySettlementRows);
        let dlBroughtForward = 0;
        for (const txn of beforeWindow) {
            const bucket = classifyTxn(txn);
            if (bucket === 'director_loan_in')
                dlBroughtForward += toNum(txn.amount);
            else if (bucket === 'director_loan_out')
                dlBroughtForward -= toNum(txn.amount);
        }
        const dlTotalIn = dlEntries.reduce((s, e) => s + e.in, 0);
        const dlTotalOut = dlEntries.reduce((s, e) => s + e.out, 0);
        const dlBalance = dlBroughtForward + dlTotalIn - dlTotalOut;
        res.status(200).json({
            success: true,
            data: {
                user: { id: targetUser.id, name: userName },
                taxYear: {
                    label: taxYear.label,
                    start: taxYear.start,
                    end: taxYear.end,
                },
                salary: {
                    entries: salaryEntries,
                    directPaid: salaryEntries.reduce((s, e) => s + e.paid, 0),
                    owed: salaryOwedResult.owed,
                    paid: salaryOwedResult.paid,
                    outstanding: salaryOwedResult.outstanding,
                    totalPaid: salaryOwedResult.paid + salaryEntries.reduce((s, e) => s + e.paid, 0),
                    runEntries: salaryOwedResult.entries,
                },
                dividends: {
                    entries: dividendEntries,
                    totalPaid: dividendEntries.reduce((s, e) => s + e.paid, 0),
                },
                directorLoan: {
                    entries: dlEntries,
                    broughtForward: dlBroughtForward,
                    balance: dlBalance,
                },
                shareCapital: {
                    entries: scEntries,
                    totalIn: scEntries.reduce((s, e) => s + e.in, 0),
                },
                expensesOwed: {
                    entries: expensesOwedResult.entries,
                    owed: expensesOwedResult.owed,
                    reimbursed: expensesOwedResult.reimbursed,
                    outstanding: expensesOwedResult.outstanding,
                },
            },
        });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(err.status).json({ success: false, message: err.message });
            return;
        }
        if (err instanceof Error && err.message.startsWith('Invalid tax year')) {
            res.status(400).json({ success: false, message: err.message });
            return;
        }
        console.error('[myMoney] error', err);
        res.status(500).json({ success: false, message: 'Internal server error' });
    }
}
module.exports = { getMyMoney };
module.exports.getMyMoney = getMyMoney;
//# sourceMappingURL=myMoneyController.js.map