"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.initialApprovalStatus = initialApprovalStatus;
exports.shouldPostOnCreate = shouldPostOnCreate;
function initialApprovalStatus(approvalsEnabled) {
    return approvalsEnabled ? 'PENDING' : 'NOT_REQUIRED';
}
function shouldPostOnCreate(approvalsEnabled) {
    return !approvalsEnabled;
}
//# sourceMappingURL=approvals.js.map