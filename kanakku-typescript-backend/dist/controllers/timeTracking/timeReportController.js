"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getTimeSummaryReport = getTimeSummaryReport;
const client_1 = require("@prisma/client");
const prisma_1 = require("../../lib/prisma");
const tenantScope_1 = require("../../lib/tenantScope");
const rate_1 = require("../../lib/timeTracking/rate");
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
async function getTimeSummaryReport(req, res) {
    try {
        const tenantId = (0, tenantScope_1.requireUserId)(req);
        const actor = req.actor;
        if (!actor)
            throw new tenantScope_1.UnauthorizedError();
        const from = parseDate(req.query.from);
        const to = parseDate(req.query.to);
        if (!from || !to) {
            res.status(400).json({ success: false, message: '`from` and `to` query params are required (ISO date strings)' });
            return;
        }
        const toEndOfDay = new Date(Date.UTC(to.getUTCFullYear(), to.getUTCMonth(), to.getUTCDate(), 23, 59, 59, 999));
        const requestedStatus = String(req.query.status ?? 'APPROVED').toUpperCase();
        const validStatuses = Object.values(client_1.TimesheetStatus);
        if (!validStatuses.includes(requestedStatus)) {
            res.status(400).json({
                success: false,
                message: `status must be one of: ${validStatuses.join(', ')}`,
            });
            return;
        }
        const status = requestedStatus;
        const canSeeOthers = isAdminOrOwner(actor) || hasOthersView(req);
        let employeeUserIdFilter;
        if (req.query.employeeUserId && typeof req.query.employeeUserId === 'string') {
            if (canSeeOthers) {
                employeeUserIdFilter = req.query.employeeUserId;
            }
            else {
                employeeUserIdFilter = actor.userId;
            }
        }
        else {
            if (!canSeeOthers) {
                employeeUserIdFilter = actor.userId;
            }
        }
        const projectIdFilter = req.query.projectId && typeof req.query.projectId === 'string'
            ? req.query.projectId
            : undefined;
        const entries = await prisma_1.prisma.timeEntry.findMany({
            where: {
                date: { gte: from, lte: toEndOfDay },
                ...(projectIdFilter ? { projectId: projectIdFilter } : {}),
                timesheet: {
                    userId: tenantId,
                    status,
                    ...(employeeUserIdFilter ? { employeeUserId: employeeUserIdFilter } : {}),
                },
            },
            include: {
                timesheet: {
                    select: {
                        employeeUserId: true,
                        employee: { select: { firstName: true, lastName: true } },
                    },
                },
                project: {
                    select: { id: true, name: true, billingRate: true },
                },
            },
        });
        const pairs = Array.from(new Map(entries.map((e) => [
            `${e.timesheet.employeeUserId}:${e.projectId}`,
            { employeeUserId: e.timesheet.employeeUserId, projectId: e.projectId },
        ])).values());
        let memberRateMap = new Map();
        if (pairs.length > 0) {
            const memberRows = await prisma_1.prisma.projectMember.findMany({
                where: {
                    userId: tenantId,
                    projectId: { in: [...new Set(pairs.map((p) => p.projectId))] },
                    employeeUserId: { in: [...new Set(pairs.map((p) => p.employeeUserId))] },
                },
                select: { projectId: true, employeeUserId: true, billingRate: true },
            });
            for (const m of memberRows) {
                const key = `${m.employeeUserId}:${m.projectId}`;
                memberRateMap.set(key, m.billingRate !== null ? Number(m.billingRate) : null);
            }
        }
        const byProject = new Map();
        const byEmployee = new Map();
        let totalHours = 0;
        let totalBillableHours = 0;
        let totalAmount = 0;
        for (const entry of entries) {
            const hours = Number(entry.hours);
            const billable = entry.billable;
            const employeeUserId = entry.timesheet.employeeUserId;
            const projectId = entry.projectId;
            const rateKey = `${employeeUserId}:${projectId}`;
            const memberRate = memberRateMap.has(rateKey) ? memberRateMap.get(rateKey) : null;
            const projectRate = entry.project.billingRate !== null ? Number(entry.project.billingRate) : null;
            const rate = (0, rate_1.resolveEntryRate)({ memberRate, projectRate });
            const amount = hours * rate;
            if (!byProject.has(projectId)) {
                byProject.set(projectId, {
                    projectId,
                    projectName: entry.project.name,
                    hours: 0,
                    billableHours: 0,
                    amount: 0,
                });
            }
            const pRow = byProject.get(projectId);
            pRow.hours += hours;
            if (billable)
                pRow.billableHours += hours;
            pRow.amount += amount;
            if (!byEmployee.has(employeeUserId)) {
                const emp = entry.timesheet.employee;
                const empName = emp
                    ? `${emp.firstName}${emp.lastName ? ` ${emp.lastName}` : ''}`.trim()
                    : employeeUserId;
                byEmployee.set(employeeUserId, {
                    employeeUserId,
                    employeeName: empName,
                    hours: 0,
                    billableHours: 0,
                    amount: 0,
                });
            }
            const eRow = byEmployee.get(employeeUserId);
            eRow.hours += hours;
            if (billable)
                eRow.billableHours += hours;
            eRow.amount += amount;
            totalHours += hours;
            if (billable)
                totalBillableHours += hours;
            totalAmount += amount;
        }
        const round2 = (n) => Math.round(n * 100) / 100;
        const byProjectArr = Array.from(byProject.values()).map((r) => ({
            ...r,
            hours: round2(r.hours),
            billableHours: round2(r.billableHours),
            amount: round2(r.amount),
        }));
        const byEmployeeArr = Array.from(byEmployee.values()).map((r) => ({
            ...r,
            hours: round2(r.hours),
            billableHours: round2(r.billableHours),
            amount: round2(r.amount),
        }));
        res.json({
            success: true,
            data: {
                byProject: byProjectArr,
                byEmployee: byEmployeeArr,
                totals: {
                    hours: round2(totalHours),
                    billableHours: round2(totalBillableHours),
                    amount: round2(totalAmount),
                },
            },
        });
    }
    catch (err) {
        handleError(res, err, 'Failed to generate time summary report');
    }
}
module.exports = { getTimeSummaryReport };
module.exports.getTimeSummaryReport = getTimeSummaryReport;
//# sourceMappingURL=timeReportController.js.map