"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.utcDateFloor = utcDateFloor;
exports.shouldPost = shouldPost;
function utcDateFloor(d) {
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}
function shouldPost(settings, date) {
    if (!settings || !settings.ledgerInitialized || !settings.goLiveDate)
        return false;
    return utcDateFloor(date) >= utcDateFloor(settings.goLiveDate);
}
//# sourceMappingURL=postingGate.js.map