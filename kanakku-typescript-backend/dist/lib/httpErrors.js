"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.handleLedgerError = handleLedgerError;
const buildLines_1 = require("./ledger/buildLines");
function handleLedgerError(res, err) {
    if (err instanceof buildLines_1.PeriodLockedError) {
        res.status(423).json({ success: false, message: err.message });
        return true;
    }
    if (err instanceof buildLines_1.LedgerError) {
        res.status(400).json({ success: false, message: err.message });
        return true;
    }
    return false;
}
//# sourceMappingURL=httpErrors.js.map