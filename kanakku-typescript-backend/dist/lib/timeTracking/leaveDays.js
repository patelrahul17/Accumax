"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.portionToDays = portionToDays;
exports.buildLeaveDays = buildLeaveDays;
function portionToDays(p) {
    return p === 'FULL' ? 1 : 0.5;
}
function dateKey(s) {
    return s.slice(0, 10);
}
function parseLocalDate(s) {
    const [y, m, d] = dateKey(s).split('-').map(Number);
    return new Date(y, (m || 1) - 1, d || 1);
}
function isWeekend(d) {
    const day = d.getDay();
    return day === 0 || day === 6;
}
function toISODate(d) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
}
function buildLeaveDays(startISO, endISO, opts) {
    const defaultPortion = opts.defaultPortion ?? 'FULL';
    const perDay = opts.perDay ?? {};
    const holidaySet = new Set(opts.holidays.map(dateKey));
    const start = parseLocalDate(startISO);
    const end = parseLocalDate(endISO);
    const days = [];
    for (const cursor = new Date(start); cursor <= end; cursor.setDate(cursor.getDate() + 1)) {
        if (isWeekend(cursor))
            continue;
        const iso = toISODate(cursor);
        if (holidaySet.has(iso))
            continue;
        const portion = perDay[iso] ?? defaultPortion;
        days.push({ date: iso, portion, portionDays: portionToDays(portion) });
    }
    const totalDays = days.reduce((sum, d) => sum + d.portionDays, 0);
    return { days, totalDays };
}
//# sourceMappingURL=leaveDays.js.map