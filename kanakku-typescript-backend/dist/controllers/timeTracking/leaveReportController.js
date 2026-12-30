"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getLeaveSummaryReport = getLeaveSummaryReport;
const prisma_1 = require("../../lib/prisma");
const tenantScope_1 = require("../../lib/tenantScope");
const scope_1 = require("../../lib/timeTracking/scope");
function handleError(res, err, fallback) {
    if (err instanceof tenantScope_1.UnauthorizedError) {
        res.status(err.status).json({ success: false, message: err.message });
        return;
    }
    if (err instanceof scope_1.ForbiddenError) {
        res.status(err.status).json({ success: false, message: err.message });
        return;
    }
    console.error(`${fallback}:`, err);
    res.status(500).json({ success: false, message: fallback });
}
function parseDate(value) {
    if (value === undefined || value === null || value === '')
        return undefined;
    const d = new Date(String(value));
    return Number.isNaN(d.getTime()) ? undefined : d;
}
function hasOthersView(req) {
    const p = req.actor?.perms.get('time-tracking-others');
    return !!(p && (p.allowAll || p.view));
}
function isAdminOrOwner(actor) {
    return actor.isOwner || actor.roleName === 'Admin';
}
async function getLeaveSummaryReport(req, res) {
    try {
        const tenantId = (0, tenantScope_1.requireUserId)(req);
        const actor = req.actor;
        if (!actor)
            throw new tenantScope_1.UnauthorizedError();
        const from = parseDate(req.query.from);
        const to = parseDate(req.query.to);
        if (!from || !to) {
            res.status(400).json({
                success: false,
                message: '`from` and `to` query params are required (ISO date strings)',
            });
            return;
        }
        const toEndOfDay = new Date(Date.UTC(to.getUTCFullYear(), to.getUTCMonth(), to.getUTCDate(), 23, 59, 59, 999));
        const canSeeOthers = isAdminOrOwner(actor) || hasOthersView(req);
        let employeeUserIdFilter;
        if (req.query.employeeUserId && typeof req.query.employeeUserId === 'string') {
            employeeUserIdFilter = canSeeOthers ? req.query.employeeUserId : actor.userId;
        }
        else if (!canSeeOthers) {
            employeeUserIdFilter = actor.userId;
        }
        const leaveTypeIdFilter = req.query.leaveTypeId && typeof req.query.leaveTypeId === 'string'
            ? req.query.leaveTypeId
            : undefined;
        const rows = await prisma_1.prisma.leaveRequestDay.findMany({
            where: {
                date: { gte: from, lte: toEndOfDay },
                leaveRequest: {
                    userId: tenantId,
                    status: 'APPROVED',
                    ...(employeeUserIdFilter ? { employeeUserId: employeeUserIdFilter } : {}),
                    ...(leaveTypeIdFilter ? { leaveTypeId: leaveTypeIdFilter } : {}),
                },
            },
            select: {
                portionDays: true,
                leaveRequest: {
                    select: {
                        employeeUserId: true,
                        leaveTypeId: true,
                        leaveType: { select: { name: true } },
                        employee: { select: { firstName: true, lastName: true } },
                    },
                },
            },
        });
        const byType = new Map();
        const byEmployee = new Map();
        let totalDays = 0;
        for (const r of rows) {
            const days = Number(r.portionDays);
            const lr = r.leaveRequest;
            const leaveTypeId = lr.leaveTypeId;
            const employeeUserId = lr.employeeUserId;
            if (!byType.has(leaveTypeId)) {
                byType.set(leaveTypeId, {
                    leaveTypeId,
                    leaveTypeName: lr.leaveType?.name ?? leaveTypeId,
                    days: 0,
                });
            }
            byType.get(leaveTypeId).days += days;
            if (!byEmployee.has(employeeUserId)) {
                const emp = lr.employee;
                const empName = emp
                    ? `${emp.firstName}${emp.lastName ? ` ${emp.lastName}` : ''}`.trim()
                    : employeeUserId;
                byEmployee.set(employeeUserId, { employeeUserId, employeeName: empName, days: 0 });
            }
            byEmployee.get(employeeUserId).days += days;
            totalDays += days;
        }
        const round1 = (n) => Math.round(n * 10) / 10;
        res.json({
            success: true,
            data: {
                byType: Array.from(byType.values()).map((r) => ({ ...r, days: round1(r.days) })),
                byEmployee: Array.from(byEmployee.values()).map((r) => ({ ...r, days: round1(r.days) })),
                totals: { days: round1(totalDays) },
            },
        });
    }
    catch (err) {
        handleError(res, err, 'Failed to generate leave summary report');
    }
}
module.exports = { getLeaveSummaryReport };
module.exports.getLeaveSummaryReport = getLeaveSummaryReport;
//# sourceMappingURL=leaveReportController.js.map