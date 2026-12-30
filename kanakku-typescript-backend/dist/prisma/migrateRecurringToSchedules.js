"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.migrateRecurringToSchedules = main;
const client_1 = require("@prisma/client");
const schedule_1 = require("../lib/recurring/schedule");
const prisma = new client_1.PrismaClient();
function cadenceFromTemplate(t) {
    const repeatEvery = (t.repeatEvery ?? 'month');
    return {
        repeatEvery,
        customIntervalNumber: t.customIntervalNumber ?? null,
        customIntervalType: (t.customIntervalType ?? null),
    };
}
function deriveNextRunDate(t, cadence) {
    if (t.nextRecurringDate)
        return t.nextRecurringDate;
    const anchor = t.lastRecurringDate ?? t.startOn ?? t.invoiceDate;
    return (0, schedule_1.computeNextRun)(anchor, cadence);
}
async function main() {
    const templates = await prisma.invoice.findMany({
        where: { isRecurring: true, parentInvoice: null, isDeleted: false },
    });
    const counts = { templatesMigrated: 0, childrenRelinked: 0, skipped: 0 };
    for (const t of templates) {
        try {
            const cadence = cadenceFromTemplate(t);
            const startOn = t.startOn ?? t.invoiceDate;
            const nextRunDate = deriveNextRunDate(t, cadence);
            const result = await prisma.$transaction(async (tx) => {
                const childCount = await tx.invoice.count({ where: { parentInvoice: t.id } });
                const schedule = await tx.recurringInvoiceSchedule.create({
                    data: {
                        userId: t.userId,
                        name: t.invoiceNumber ?? null,
                        contactId: t.contactId ?? null,
                        currencyCode: t.currencyCode ?? null,
                        taxTreatment: t.taxTreatment ?? null,
                        items: (t.items ?? client_1.Prisma.JsonNull),
                        taxableAmount: t.taxableAmount,
                        totalDiscount: t.totalDiscount ?? null,
                        totalTax: t.vat ?? null,
                        roundOff: null,
                        TotalAmount: t.TotalAmount,
                        notes: t.notes ?? null,
                        termsAndCondition: t.termsAndCondition ?? null,
                        signatureId: t.signatureId ?? null,
                        billFrom: t.billFrom ?? null,
                        repeatEvery: t.repeatEvery ?? 'month',
                        customIntervalNumber: t.customIntervalNumber ?? null,
                        customIntervalType: t.customIntervalType ?? null,
                        startOn,
                        endsOn: t.endsOn ?? null,
                        neverExpire: t.neverExpire ?? false,
                        maxOccurrences: null,
                        status: t.stopped ? 'PAUSED' : 'ACTIVE',
                        nextRunDate,
                        lastRunDate: t.lastRecurringDate ?? null,
                        occurrencesCount: childCount,
                    },
                });
                const relink = await tx.invoice.updateMany({
                    where: { parentInvoice: t.id },
                    data: { recurringScheduleId: schedule.id },
                });
                await tx.invoice.update({
                    where: { id: t.id },
                    data: { isRecurring: false },
                });
                return { childrenRelinked: relink.count };
            });
            counts.templatesMigrated += 1;
            counts.childrenRelinked += result.childrenRelinked;
            console.log(`[OK] template=${t.id} user=${t.userId} -> schedule created, ${result.childrenRelinked} child(ren) relinked, status=${t.stopped ? 'PAUSED' : 'ACTIVE'}`);
        }
        catch (e) {
            counts.skipped += 1;
            console.error(`[SKIP] template=${t.id} user=${t.userId} — migration failed, left un-migrated:`, e);
        }
    }
    console.log(`\nRecurring migration complete: ${counts.templatesMigrated} template(s) migrated, ` +
        `${counts.childrenRelinked} child(ren) relinked, ${counts.skipped} skipped. ` +
        `(re-run safe: migrated templates no longer match isRecurring=true.)`);
    return counts;
}
if (require.main === module) {
    main()
        .then(() => prisma.$disconnect())
        .then(() => process.exit(0))
        .catch(async (e) => {
        console.error(e);
        await prisma.$disconnect();
        process.exit(1);
    });
}
//# sourceMappingURL=migrateRecurringToSchedules.js.map