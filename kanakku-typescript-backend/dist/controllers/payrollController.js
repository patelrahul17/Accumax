"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.validateProfileInput = validateProfileInput;
exports.computeLineTotals = computeLineTotals;
exports.listProfiles = listProfiles;
exports.createProfile = createProfile;
exports.updateProfile = updateProfile;
exports.deleteProfile = deleteProfile;
exports.listRuns = listRuns;
exports.getRun = getRun;
exports.createRun = createRun;
exports.updateRun = updateRun;
exports.finalizeRun = finalizeRun;
exports.voidRun = voidRun;
const prisma_1 = require("../lib/prisma");
const tenantScope_1 = require("../lib/tenantScope");
const taxYear_1 = require("../lib/payroll/taxYear");
const payRunPosting_1 = require("../lib/payroll/payRunPosting");
function validateProfileInput(p) {
    if (!p.employeeUserId) {
        return { ok: false, errors: { employeeUserId: 'Employee is required.' } };
    }
    if (p.defaultGross != null && Number(p.defaultGross) < 0) {
        return { ok: false, errors: { defaultGross: 'Default gross must be zero or positive.' } };
    }
    return { ok: true };
}
async function assertTenantEmployee(tenantId, employeeUserId) {
    const person = await prisma_1.prisma.user.findFirst({
        where: {
            id: employeeUserId,
            isDeleted: false,
            OR: [
                { id: tenantId },
                { ownerId: tenantId },
            ],
        },
        select: { id: true },
    });
    return !!person;
}
const payrollProfileDelegate = prisma_1.prisma.payrollProfile;
const payRunDelegate = prisma_1.prisma.payRun;
const payRunLineDelegate = prisma_1.prisma.payRunLine;
function computeLineTotals(gross, deductionLines) {
    const deductions = deductionLines.reduce((s, d) => s + Number(d.amount || 0), 0);
    if (deductions > gross)
        throw Object.assign(new Error('Deductions exceed gross pay.'), { status: 400 });
    return { deductions, net: gross - deductions };
}
async function resolvePayrollAccountIds(userId) {
    const accts = await prisma_1.prisma.account.findMany({
        where: { userId, code: { in: ['9230', '9260', '9270'] }, isDeleted: false },
        select: { id: true, code: true },
    });
    const byCode = Object.fromEntries(accts.map((a) => [a.code, a.id]));
    if (!byCode['9230'] || !byCode['9260'] || !byCode['9270']) {
        throw new Error('Payroll accounts (9230/9260/9270) are not initialized. Run the payroll-accounts backfill or prisma import.');
    }
    return { wages: byCode['9230'], netPayable: byCode['9260'], deductionsPayable: byCode['9270'] };
}
async function listProfiles(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const profiles = await payrollProfileDelegate.findMany({
            where: { userId, isDeleted: false },
            include: {
                employee: { select: { id: true, firstName: true, lastName: true, email: true } },
            },
            orderBy: { createdAt: 'desc' },
        });
        res.json({ success: true, data: profiles });
    }
    catch (err) {
        const status = err.status ?? 500;
        res.status(status).json({ success: false, message: err.message });
    }
}
async function createProfile(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const body = req.body;
        const v = validateProfileInput(body);
        if (!v.ok) {
            res.status(400).json({ success: false, message: 'Validation failed.', errors: v.errors });
            return;
        }
        if (!(await assertTenantEmployee(userId, body.employeeUserId))) {
            res.status(400).json({
                success: false,
                message: 'Validation failed.',
                errors: { employeeUserId: 'Employee not found in your workspace.' },
            });
            return;
        }
        const existing = await payrollProfileDelegate.findFirst({
            where: { userId, employeeUserId: body.employeeUserId, isDeleted: false },
            select: { id: true },
        });
        if (existing) {
            res.status(409).json({ success: false, message: 'A payroll profile already exists for this employee.' });
            return;
        }
        const profile = await payrollProfileDelegate.create({
            data: {
                userId,
                employeeUserId: body.employeeUserId,
                ...(body.defaultGross != null ? { defaultGross: String(body.defaultGross) } : {}),
                ...(body.payFrequency !== undefined ? { payFrequency: body.payFrequency } : {}),
                isActive: body.isActive ?? true,
            },
        });
        res.status(201).json({ success: true, data: profile });
    }
    catch (err) {
        const status = err.status ?? 500;
        res.status(status).json({ success: false, message: err.message });
    }
}
async function updateProfile(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const body = req.body;
        if (body.defaultGross != null && Number(body.defaultGross) < 0) {
            res.status(400).json({
                success: false,
                message: 'Validation failed.',
                errors: { defaultGross: 'Default gross must be zero or positive.' },
            });
            return;
        }
        const existing = await payrollProfileDelegate.findFirst({
            where: { id, userId, isDeleted: false },
            select: { id: true },
        });
        if (!existing) {
            res.status(404).json({ success: false, message: 'Profile not found.' });
            return;
        }
        const profile = await payrollProfileDelegate.update({
            where: { id },
            data: {
                ...(body.defaultGross !== undefined
                    ? { defaultGross: body.defaultGross != null ? String(body.defaultGross) : null }
                    : {}),
                ...(body.payFrequency !== undefined ? { payFrequency: body.payFrequency } : {}),
                ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
            },
        });
        res.json({ success: true, data: profile });
    }
    catch (err) {
        const status = err.status ?? 500;
        res.status(status).json({ success: false, message: err.message });
    }
}
async function deleteProfile(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const existing = await payrollProfileDelegate.findFirst({
            where: { id, userId, isDeleted: false },
            select: { id: true },
        });
        if (!existing) {
            res.status(404).json({ success: false, message: 'Profile not found.' });
            return;
        }
        await payrollProfileDelegate.update({
            where: { id },
            data: { isDeleted: true },
        });
        res.json({ success: true });
    }
    catch (err) {
        const status = err.status ?? 500;
        res.status(status).json({ success: false, message: err.message });
    }
}
async function listRuns(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const taxYear = req.query.taxYear || undefined;
        const runs = await payRunDelegate.findMany({
            where: { userId, isDeleted: false, ...(taxYear ? { taxYearLabel: taxYear } : {}) },
            include: { lines: { select: { net: true } } },
            orderBy: [{ taxYearLabel: 'desc' }, { taxMonth: 'desc' }],
        });
        res.json({ success: true, data: runs });
    }
    catch (err) {
        const status = err.status ?? 500;
        res.status(status).json({ success: false, message: err.message });
    }
}
async function getRun(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const run = await payRunDelegate.findFirst({
            where: { id: req.params.id, userId, isDeleted: false },
            include: {
                lines: {
                    include: { employee: { select: { id: true, firstName: true, lastName: true } } },
                },
            },
        });
        if (!run) {
            res.status(404).json({ success: false, message: 'Pay run not found.' });
            return;
        }
        res.json({ success: true, data: run });
    }
    catch (err) {
        const status = err.status ?? 500;
        res.status(status).json({ success: false, message: err.message });
    }
}
async function createRun(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { taxYearLabel, taxMonth } = req.body;
        if (!taxYearLabel || !taxMonth || taxMonth < 1 || taxMonth > 12) {
            res.status(400).json({
                success: false,
                message: 'Validation failed.',
                errors: { taxMonth: 'taxYearLabel and taxMonth (1-12) are required.' },
            });
            return;
        }
        let ty;
        try {
            ty = (0, taxYear_1.taxYearByLabel)(taxYearLabel);
        }
        catch {
            res.status(400).json({ success: false, message: 'Invalid tax year label.' });
            return;
        }
        const dup = await payRunDelegate.findFirst({
            where: { userId, taxYearLabel, taxMonth, isDeleted: false, status: { not: 'VOID' } },
            select: { id: true },
        });
        if (dup) {
            res.status(409).json({ success: false, message: 'A pay run already exists for this period.' });
            return;
        }
        const tyStartYear = ty.start.getUTCFullYear();
        const tyStartMonth = ty.start.getUTCMonth();
        const periodStart = new Date(Date.UTC(tyStartYear, tyStartMonth + (taxMonth - 1), 6));
        const periodEnd = new Date(Date.UTC(tyStartYear, tyStartMonth + taxMonth, 5));
        const profiles = await payrollProfileDelegate.findMany({
            where: { userId, isActive: true, isDeleted: false },
            select: { employeeUserId: true, defaultGross: true },
        });
        let run;
        try {
            run = await payRunDelegate.create({
                data: {
                    userId,
                    taxYearLabel,
                    taxMonth,
                    periodStart,
                    periodEnd,
                    status: 'DRAFT',
                    lines: {
                        create: profiles.map((p) => {
                            const gross = p.defaultGross != null ? Number(p.defaultGross) : 0;
                            return {
                                employeeUserId: p.employeeUserId,
                                gross: String(gross),
                                deductions: '0',
                                net: String(gross),
                                deductionLines: [],
                            };
                        }),
                    },
                },
                include: { lines: true },
            });
        }
        catch (createErr) {
            if (createErr.code === 'P2002') {
                res.status(409).json({ success: false, message: 'A pay run already exists for this period.' });
                return;
            }
            throw createErr;
        }
        res.status(201).json({ success: true, data: run });
    }
    catch (err) {
        const status = err.status ?? 500;
        res.status(status).json({ success: false, message: err.message });
    }
}
async function updateRun(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const run = await payRunDelegate.findFirst({
            where: { id: req.params.id, userId, isDeleted: false },
            select: { id: true, status: true },
        });
        if (!run) {
            res.status(404).json({ success: false, message: 'Pay run not found.' });
            return;
        }
        if (run.status !== 'DRAFT') {
            res.status(409).json({ success: false, message: 'Only DRAFT runs can be edited.' });
            return;
        }
        const lines = req.body.lines || [];
        for (const line of lines) {
            if (!(await assertTenantEmployee(userId, line.employeeUserId))) {
                res.status(400).json({
                    success: false,
                    message: 'Validation failed.',
                    errors: { employeeUserId: 'One or more line employees are not in your workspace.' },
                });
                return;
            }
        }
        await prisma_1.prisma.$transaction(async (tx) => {
            await tx.payRunLine.deleteMany({ where: { payRunId: run.id } });
            for (const l of lines) {
                const { deductions, net } = computeLineTotals(Number(l.gross), l.deductionLines || []);
                await tx.payRunLine.create({
                    data: {
                        payRunId: run.id,
                        employeeUserId: l.employeeUserId,
                        gross: String(l.gross),
                        deductions: String(deductions),
                        net: String(net),
                        deductionLines: (l.deductionLines || []),
                        note: l.note ?? null,
                    },
                });
            }
        });
        const updated = await payRunDelegate.findFirst({ where: { id: run.id }, include: { lines: true } });
        res.json({ success: true, data: updated });
    }
    catch (err) {
        if (err.status === 400) {
            res.status(400).json({ success: false, message: err.message });
            return;
        }
        const status = err.status ?? 500;
        res.status(status).json({ success: false, message: err.message });
    }
}
async function finalizeRun(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const run = await payRunDelegate.findFirst({
            where: { id: req.params.id, userId, isDeleted: false },
            include: { lines: true },
        });
        if (!run) {
            res.status(404).json({ success: false, message: 'Pay run not found.' });
            return;
        }
        if (run.status !== 'DRAFT') {
            res.status(409).json({ success: false, message: 'Only DRAFT runs can be finalized.' });
            return;
        }
        if (run.lines.length === 0) {
            res.status(400).json({ success: false, message: 'Cannot finalize an empty run.' });
            return;
        }
        let accts;
        try {
            accts = await resolvePayrollAccountIds(userId);
        }
        catch (e) {
            res.status(400).json({ success: false, message: e.message });
            return;
        }
        try {
            await prisma_1.prisma.$transaction(async (tx) => {
                for (const line of run.lines) {
                    await (0, payRunPosting_1.postPayRunLineAccrual)(tx, {
                        userId,
                        lineId: line.id,
                        date: run.periodEnd,
                        gross: String(line.gross),
                        net: String(line.net),
                        deductions: String(line.deductions),
                        wagesAccountId: accts.wages,
                        netPayableAccountId: accts.netPayable,
                        deductionsPayableAccountId: accts.deductionsPayable,
                    });
                }
                await tx.payRun.update({ where: { id: run.id }, data: { status: 'FINALIZED', finalizedAt: new Date() } });
            });
        }
        catch (txErr) {
            if (txErr.code === 'P2002') {
                res.status(409).json({ success: false, message: 'This pay run is already being finalized or has been finalized.' });
                return;
            }
            throw txErr;
        }
        res.json({ success: true });
    }
    catch (err) {
        const status = err.status ?? 500;
        res.status(status).json({ success: false, message: err.message });
    }
}
async function voidRun(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const run = await payRunDelegate.findFirst({
            where: { id: req.params.id, userId, isDeleted: false },
            include: { lines: { select: { id: true, employeeUserId: true } } },
        });
        if (!run) {
            res.status(404).json({ success: false, message: 'Pay run not found.' });
            return;
        }
        if (run.status !== 'FINALIZED') {
            res.status(409).json({ success: false, message: 'Only FINALIZED runs can be voided.' });
            return;
        }
        const employeeIds = run.lines.map((l) => l.employeeUserId);
        const ty = (0, taxYear_1.taxYearByLabel)(run.taxYearLabel);
        const settlement = await prisma_1.prisma.bankTransaction.findFirst({
            where: {
                isDeleted: false,
                userPaymentReason: 'payroll_settlement',
                payToUserId: { in: employeeIds },
                transactionDate: { gte: ty.start, lte: ty.end },
            },
            select: { id: true },
        });
        if (settlement) {
            res.status(409).json({
                success: false,
                message: 'Cannot void: a salary settlement has been posted for this period. Reverse the settlement first.',
            });
            return;
        }
        await prisma_1.prisma.$transaction(async (tx) => {
            for (const line of run.lines) {
                await (0, payRunPosting_1.reversePayRunLineAccrual)(tx, { userId, lineId: line.id });
            }
            await tx.payRun.update({ where: { id: run.id }, data: { status: 'VOID', voidedAt: new Date() } });
        });
        res.json({ success: true });
    }
    catch (err) {
        const status = err.status ?? 500;
        res.status(status).json({ success: false, message: err.message });
    }
}
//# sourceMappingURL=payrollController.js.map