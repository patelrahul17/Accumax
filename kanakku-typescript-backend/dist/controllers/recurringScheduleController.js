"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createSchedule = createSchedule;
exports.listSchedules = listSchedules;
exports.getSchedule = getSchedule;
exports.updateSchedule = updateSchedule;
exports.pauseSchedule = pauseSchedule;
exports.resumeSchedule = resumeSchedule;
exports.endSchedule = endSchedule;
exports.runScheduleNow = runScheduleNow;
exports.listOccurrences = listOccurrences;
const client_1 = require("@prisma/client");
const prisma_1 = require("../lib/prisma");
const tenantScope_1 = require("../lib/tenantScope");
const contactIdentity_1 = require("../lib/contacts/contactIdentity");
const schedule_1 = require("../lib/recurring/schedule");
const runner_1 = require("../lib/recurring/runner");
const VALID_REPEAT = new Set(['day', 'week', 'month', 'year', 'custom']);
const VALID_INTERVAL = new Set(['day', 'week', 'month', 'year']);
function parseRepeatEvery(raw) {
    return typeof raw === 'string' && VALID_REPEAT.has(raw)
        ? raw
        : undefined;
}
function parseIntervalType(raw) {
    return typeof raw === 'string' && VALID_INTERVAL.has(raw)
        ? raw
        : null;
}
function cadenceOf(s) {
    return {
        repeatEvery: s.repeatEvery ?? 'month',
        customIntervalNumber: s.customIntervalNumber ?? undefined,
        customIntervalType: s.customIntervalType ?? undefined,
    };
}
function toDate(raw) {
    if (raw == null || raw === '')
        return null;
    const d = new Date(raw);
    return Number.isNaN(d.getTime()) ? null : d;
}
function toDecimalOrNull(raw) {
    if (raw == null || raw === '')
        return null;
    try {
        return new client_1.Prisma.Decimal(raw);
    }
    catch {
        return null;
    }
}
function toDecimal(raw, fallback = 0) {
    return toDecimalOrNull(raw) ?? new client_1.Prisma.Decimal(fallback);
}
function toIntOrNull(raw) {
    if (raw == null || raw === '')
        return null;
    const n = Number(raw);
    return Number.isFinite(n) ? Math.trunc(n) : null;
}
function fail(res, status, message) {
    res.status(status).json({ success: false, message });
}
function handleErr(res, err, fallbackMsg) {
    if (err instanceof tenantScope_1.UnauthorizedError) {
        res.status(401).json({ success: false, message: err.message });
        return;
    }
    console.error(`${fallbackMsg}:`, err);
    res.status(500).json({ success: false, message: fallbackMsg });
}
async function createSchedule(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const body = req.body;
        const startOn = toDate(body.startOn);
        if (!startOn) {
            fail(res, 400, 'startOn is required and must be a valid date.');
            return;
        }
        const repeatEvery = parseRepeatEvery(body.repeatEvery) ?? 'month';
        if (repeatEvery === 'custom') {
            const n = toIntOrNull(body.customIntervalNumber);
            const t = parseIntervalType(body.customIntervalType);
            if (!n || n < 1 || !t) {
                fail(res, 400, 'custom cadence requires customIntervalNumber (>=1) and customIntervalType.');
                return;
            }
        }
        if (body.items == null) {
            fail(res, 400, 'items (line-item template) is required.');
            return;
        }
        const requestedStatus = typeof body.status === 'string' ? body.status.toUpperCase() : '';
        const status = requestedStatus === 'DRAFT' ? 'DRAFT' : 'ACTIVE';
        const created = await prisma_1.prisma.recurringInvoiceSchedule.create({
            data: {
                userId,
                name: typeof body.name === 'string' ? body.name : null,
                contactId: typeof body.contactId === 'string' ? body.contactId : null,
                currencyCode: typeof body.currencyCode === 'string' ? body.currencyCode : null,
                taxTreatment: typeof body.taxTreatment === 'string'
                    ? body.taxTreatment
                    : undefined,
                items: body.items,
                taxableAmount: toDecimal(body.taxableAmount),
                totalDiscount: toDecimalOrNull(body.totalDiscount),
                totalTax: toDecimalOrNull(body.totalTax),
                roundOff: toDecimalOrNull(body.roundOff),
                TotalAmount: toDecimal(body.TotalAmount),
                notes: typeof body.notes === 'string' ? body.notes : null,
                termsAndCondition: typeof body.termsAndCondition === 'string' ? body.termsAndCondition : null,
                signatureId: typeof body.signatureId === 'string' ? body.signatureId : null,
                billFrom: typeof body.billFrom === 'string' ? body.billFrom : null,
                repeatEvery: repeatEvery,
                customIntervalNumber: toIntOrNull(body.customIntervalNumber),
                customIntervalType: parseIntervalType(body.customIntervalType),
                startOn,
                endsOn: toDate(body.endsOn),
                neverExpire: body.neverExpire === true || body.neverExpire === 'true',
                maxOccurrences: toIntOrNull(body.maxOccurrences),
                status: status,
                nextRunDate: startOn,
                occurrencesCount: 0,
            },
        });
        res.status(201).json({ success: true, data: created });
    }
    catch (err) {
        handleErr(res, err, 'Failed to create recurring schedule');
    }
}
async function listSchedules(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const page = Math.max(1, parseInt(req.query.page ?? '1', 10));
        const limit = Math.min(100, Math.max(1, parseInt(req.query.limit ?? '10', 10)));
        const search = (req.query.search ?? '').trim();
        const where = { userId };
        if (search) {
            where.name = { contains: search };
        }
        const [rows, total] = await Promise.all([
            prisma_1.prisma.recurringInvoiceSchedule.findMany({
                where,
                orderBy: { createdAt: 'desc' },
                skip: (page - 1) * limit,
                take: limit,
                include: {
                    contact: {
                        select: { id: true, firstName: true, lastName: true, organisation: true },
                    },
                },
            }),
            prisma_1.prisma.recurringInvoiceSchedule.count({ where }),
        ]);
        const data = rows.map((s) => ({
            id: s.id,
            name: s.name,
            customer: s.contact
                ? { id: s.contact.id, name: (0, contactIdentity_1.resolveDisplayName)(s.contact) }
                : null,
            repeatEvery: s.repeatEvery,
            customIntervalNumber: s.customIntervalNumber,
            customIntervalType: s.customIntervalType,
            nextRunDate: s.nextRunDate,
            lastRunDate: s.lastRunDate,
            status: s.status,
            occurrencesCount: s.occurrencesCount,
            TotalAmount: s.TotalAmount,
        }));
        res.json({
            success: true,
            data: {
                schedules: data,
                pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
            },
        });
    }
    catch (err) {
        handleErr(res, err, 'Failed to list recurring schedules');
    }
}
async function getSchedule(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const schedule = await prisma_1.prisma.recurringInvoiceSchedule.findFirst({
            where: { id, userId },
            include: {
                contact: {
                    select: { id: true, firstName: true, lastName: true, organisation: true },
                },
            },
        });
        if (!schedule) {
            fail(res, 404, 'Recurring schedule not found');
            return;
        }
        res.json({
            success: true,
            data: {
                ...schedule,
                customer: schedule.contact
                    ? { id: schedule.contact.id, name: (0, contactIdentity_1.resolveDisplayName)(schedule.contact) }
                    : null,
            },
        });
    }
    catch (err) {
        handleErr(res, err, 'Failed to get recurring schedule');
    }
}
async function updateSchedule(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const body = req.body;
        const existing = await prisma_1.prisma.recurringInvoiceSchedule.findFirst({
            where: { id, userId },
        });
        if (!existing) {
            fail(res, 404, 'Recurring schedule not found');
            return;
        }
        const data = {};
        if (body.name !== undefined)
            data.name = typeof body.name === 'string' ? body.name : null;
        if (body.contactId !== undefined)
            data.contact =
                typeof body.contactId === 'string'
                    ? { connect: { id: body.contactId } }
                    : { disconnect: true };
        if (body.currencyCode !== undefined)
            data.currencyCode = typeof body.currencyCode === 'string' ? body.currencyCode : null;
        if (body.taxTreatment !== undefined && typeof body.taxTreatment === 'string')
            data.taxTreatment = body.taxTreatment;
        if (body.items !== undefined)
            data.items = body.items;
        if (body.taxableAmount !== undefined)
            data.taxableAmount = toDecimal(body.taxableAmount);
        if (body.totalDiscount !== undefined)
            data.totalDiscount = toDecimalOrNull(body.totalDiscount);
        if (body.totalTax !== undefined)
            data.totalTax = toDecimalOrNull(body.totalTax);
        if (body.roundOff !== undefined)
            data.roundOff = toDecimalOrNull(body.roundOff);
        if (body.TotalAmount !== undefined)
            data.TotalAmount = toDecimal(body.TotalAmount);
        if (body.notes !== undefined)
            data.notes = typeof body.notes === 'string' ? body.notes : null;
        if (body.termsAndCondition !== undefined)
            data.termsAndCondition = typeof body.termsAndCondition === 'string' ? body.termsAndCondition : null;
        if (body.signatureId !== undefined)
            data.signatureId = typeof body.signatureId === 'string' ? body.signatureId : null;
        if (body.billFrom !== undefined)
            data.billFrom = typeof body.billFrom === 'string' ? body.billFrom : null;
        if (body.endsOn !== undefined)
            data.endsOn = toDate(body.endsOn);
        if (body.neverExpire !== undefined)
            data.neverExpire = body.neverExpire === true || body.neverExpire === 'true';
        if (body.maxOccurrences !== undefined)
            data.maxOccurrences = toIntOrNull(body.maxOccurrences);
        let cadenceChanged = false;
        if (body.repeatEvery !== undefined) {
            const re = parseRepeatEvery(body.repeatEvery);
            if (re) {
                data.repeatEvery = re;
                cadenceChanged = true;
            }
        }
        if (body.customIntervalNumber !== undefined) {
            data.customIntervalNumber = toIntOrNull(body.customIntervalNumber);
            cadenceChanged = true;
        }
        if (body.customIntervalType !== undefined) {
            data.customIntervalType = parseIntervalType(body.customIntervalType);
            cadenceChanged = true;
        }
        let startChanged = false;
        let newStartOn = existing.startOn;
        if (body.startOn !== undefined) {
            const d = toDate(body.startOn);
            if (!d) {
                fail(res, 400, 'startOn must be a valid date.');
                return;
            }
            data.startOn = d;
            newStartOn = d;
            startChanged = true;
        }
        if ((cadenceChanged || startChanged) && existing.occurrencesCount === 0) {
            data.nextRunDate = newStartOn;
        }
        const updated = await prisma_1.prisma.recurringInvoiceSchedule.update({
            where: { id },
            data,
        });
        res.json({ success: true, data: updated });
    }
    catch (err) {
        handleErr(res, err, 'Failed to update recurring schedule');
    }
}
async function loadOwned(req, id) {
    const userId = (0, tenantScope_1.requireUserId)(req);
    return prisma_1.prisma.recurringInvoiceSchedule.findFirst({ where: { id, userId } });
}
async function pauseSchedule(req, res) {
    try {
        const { id } = req.params;
        const s = await loadOwned(req, id);
        if (!s) {
            fail(res, 404, 'Recurring schedule not found');
            return;
        }
        if (s.status !== 'ACTIVE') {
            fail(res, 409, `Only an ACTIVE schedule can be paused (current status: ${s.status}).`);
            return;
        }
        const updated = await prisma_1.prisma.recurringInvoiceSchedule.update({
            where: { id },
            data: { status: 'PAUSED' },
        });
        res.json({ success: true, data: updated });
    }
    catch (err) {
        handleErr(res, err, 'Failed to pause recurring schedule');
    }
}
async function resumeSchedule(req, res) {
    try {
        const { id } = req.params;
        const s = await loadOwned(req, id);
        if (!s) {
            fail(res, 404, 'Recurring schedule not found');
            return;
        }
        if (s.status !== 'PAUSED') {
            fail(res, 409, `Only a PAUSED schedule can be resumed (current status: ${s.status}).`);
            return;
        }
        const nextRunDate = (0, schedule_1.reanchorOnResume)({ nextRunDate: s.nextRunDate, cadence: cadenceOf(s) }, new Date());
        const updated = await prisma_1.prisma.recurringInvoiceSchedule.update({
            where: { id },
            data: {
                status: 'ACTIVE',
                nextRunDate,
            },
        });
        res.json({ success: true, data: updated });
    }
    catch (err) {
        handleErr(res, err, 'Failed to resume recurring schedule');
    }
}
async function endSchedule(req, res) {
    try {
        const { id } = req.params;
        const s = await loadOwned(req, id);
        if (!s) {
            fail(res, 404, 'Recurring schedule not found');
            return;
        }
        if (s.status !== 'ACTIVE' && s.status !== 'PAUSED') {
            fail(res, 409, `Only an ACTIVE or PAUSED schedule can be ended (current status: ${s.status}).`);
            return;
        }
        const updated = await prisma_1.prisma.recurringInvoiceSchedule.update({
            where: { id },
            data: {
                status: 'ENDED',
                nextRunDate: null,
            },
        });
        res.json({ success: true, data: updated });
    }
    catch (err) {
        handleErr(res, err, 'Failed to end recurring schedule');
    }
}
async function runScheduleNow(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const s = await prisma_1.prisma.recurringInvoiceSchedule.findFirst({ where: { id, userId } });
        if (!s) {
            fail(res, 404, 'Recurring schedule not found');
            return;
        }
        if (s.status !== 'ACTIVE') {
            fail(res, 409, `Only an ACTIVE schedule can be run (current status: ${s.status}).`);
            return;
        }
        const runDate = new Date();
        const { invoice, updated } = await prisma_1.prisma.$transaction(async (tx) => {
            const result = await (0, runner_1.generateInvoiceFromSchedule)(tx, s, runDate);
            const advance = (0, schedule_1.advanceAfterRun)({
                startOn: s.startOn,
                endsOn: s.endsOn,
                neverExpire: s.neverExpire,
                maxOccurrences: s.maxOccurrences,
                occurrencesCount: s.occurrencesCount,
                cadence: cadenceOf(s),
            }, runDate);
            const sched = await tx.recurringInvoiceSchedule.update({
                where: { id },
                data: {
                    occurrencesCount: advance.occurrencesCount,
                    lastRunDate: runDate,
                    nextRunDate: advance.nextRunDate,
                    status: advance.status,
                },
            });
            return { invoice: result, updated: sched };
        });
        res.status(201).json({
            success: true,
            data: { schedule: updated, invoice },
        });
    }
    catch (err) {
        handleErr(res, err, 'Failed to run recurring schedule');
    }
}
async function listOccurrences(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const s = await prisma_1.prisma.recurringInvoiceSchedule.findFirst({
            where: { id, userId },
            select: { id: true },
        });
        if (!s) {
            fail(res, 404, 'Recurring schedule not found');
            return;
        }
        const rows = await prisma_1.prisma.invoice.findMany({
            where: { recurringScheduleId: id, userId, isDeleted: false },
            orderBy: { createdAt: 'desc' },
            select: {
                id: true,
                invoiceNumber: true,
                invoiceDate: true,
                status: true,
                TotalAmount: true,
            },
        });
        res.json({
            success: true,
            data: {
                occurrences: rows.map((r) => ({
                    id: r.id,
                    invoiceNumber: r.invoiceNumber,
                    date: r.invoiceDate,
                    status: r.status,
                    total: r.TotalAmount,
                })),
            },
        });
    }
    catch (err) {
        handleErr(res, err, 'Failed to list schedule occurrences');
    }
}
//# sourceMappingURL=recurringScheduleController.js.map