"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PeriodLockedError = exports.LedgerError = void 0;
exports.buildLines = buildLines;
const money_1 = require("./money");
class LedgerError extends Error {
    constructor(message) {
        super(message);
        this.name = 'LedgerError';
    }
}
exports.LedgerError = LedgerError;
class PeriodLockedError extends LedgerError {
    constructor(message) {
        super(message);
        this.name = 'PeriodLockedError';
    }
}
exports.PeriodLockedError = PeriodLockedError;
const fmt = (d) => d.toFixed(4);
function buildLines(input, resolve) {
    if (!input.instructions.length) {
        throw new LedgerError('posting has no instructions');
    }
    const rate = (0, money_1.toDecimal)(input.exchangeRate ?? 1);
    const work = input.instructions.map((ins) => {
        if (!ins.roleKey && !ins.accountId) {
            throw new LedgerError('instruction needs roleKey or accountId');
        }
        if (ins.roleKey && ins.accountId) {
            throw new LedgerError('instruction has both roleKey and accountId');
        }
        const amount = (0, money_1.toDecimal)(ins.amount);
        if (amount.isNegative()) {
            throw new LedgerError('instruction amount must be >= 0');
        }
        const baseAmtRaw = ins.baseAmount != null ? (0, money_1.toDecimal)(ins.baseAmount) : amount.times(rate);
        if (baseAmtRaw.isNegative()) {
            throw new LedgerError('instruction baseAmount must be >= 0');
        }
        const baseAmt = (0, money_1.toDecimal)(fmt(baseAmtRaw));
        const lineRate = amount.greaterThan(money_1.ZERO) ? baseAmt.dividedBy(amount) : rate;
        const isDebit = ins.side === 'debit';
        return {
            amount,
            base: baseAmt,
            isDebit,
            line: {
                accountId: resolve(ins.roleKey, ins.accountId),
                debit: fmt(isDebit ? amount : money_1.ZERO),
                credit: fmt(isDebit ? money_1.ZERO : amount),
                currencyCode: input.currencyCode,
                exchangeRate: lineRate.toFixed(8),
                baseDebit: fmt(isDebit ? baseAmt : money_1.ZERO),
                baseCredit: fmt(isDebit ? money_1.ZERO : baseAmt),
                taxRoleKey: ins.taxRoleKey ?? null,
                description: ins.description ?? null,
            },
        };
    });
    const totalDebit = (0, money_1.sumDecimals)(work.filter((w) => w.isDebit).map((w) => w.base));
    const totalCredit = (0, money_1.sumDecimals)(work.filter((w) => !w.isDebit).map((w) => w.base));
    const residual = totalDebit.minus(totalCredit);
    if (!residual.isZero()) {
        const tolerance = (0, money_1.toDecimal)(work.length).times('0.0001');
        if (residual.abs().greaterThan(tolerance)) {
            throw new LedgerError(`unbalanced entry: baseDebit ${totalDebit.toFixed(4)} != baseCredit ${totalCredit.toFixed(4)}`);
        }
        let target = work[0];
        for (const w of work) {
            if (w.base.greaterThan(target.base))
                target = w;
        }
        if (target.isDebit) {
            const adj = target.base.minus(residual);
            target.line.baseDebit = fmt(adj);
            if (target.amount.greaterThan(money_1.ZERO))
                target.line.exchangeRate = adj.dividedBy(target.amount).toFixed(8);
        }
        else {
            const adj = target.base.plus(residual);
            target.line.baseCredit = fmt(adj);
            if (target.amount.greaterThan(money_1.ZERO))
                target.line.exchangeRate = adj.dividedBy(target.amount).toFixed(8);
        }
    }
    return work.map((w) => w.line);
}
//# sourceMappingURL=buildLines.js.map