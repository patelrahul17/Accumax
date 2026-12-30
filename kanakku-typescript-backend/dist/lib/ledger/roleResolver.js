"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.makeResolver = makeResolver;
exports.loadResolver = loadResolver;
const buildLines_1 = require("./buildLines");
function makeResolver(rows) {
    const map = new Map(rows.map((r) => [r.roleKey, r.accountId]));
    return (roleKey, accountId) => {
        if (accountId)
            return accountId;
        if (!roleKey)
            throw new buildLines_1.LedgerError('resolver called without role or account');
        const id = map.get(roleKey);
        if (!id)
            throw new buildLines_1.LedgerError(`no account mapped for role ${roleKey}`);
        return id;
    };
}
async function loadResolver(tx, userId) {
    const rows = await tx.ledgerAccountMapping.findMany({
        where: { userId },
        select: { roleKey: true, accountId: true },
    });
    return makeResolver(rows);
}
//# sourceMappingURL=roleResolver.js.map