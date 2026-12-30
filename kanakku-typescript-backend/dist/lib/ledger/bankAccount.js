"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.resolveBankGlAccountId = resolveBankGlAccountId;
async function resolveBankGlAccountId(db, bankAccountId) {
    if (!bankAccountId)
        return null;
    const bank = await db.bankDetail.findUnique({
        where: { id: bankAccountId },
        select: { accountId: true },
    });
    return bank?.accountId ?? null;
}
module.exports = { resolveBankGlAccountId };
module.exports.resolveBankGlAccountId = resolveBankGlAccountId;
//# sourceMappingURL=bankAccount.js.map