"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const client_1 = require("@prisma/client");
const journalEntryController_1 = require("./journalEntryController");
function baseTotals(lines) {
    const dr = lines.reduce((s, l) => s.add(l.baseDebit), new client_1.Prisma.Decimal(0));
    const cr = lines.reduce((s, l) => s.add(l.baseCredit), new client_1.Prisma.Decimal(0));
    return { dr, cr };
}
(0, vitest_1.describe)('resolveManualJeRate', () => {
    (0, vitest_1.it)('defaults to 1 for missing / blank / invalid / non-positive rates', () => {
        for (const raw of [undefined, null, '', 'abc', 0, -1]) {
            (0, vitest_1.expect)((0, journalEntryController_1.resolveManualJeRate)(raw).toString()).toBe('1');
        }
    });
    (0, vitest_1.it)('uses the supplied positive rate', () => {
        (0, vitest_1.expect)((0, journalEntryController_1.resolveManualJeRate)('83.25').toString()).toBe('83.25');
        (0, vitest_1.expect)((0, journalEntryController_1.resolveManualJeRate)(1.5).toString()).toBe('1.5');
    });
});
(0, vitest_1.describe)('buildManualJeBaseLines', () => {
    (0, vitest_1.it)('base-currency entry: baseDebit=debit, baseCredit=credit (rate 1)', () => {
        const lines = (0, journalEntryController_1.buildManualJeBaseLines)([
            { accountId: 'bank', debit: 250000 },
            { accountId: 'purchases', debit: 45000 },
            { accountId: 'cash', credit: 295000 },
        ], (0, journalEntryController_1.resolveManualJeRate)(undefined));
        (0, vitest_1.expect)(lines[0].baseDebit.toString()).toBe('250000');
        (0, vitest_1.expect)(lines[2].baseCredit.toString()).toBe('295000');
        const { dr, cr } = baseTotals(lines);
        (0, vitest_1.expect)(dr.equals(cr)).toBe(true);
        (0, vitest_1.expect)(dr.toString()).toBe('295000');
    });
    (0, vitest_1.it)('foreign-currency entry: base = txn amount * exchangeRate, still balanced', () => {
        const rate = (0, journalEntryController_1.resolveManualJeRate)('80');
        const lines = (0, journalEntryController_1.buildManualJeBaseLines)([
            { accountId: 'fx-asset', debit: 100 },
            { accountId: 'fx-income', credit: 100 },
        ], rate);
        (0, vitest_1.expect)(lines[0].baseDebit.toString()).toBe('8000');
        (0, vitest_1.expect)(lines[1].baseCredit.toString()).toBe('8000');
        const { dr, cr } = baseTotals(lines);
        (0, vitest_1.expect)(dr.equals(cr)).toBe(true);
    });
});
//# sourceMappingURL=journalEntry.baseLines.spec.js.map