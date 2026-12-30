"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const client_1 = require("@prisma/client");
const packs_1 = require("../lib/ledger/packs");
const resolvePackCode_1 = require("../lib/ledger/resolvePackCode");
const index_1 = require("../lib/ledger/packs/index");
const prisma = new client_1.PrismaClient();
const DISPOSAL_ROLES = ['GAIN_ON_DISPOSAL', 'LOSS_ON_DISPOSAL'];
async function backfillDisposalAccounts() {
    const owners = await prisma.user.findMany({
        where: { ownerId: null },
        select: {
            id: true,
            email: true,
            companySettings: {
                select: {
                    countryCode: true,
                    functionalCurrency: true,
                    countryRef: {
                        select: { iso2: true },
                    },
                },
            },
        },
    });
    let backfilled = 0;
    let skipped = 0;
    let errors = 0;
    for (const owner of owners) {
        const existingCount = await prisma.ledgerAccountMapping.count({
            where: { userId: owner.id },
        });
        if (existingCount === 0) {
            console.log(`[SKIP] ${owner.email} (${owner.id}) — no ledger mappings yet; run backfillLedgerInit first`);
            skipped += 1;
            continue;
        }
        const settingsCountryCode = owner.companySettings?.countryCode ?? null;
        const packCode = settingsCountryCode && index_1.COUNTRY_CODES.includes(settingsCountryCode.toUpperCase())
            ? settingsCountryCode.toUpperCase()
            : (0, resolvePackCode_1.resolvePackCode)(owner.companySettings?.countryRef?.iso2 ?? null);
        const pack = (0, packs_1.getPack)(packCode);
        if (!pack) {
            console.error(`[ERR]  ${owner.email} (${owner.id}) — could not resolve pack for code "${packCode}"`);
            errors += 1;
            continue;
        }
        const functionalCurrency = owner.companySettings?.functionalCurrency ?? pack.defaultFunctionalCurrency;
        let ownerBackfilled = false;
        try {
            for (const roleKey of DISPOSAL_ROLES) {
                const existingMapping = await prisma.ledgerAccountMapping.findUnique({
                    where: { userId_roleKey: { userId: owner.id, roleKey } },
                });
                if (existingMapping) {
                    console.log(`[SKIP] ${owner.email} — role ${roleKey} already mapped`);
                    continue;
                }
                const packAccount = pack.accounts.find((a) => a.role === roleKey);
                if (!packAccount) {
                    console.error(`[ERR]  ${owner.email} — pack ${packCode} has no account for role ${roleKey}`);
                    errors += 1;
                    continue;
                }
                const account = await prisma.account.upsert({
                    where: { userId_code: { userId: owner.id, code: packAccount.code } },
                    create: {
                        userId: owner.id,
                        code: packAccount.code,
                        name: packAccount.name,
                        accountType: packAccount.accountType,
                        currencyCode: functionalCurrency,
                        roleProtected: true,
                    },
                    update: {},
                });
                await prisma.ledgerAccountMapping.upsert({
                    where: { userId_roleKey: { userId: owner.id, roleKey } },
                    create: { userId: owner.id, roleKey, accountId: account.id },
                    update: { accountId: account.id },
                });
                console.log(`[OK]   ${owner.email} — added role ${roleKey} -> account ${packAccount.code} (${packAccount.name})`);
                ownerBackfilled = true;
            }
            if (ownerBackfilled)
                backfilled += 1;
            else
                skipped += 1;
        }
        catch (err) {
            console.error(`[ERR]  ${owner.email} (${owner.id}): ${err.message}`);
            errors += 1;
        }
    }
    console.log(`\nBackfill complete: ${backfilled} owner(s) updated, ${skipped} already done/skipped, ${errors} error(s) (of ${owners.length} owners total).`);
    if (errors > 0)
        process.exitCode = 1;
}
backfillDisposalAccounts()
    .then(() => prisma.$disconnect())
    .then(() => process.exit(process.exitCode ?? 0))
    .catch(async (err) => {
    console.error('Fatal error:', err);
    await prisma.$disconnect();
    process.exit(1);
});
//# sourceMappingURL=backfillDisposalAccounts.js.map