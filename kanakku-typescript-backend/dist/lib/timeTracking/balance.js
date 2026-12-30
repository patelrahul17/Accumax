"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.computeLeaveBalances = computeLeaveBalances;
function computeLeaveBalances(allocations, approvedDays, year) {
    const usedByType = new Map();
    for (const row of approvedDays) {
        if (row.year !== year)
            continue;
        usedByType.set(row.leaveTypeId, (usedByType.get(row.leaveTypeId) ?? 0) + row.portionDays);
    }
    return allocations.map((a) => {
        const used = usedByType.get(a.leaveTypeId) ?? 0;
        return {
            leaveTypeId: a.leaveTypeId,
            allocated: a.allocatedDays,
            carriedOver: a.carriedOverDays,
            used,
            remaining: a.allocatedDays + a.carriedOverDays - used,
        };
    });
}
//# sourceMappingURL=balance.js.map