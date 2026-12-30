"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.computeNextRun = computeNextRun;
exports.isDue = isDue;
exports.advanceAfterRun = advanceAfterRun;
exports.reanchorOnResume = reanchorOnResume;
function computeNextRun(from, cadence) {
    const next = new Date(from.getTime());
    let interval = 1;
    let unit = 'month';
    if (cadence.repeatEvery === 'custom') {
        interval = cadence.customIntervalNumber ?? 1;
        unit = cadence.customIntervalType ?? 'month';
    }
    else {
        unit = cadence.repeatEvery ?? 'month';
    }
    switch (unit) {
        case 'day':
            next.setUTCDate(next.getUTCDate() + interval);
            break;
        case 'week':
            next.setUTCDate(next.getUTCDate() + 7 * interval);
            break;
        case 'month':
            next.setUTCMonth(next.getUTCMonth() + interval);
            break;
        case 'year':
            next.setUTCFullYear(next.getUTCFullYear() + interval);
            break;
        default:
            next.setUTCMonth(next.getUTCMonth() + interval);
    }
    return next;
}
function isDue(s, today) {
    return (s.status === 'ACTIVE' &&
        s.nextRunDate != null &&
        s.nextRunDate.getTime() <= today.getTime());
}
function advanceAfterRun(s, runDate) {
    const occurrencesCount = s.occurrencesCount + 1;
    const candidateNext = computeNextRun(runDate, s.cadence);
    const reachedMax = s.maxOccurrences != null && occurrencesCount >= s.maxOccurrences;
    const pastEnd = !s.neverExpire &&
        s.endsOn != null &&
        candidateNext.getTime() > s.endsOn.getTime();
    if (reachedMax || pastEnd) {
        return { nextRunDate: null, occurrencesCount, status: 'COMPLETED' };
    }
    return { nextRunDate: candidateNext, occurrencesCount, status: 'ACTIVE' };
}
function reanchorOnResume(s, today) {
    if (s.nextRunDate == null || s.nextRunDate.getTime() < today.getTime()) {
        return computeNextRun(today, s.cadence);
    }
    return s.nextRunDate;
}
//# sourceMappingURL=schedule.js.map