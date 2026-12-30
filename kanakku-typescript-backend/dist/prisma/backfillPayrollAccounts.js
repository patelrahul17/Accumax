"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const client_1 = require("@prisma/client");
const prisma = new client_1.PrismaClient();
const ACCOUNTS = [
    { code: '9260', name: 'Net Wages Payable' },
    { code: '9270', name: 'Payroll Deductions Payable' },
];
async function backfillPayrollAccounts() {
    const owners = await prisma.user.findMany({
        where: { ownerId: null },
        select: { id: true, email: true, companySettings: { select: { functionalCurrency: true } } },
    });
    let created = 0;
    let skipped = 0;
    let errors = 0;
    for (const owner of owners) {
        const mappingCount = await prisma.ledgerAccountMapping.count({ where: { userId: owner.id } });
        if (mappingCount === 0) {
            console.log(`[SKIP] ${owner.email} (${owner.id}) — no ledger mappings yet`);
            skipped += 1;
            continue;
        }
        const currencyCode = owner.companySettings?.functionalCurrency ?? 'GBP';
        for (const acct of ACCOUNTS) {
            try {
                const before = await prisma.account.findUnique({
                    where: { userId_code: { userId: owner.id, code: acct.code } },
                });
                await prisma.account.upsert({
                    where: { userId_code: { userId: owner.id, code: acct.code } },
                    create: {
                        userId: owner.id,
                        code: acct.code,
                        name: acct.name,
                        accountType: 'LIABILITY',
                        currencyCode,
                        roleProtected: true,
                    },
                    update: {},
                });
                if (before) {
                    console.log(`[SKIP] ${owner.email} — ${acct.code} already present`);
                    skipped += 1;
                }
                else {
                    console.log(`[OK]   ${owner.email} — created ${acct.code} (${acct.name})`);
                    created += 1;
                }
            }
            catch (err) {
                console.error(`[ERR]  ${owner.email} (${owner.id}) ${acct.code}: ${err.message}`);
                errors += 1;
            }
        }
    }
    console.log(`\nBackfill complete: ${created} created, ${skipped} skipped, ${errors} error(s) (of ${owners.length} owners).`);
    if (errors > 0)
        process.exitCode = 1;
}
backfillPayrollAccounts()
    .then(() => prisma.$disconnect())
    .then(() => process.exit(process.exitCode ?? 0))
    .catch(async (err) => {
    console.error('Fatal error:', err);
    await prisma.$disconnect();
    process.exit(1);
});
//# sourceMappingURL=backfillPayrollAccounts.js.map