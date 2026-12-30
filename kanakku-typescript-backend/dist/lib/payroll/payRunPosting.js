"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.postPayRunLineAccrual = postPayRunLineAccrual;
exports.reversePayRunLineAccrual = reversePayRunLineAccrual;
const ledgerPosting_1 = require("../ledger/ledgerPosting");
const postingEngine_1 = require("../ledger/postingEngine");
const ZERO_RE = /^-?0*(\.0+)?$/;
function isZero(v) {
    return ZERO_RE.test(v) || Number(v) === 0;
}
async function postPayRunLineAccrual(tx, p) {
    const lines = [
        { accountId: p.wagesAccountId, side: 'debit', amount: p.gross },
        { accountId: p.netPayableAccountId, side: 'credit', amount: p.net },
    ];
    if (!isZero(p.deductions)) {
        lines.push({ accountId: p.deductionsPayableAccountId, side: 'credit', amount: p.deductions });
    }
    await (0, ledgerPosting_1.gatedPost)(tx, p.userId, p.date, 'PayRunLine', p.lineId, 'accrued', lines);
}
async function reversePayRunLineAccrual(tx, p) {
    const je = await tx.journalEntry.findFirst({
        where: { userId: p.userId, sourceType: 'PayRunLine', sourceId: p.lineId, event: 'accrued', isDeleted: false },
        select: { id: true },
    });
    if (!je)
        return;
    await (0, postingEngine_1.reverse)(tx, je.id);
}
//# sourceMappingURL=payRunPosting.js.map