"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const client_1 = require("@prisma/client");
const prisma = new client_1.PrismaClient();
const CODE = '9250';
const NAME = 'Amounts Owed to Employees';
async function backfillEmployeePayableAccount() {
    const owners = await prisma.user.findMany({
        where: { ownerId: null },
        select: { id: true, email: true, companySettings: { select: { functionalCurrency: true } } },
    });
    let backfilled = 0;
    let skipped = 0;
    let errors = 0;
    for (const owner of owners) {
        const existingCount = await prisma.ledgerAccountMapping.count({ where: { userId: owner.id } });
        if (existingCount === 0) {
            console.log(`[SKIP] ${owner.email} (${owner.id}) — no ledger mappings yet`);
            skipped += 1;
            continue;
        }
        try {
            const before = await prisma.account.findUnique({
                where: { userId_code: { userId: owner.id, code: CODE } },
            });
            const currencyCode = owner.companySettings?.functionalCurrency ?? 'GBP';
            await prisma.account.upsert({
                where: { userId_code: { userId: owner.id, code: CODE } },
                create: {
                    userId: owner.id,
                    code: CODE,
                    name: NAME,
                    accountType: 'LIABILITY',
                    currencyCode,
                    roleProtected: true,
                },
                update: {},
            });
            if (before) {
                console.log(`[SKIP] ${owner.email} — ${CODE} already present`);
                skipped += 1;
            }
            else {
                console.log(`[OK]   ${owner.email} — created ${CODE} (${NAME})`);
                backfilled += 1;
            }
        }
        catch (err) {
            console.error(`[ERR]  ${owner.email} (${owner.id}): ${err.message}`);
            errors += 1;
        }
    }
    console.log(`\nBackfill complete: ${backfilled} created, ${skipped} skipped, ${errors} error(s) (of ${owners.length} owners).`);
    if (errors > 0)
        process.exitCode = 1;
}
backfillEmployeePayableAccount()
    .then(() => prisma.$disconnect())
    .then(() => process.exit(process.exitCode ?? 0))
    .catch(async (err) => {
    console.error('Fatal error:', err);
    await prisma.$disconnect();
    process.exit(1);
});
//# sourceMappingURL=backfillEmployeePayableAccount.js.map