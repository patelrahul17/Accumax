"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.applyAutoMatch = applyAutoMatch;
const autoMatch_1 = require("./autoMatch");
async function applyAutoMatch(tx, bankTxn, userId) {
    const relatedType = bankTxn.relatedType ?? 'MANUAL';
    const explainStatus = bankTxn.explainStatus ?? 'UNEXPLAINED';
    if (relatedType !== 'MANUAL' || explainStatus !== 'UNEXPLAINED') {
        return { candidates: [], best: undefined, status: explainStatus, autoPostEligible: false };
    }
    const result = await (0, autoMatch_1.autoMatch)(tx, bankTxn, userId);
    const best = result.best;
    if (best && best.confidence === 'AUTO') {
        await tx.bankTransaction.update({
            where: { id: bankTxn.id },
            data: {
                proposedTransactionTypeKey: best.transactionTypeKey,
                proposedCategoryId: best.categoryId ?? null,
                proposedRelatedType: best.relatedType ?? null,
                proposedRelatedId: best.relatedId ?? null,
                matchConfidence: 'AUTO',
                matchScore: best.score,
                transactionTypeKey: best.transactionTypeKey,
                categoryId: best.categoryId ?? null,
                payToUserId: best.payToUserId ?? null,
                explainStatus: 'FOR_APPROVAL',
            },
        });
        return { ...result, status: 'FOR_APPROVAL', autoPostEligible: best.autoPostEligible === true };
    }
    return { ...result, status: 'UNEXPLAINED', autoPostEligible: false };
}
module.exports = { applyAutoMatch };
module.exports.applyAutoMatch = applyAutoMatch;
//# sourceMappingURL=applyProposal.js.map