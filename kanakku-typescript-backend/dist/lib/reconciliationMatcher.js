"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.matchBankTransaction = matchBankTransaction;
function matchBankTransaction(input) {
    const tolerance = input.dateToleranceDays ?? 5;
    const oneDay = 24 * 60 * 60 * 1000;
    const txnDateMs = input.txnDate.getTime();
    const ref = input.txnReference.toLowerCase().trim();
    const scored = input.candidates.map((c) => {
        const reasons = [];
        let score = 0;
        if (Math.abs(c.amount - input.txnAmount) < 0.01) {
            score += 60;
            reasons.push('exact amount');
        }
        else {
            const diff = Math.abs(c.amount - input.txnAmount);
            if (input.txnAmount !== 0 && diff / Math.abs(input.txnAmount) < 0.01) {
                score += 40;
                reasons.push('amount within 1%');
            }
        }
        const dayDiff = Math.abs((c.date.getTime() - txnDateMs) / oneDay);
        if (dayDiff <= tolerance) {
            const closeness = Math.max(0, tolerance - dayDiff) / tolerance;
            score += Math.round(closeness * 30);
            reasons.push(`date within ${Math.round(dayDiff)}d`);
        }
        if (ref && c.reference && c.reference.toLowerCase().includes(ref)) {
            score += 10;
            reasons.push('reference match');
        }
        return { candidate: c, score, reasons };
    });
    return scored
        .filter((s) => s.score >= 50)
        .sort((a, b) => b.score - a.score);
}
//# sourceMappingURL=reconciliationMatcher.js.map