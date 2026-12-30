"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.explainedBankFields = explainedBankFields;
function explainedBankFields(params) {
    return {
        explainStatus: 'EXPLAINED',
        isReconciled: params.posted,
        postedSourceType: params.postedSourceType ?? null,
        postedSourceId: params.postedSourceId ?? null,
        approvedById: params.approvedById ?? null,
        approvedAt: params.approvedAt ?? null,
    };
}
//# sourceMappingURL=explainedBankFields.js.map