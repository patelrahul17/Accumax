"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.normalisePayeeKey = normalisePayeeKey;
exports.recordHint = recordHint;
exports.lookupHint = lookupHint;
function normalisePayeeKey(s) {
    if (s == null)
        return '';
    const stripped = s.toLowerCase().replace(/[^a-z0-9\s]/g, '');
    const collapsed = stripped.replace(/\s+/g, ' ').trim();
    return collapsed;
}
async function recordHint(tx, { userId, payee, transactionTypeKey, categoryId, payToUserId }) {
    const payeeKey = normalisePayeeKey(payee);
    if (!payeeKey)
        return;
    const now = new Date();
    const resolvedCategoryId = categoryId ?? null;
    const resolvedPayToUserId = payToUserId ?? null;
    await tx.explanationHint.upsert({
        where: { userId_payeeKey: { userId, payeeKey } },
        create: {
            userId,
            payeeKey,
            transactionTypeKey,
            categoryId: resolvedCategoryId,
            payToUserId: resolvedPayToUserId,
            hitCount: 1,
            lastUsedAt: now,
        },
        update: {
            transactionTypeKey,
            categoryId: resolvedCategoryId,
            payToUserId: resolvedPayToUserId,
            hitCount: { increment: 1 },
            lastUsedAt: now,
        },
    });
}
async function lookupHint(tx, userId, payee) {
    const payeeKey = normalisePayeeKey(payee);
    if (!payeeKey)
        return null;
    const row = await tx.explanationHint.findUnique({
        where: { userId_payeeKey: { userId, payeeKey } },
    });
    if (!row)
        return null;
    return {
        transactionTypeKey: row.transactionTypeKey,
        categoryId: row.categoryId,
        payToUserId: row.payToUserId,
    };
}
//# sourceMappingURL=explanationHints.js.map