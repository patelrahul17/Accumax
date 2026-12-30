"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const client_1 = require("@prisma/client");
const applyPack_1 = require("../lib/ledger/applyPack");
const resolvePackCode_1 = require("../lib/ledger/resolvePackCode");
const prisma = new client_1.PrismaClient();
async function backfillLedgerInit() {
    const owners = await prisma.user.findMany({
        where: { ownerId: null },
        select: {
            id: true,
            firstName: true,
            email: true,
            companySettings: {
                select: {
                    countryCode: true,
                    ledgerInitialized: true,
                    countryRef: {
                        select: { iso2: true },
                    },
                },
            },
        },
    });
    let initialized = 0;
    let skipped = 0;
    for (const owner of owners) {
        const existingCount = await prisma.ledgerAccountMapping.count({
            where: { userId: owner.id },
        });
        if (existingCount > 0) {
            console.log(`[SKIP] ${owner.email} (${owner.id}) — already has ${existingCount} ledger mapping(s)`);
            skipped += 1;
            continue;
        }
        const settingsCountryCode = owner.companySettings?.countryCode ?? null;
        const memberIso2 = settingsCountryCode && /^[A-Z]{2}$/i.test(settingsCountryCode) && settingsCountryCode.toUpperCase() !== 'EU'
            ? settingsCountryCode.toUpperCase()
            : owner.companySettings?.countryRef?.iso2?.toUpperCase() ?? null;
        const packCode = (0, resolvePackCode_1.resolvePackCode)(memberIso2);
        const isPartialInit = owner.companySettings?.ledgerInitialized === true;
        try {
            await prisma.$transaction(async (tx) => {
                if (isPartialInit) {
                    await tx.companySettings.update({
                        where: { userId: owner.id },
                        data: { ledgerInitialized: false },
                    });
                }
                await (0, applyPack_1.applyPack)(tx, {
                    userId: owner.id,
                    countryCode: packCode,
                    memberCountryCode: memberIso2,
                    goLiveDate: new Date(),
                });
                if (isPartialInit) {
                    await tx.companySettings.update({
                        where: { userId: owner.id },
                        data: { ledgerInitialized: true },
                    });
                }
            });
            const partialNote = isPartialInit ? ' (repaired partial init)' : '';
            console.log(`[OK]   ledger initialized for ${owner.email} (${packCode})${partialNote}`);
            initialized += 1;
        }
        catch (err) {
            console.error(`[ERR]  ${owner.email} (${owner.id}): ${err.message}`);
        }
    }
    console.log(`\nBackfill complete: ${initialized} initialized, ${skipped} already done (of ${owners.length} owners).`);
}
backfillLedgerInit()
    .then(() => prisma.$disconnect())
    .then(() => process.exit(0))
    .catch(async (err) => {
    console.error('Fatal error:', err);
    await prisma.$disconnect();
    process.exit(1);
});
//# sourceMappingURL=backfillLedgerInit.js.map