"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.taxYearFor = taxYearFor;
exports.currentTaxYear = currentTaxYear;
exports.taxYearByLabel = taxYearByLabel;
exports.taxMonthOf = taxMonthOf;
exports.listTaxYears = listTaxYears;
function buildTaxYear(startYear) {
    const endYear = startYear + 1;
    const shortEnd = String(endYear % 100).padStart(2, '0');
    const label = `${startYear}/${shortEnd}`;
    const start = new Date(Date.UTC(startYear, 3, 6, 0, 0, 0, 0));
    const end = new Date(Date.UTC(endYear, 3, 5, 23, 59, 59, 999));
    return { label, start, end };
}
function taxYearFor(date) {
    const y = date.getUTCFullYear();
    const m = date.getUTCMonth() + 1;
    const d = date.getUTCDate();
    const startYear = m > 4 || (m === 4 && d >= 6) ? y : y - 1;
    return buildTaxYear(startYear);
}
function currentTaxYear(now) {
    return taxYearFor(now);
}
function taxYearByLabel(label) {
    const match = /^(\d{4})\/(\d{2})$/.exec(label);
    if (!match) {
        throw new Error(`Invalid tax year label: "${label}". Expected format YYYY/YY (e.g. '2026/27').`);
    }
    const startYear = parseInt(match[1], 10);
    const expectedShort = String((startYear + 1) % 100).padStart(2, '0');
    if (match[2] !== expectedShort) {
        throw new Error(`Invalid tax year label: "${label}". The short year "${match[2]}" does not follow "${startYear}" (expected "${expectedShort}").`);
    }
    return buildTaxYear(startYear);
}
function taxMonthOf(date, ty) {
    const taxYear = ty ?? taxYearFor(date);
    const msFromStart = date.getTime() - taxYear.start.getTime();
    if (msFromStart < 0) {
        throw new Error('date is before the start of the provided tax year');
    }
    const m = date.getUTCMonth() + 1;
    const d = date.getUTCDate();
    const y = date.getUTCFullYear();
    const startYear = taxYear.start.getUTCFullYear();
    let monthsElapsed;
    if (y === startYear) {
        monthsElapsed = (m - 4);
    }
    else {
        monthsElapsed = (m - 4) + 12;
    }
    if (d < 6) {
        monthsElapsed -= 1;
    }
    return monthsElapsed + 1;
}
function listTaxYears(endingTaxYear, count) {
    const endStartYear = endingTaxYear.start.getUTCFullYear();
    const result = [];
    for (let i = 0; i < count; i++) {
        result.push(buildTaxYear(endStartYear - i));
    }
    return result;
}
//# sourceMappingURL=taxYear.js.map