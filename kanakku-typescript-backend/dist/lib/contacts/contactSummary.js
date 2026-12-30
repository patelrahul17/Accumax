"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.buildContactSummary = buildContactSummary;
function monthKey(d) {
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}
function buildContactSummary(rows, now) {
    const months = [];
    const index = new Map();
    for (let i = 11; i >= 0; i--) {
        const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
        const label = monthKey(d);
        index.set(label, months.length);
        months.push({ label, received: 0, paid: 0 });
    }
    let totalReceived = 0;
    let totalPaid = 0;
    for (const r of rows) {
        const k = monthKey(r.date);
        const idx = index.get(k);
        if (idx === undefined)
            continue;
        months[idx].received += r.received;
        months[idx].paid += r.paid;
        totalReceived += r.received;
        totalPaid += r.paid;
    }
    const balance = totalReceived - totalPaid;
    return { months, totalReceived, totalPaid, balance, theyOwe: Math.max(balance, 0), youOwe: Math.max(-balance, 0) };
}
//# sourceMappingURL=contactSummary.js.map