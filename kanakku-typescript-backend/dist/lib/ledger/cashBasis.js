"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.allocateByTaxRatio = allocateByTaxRatio;
exports.cashBasisProfitLoss = cashBasisProfitLoss;
const money_1 = require("./money");
const num = (d) => Number(d.toFixed(4));
function allocateByTaxRatio(amount, doc) {
    const amt = (0, money_1.toDecimal)(amount);
    const total = (0, money_1.toDecimal)(doc.total);
    if (total.lessThanOrEqualTo(0))
        return { net: num(amt), tax: 0 };
    const net = amt.times((0, money_1.toDecimal)(doc.net)).dividedBy(total);
    const tax = amt.minus(net);
    return { net: num(net), tax: num(tax) };
}
function cashBasisProfitLoss(receipts, cashOut) {
    let revenue = 0, outputTax = 0, expenses = 0, inputTax = 0;
    for (const r of receipts) {
        const a = allocateByTaxRatio(r.amount, r.doc);
        revenue += a.net;
        outputTax += a.tax;
    }
    for (const c of cashOut) {
        const a = allocateByTaxRatio(c.amount, c.doc);
        expenses += a.net;
        inputTax += a.tax;
    }
    const round = (x) => Number(x.toFixed(4));
    return {
        basis: 'cash',
        revenue: { total: round(revenue) },
        expenses: { total: round(expenses) },
        netIncome: round(revenue - expenses),
        taxes: { outputTax: round(outputTax), inputTax: round(inputTax), netTax: round(outputTax - inputTax) },
    };
}
//# sourceMappingURL=cashBasis.js.map