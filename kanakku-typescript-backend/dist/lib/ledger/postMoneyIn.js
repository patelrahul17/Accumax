"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.postMoneyIn = postMoneyIn;
const postingEngine_1 = require("./postingEngine");
const postingGate_1 = require("./postingGate");
const ledgerPosting_1 = require("./ledgerPosting");
const money_1 = require("./money");
const sub = (total, tax) => (0, money_1.toDecimal)(total).minus((0, money_1.toDecimal)(tax)).toString();
const isPos = (v) => (0, money_1.toDecimal)(v).greaterThan(0);
async function postMoneyIn(tx, p) {
    const settings = await tx.companySettings.findFirst({ where: { userId: p.userId } });
    if (!(0, postingGate_1.shouldPost)(settings, p.date))
        return;
    const net = sub(p.total, p.tax);
    const into = (0, ledgerPosting_1.cashRoleFor)({ sourceType: p.sourceTypeCash, paymentModeSlug: p.paymentModeSlug });
    const intoLeg = into === 'BANK' && p.bankGlAccountId
        ? { accountId: p.bankGlAccountId, side: 'debit', amount: p.total }
        : { roleKey: into, side: 'debit', amount: p.total };
    const lines = [
        intoLeg,
        { accountId: p.incomeAccountId, side: 'credit', amount: net },
    ];
    if (isPos(p.tax)) {
        lines.push({ roleKey: 'OUTPUT_TAX', side: 'credit', amount: p.tax, taxRoleKey: 'OUTPUT_TAX' });
    }
    const effectiveCurrency = p.currencyCode && p.currencyCode !== 'BASE' ? p.currencyCode : 'BASE';
    const effectiveRate = effectiveCurrency !== 'BASE' ? p.exchangeRate : undefined;
    await (0, postingEngine_1.post)(tx, {
        userId: p.userId,
        sourceType: p.sourceType,
        sourceId: p.sourceId,
        event: p.event,
        date: p.date,
        currencyCode: effectiveCurrency,
        exchangeRate: effectiveRate,
        costCenterId: p.costCenterId ?? null,
        projectId: p.projectId ?? null,
        instructions: lines,
    });
}
module.exports = { postMoneyIn };
module.exports.postMoneyIn = postMoneyIn;
//# sourceMappingURL=postMoneyIn.js.map