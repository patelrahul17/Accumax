"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.post = post;
exports.reverse = reverse;
const buildLines_1 = require("./buildLines");
const roleResolver_1 = require("./roleResolver");
async function post(tx, input) {
    const existing = await tx.journalEntry.findFirst({
        where: {
            userId: input.userId, sourceType: input.sourceType,
            sourceId: input.sourceId, event: input.event, isDeleted: false,
        },
    });
    if (existing)
        return existing;
    const locked = await tx.accountingPeriod.findFirst({
        where: {
            userId: input.userId, isLocked: true,
            startDate: { lte: input.date }, endDate: { gte: input.date },
        },
    });
    if (locked) {
        throw new buildLines_1.PeriodLockedError(`Accounting period is locked for ${input.date.toISOString().slice(0, 10)}`);
    }
    const resolve = await (0, roleResolver_1.loadResolver)(tx, input.userId);
    const lines = (0, buildLines_1.buildLines)(input, resolve);
    const dimPatch = {};
    if (input.costCenterId !== undefined)
        dimPatch.costCenterId = input.costCenterId ?? null;
    if (input.projectId !== undefined)
        dimPatch.projectId = input.projectId ?? null;
    const linesWithDims = lines.map((l) => ({ ...l, ...dimPatch }));
    try {
        return await tx.journalEntry.create({
            data: {
                userId: input.userId,
                entryDate: input.date,
                postingDate: input.date,
                description: input.description ?? null,
                sourceType: input.sourceType,
                sourceId: input.sourceId,
                event: input.event,
                isOpeningBalance: input.isOpeningBalance ?? false,
                isSystemGenerated: true,
                isPosted: true,
                lines: { create: linesWithDims },
            },
        });
    }
    catch (err) {
        if (typeof err === 'object' && err !== null && err.code === 'P2002') {
            const raced = await tx.journalEntry.findFirst({
                where: {
                    userId: input.userId, sourceType: input.sourceType,
                    sourceId: input.sourceId, event: input.event, isDeleted: false,
                },
            });
            if (raced)
                return raced;
        }
        throw err;
    }
}
async function reverse(tx, entryId) {
    const original = (await tx.journalEntry.findFirst({
        where: { id: entryId }, include: { lines: true, reversals: true },
    }));
    if (!original)
        throw new buildLines_1.LedgerError(`journal entry ${entryId} not found`);
    if (original.reversedById)
        throw new buildLines_1.LedgerError(`journal entry ${entryId} is itself a reversal`);
    if (original.reversals && original.reversals.length > 0)
        throw new buildLines_1.LedgerError(`journal entry ${entryId} already reversed`);
    const locked = await tx.accountingPeriod.findFirst({
        where: {
            userId: original.userId, isLocked: true,
            startDate: { lte: original.entryDate }, endDate: { gte: original.entryDate },
        },
    });
    if (locked)
        throw new buildLines_1.PeriodLockedError(`Accounting period is locked for ${original.entryDate.toISOString().slice(0, 10)}`);
    const mirrored = original.lines.map((l) => ({
        accountId: l.accountId,
        debit: l.credit, credit: l.debit,
        baseDebit: l.baseCredit, baseCredit: l.baseDebit,
        currencyCode: l.currencyCode, exchangeRate: l.exchangeRate,
        taxRoleKey: l.taxRoleKey, description: l.description,
    }));
    return tx.journalEntry.create({
        data: {
            userId: original.userId,
            entryDate: original.entryDate,
            postingDate: original.entryDate,
            description: `Reversal of ${entryId}`,
            sourceType: original.sourceType,
            sourceId: original.sourceId,
            event: `${original.event}.reversal`,
            isSystemGenerated: true,
            isPosted: true,
            reversedById: entryId,
            lines: { create: mirrored },
        },
    });
}
//# sourceMappingURL=postingEngine.js.map