"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.RunnerNotImplementedError = void 0;
exports.generateInvoiceFromSchedule = generateInvoiceFromSchedule;
exports.runDueSchedules = runDueSchedules;
const client_1 = require("@prisma/client");
const prisma_1 = require("../prisma");
const ledgerPosting_1 = require("../ledger/ledgerPosting");
const stockAdjust_1 = require("../inventory/stockAdjust");
const schedule_1 = require("./schedule");
class RunnerNotImplementedError extends Error {
    notImplemented = true;
    constructor(message = 'Recurring invoice generation is not yet wired.') {
        super(message);
        this.name = 'RunnerNotImplementedError';
    }
}
exports.RunnerNotImplementedError = RunnerNotImplementedError;
const MAX_NUMBER_RETRIES = 8;
async function nextInvoiceNumber(tx, offset) {
    const prefixSetting = await tx.generalSetting.findUnique({ where: { key: 'invoicePrefix' } });
    const prefix = prefixSetting && typeof prefixSetting.value === 'string' ? prefixSetting.value : 'INV-';
    const lastInvoice = await tx.invoice.findFirst({
        where: { invoiceNumber: { not: null }, invoiceType: 'INVOICE' },
        orderBy: { createdAt: 'desc' },
        select: { invoiceNumber: true },
    });
    let lastNumber = 0;
    if (lastInvoice?.invoiceNumber) {
        const m = lastInvoice.invoiceNumber.match(/\d+$/);
        if (m)
            lastNumber = parseInt(m[0], 10);
    }
    return `${prefix}${String(lastNumber + 1 + offset).padStart(6, '0')}`;
}
async function createInvoiceWithNumber(tx, schedule, runDate) {
    const billFrom = schedule.billFrom ?? schedule.userId;
    for (let attempt = 0; attempt < MAX_NUMBER_RETRIES; attempt++) {
        const invoiceNumber = await nextInvoiceNumber(tx, attempt);
        try {
            const created = await tx.invoice.create({
                data: {
                    invoiceNumber,
                    invoiceType: 'INVOICE',
                    status: 'UNPAID',
                    invoiceDate: runDate,
                    userId: schedule.userId,
                    billFrom,
                    ...(schedule.contactId ? { contactId: schedule.contactId } : {}),
                    items: (schedule.items ?? null),
                    taxableAmount: schedule.taxableAmount,
                    TotalAmount: schedule.TotalAmount,
                    vat: schedule.totalTax ?? new client_1.Prisma.Decimal(0),
                    totalDiscount: schedule.totalDiscount ?? new client_1.Prisma.Decimal(0),
                    ...(schedule.taxTreatment
                        ? { taxTreatment: schedule.taxTreatment }
                        : {}),
                    ...(schedule.currencyCode ? { currencyCode: schedule.currencyCode } : {}),
                    ...(schedule.notes != null ? { notes: schedule.notes } : {}),
                    ...(schedule.termsAndCondition != null
                        ? { termsAndCondition: schedule.termsAndCondition }
                        : {}),
                    ...(schedule.signatureId ? { signatureId: schedule.signatureId } : {}),
                    recurringScheduleId: schedule.id,
                    isRecurring: false,
                },
                select: { id: true, invoiceNumber: true },
            });
            return { id: created.id, invoiceNumber: created.invoiceNumber ?? invoiceNumber };
        }
        catch (err) {
            const isUniqueViolation = err instanceof client_1.Prisma.PrismaClientKnownRequestError &&
                err.code === 'P2002' &&
                (Array.isArray(err.meta?.target)
                    ? err.meta.target.some((t) => t.toLowerCase().includes('invoicenumber'))
                    : true);
            if (isUniqueViolation && attempt < MAX_NUMBER_RETRIES - 1)
                continue;
            throw err;
        }
    }
    throw new Error('Could not allocate a unique invoice number after retries.');
}
async function postGeneratedInvoice(tx, invoice, schedule, runDate) {
    const postingTx = tx;
    await (0, ledgerPosting_1.postInvoiceIssued)(postingTx, {
        userId: schedule.userId,
        invoiceId: invoice.id,
        date: runDate,
        total: String(schedule.TotalAmount),
        tax: String(schedule.totalTax ?? 0),
        ...(schedule.currencyCode ? { currencyCode: schedule.currencyCode } : {}),
    });
    let totalCogs = new client_1.Prisma.Decimal(0);
    const items = Array.isArray(schedule.items)
        ? schedule.items
        : [];
    for (const item of items) {
        const productId = item.productId ?? item.id;
        const qty = item.qty != null ? Number(item.qty) : 0;
        if (!productId || !qty)
            continue;
        const product = await tx.product.findUnique({
            where: { id: productId },
            select: { item_type: true },
        });
        if (product?.item_type === 'Service')
            continue;
        const inv = await tx.inventory.findFirst({
            where: { productId, userId: schedule.userId, isDeleted: false },
        });
        if (inv) {
            totalCogs = totalCogs.plus(inv.avgCost.times(new client_1.Prisma.Decimal(qty)));
        }
        await (0, stockAdjust_1.applyStockAdjustment)(tx, {
            productId,
            userId: schedule.userId,
            qtyDelta: -qty,
            type: 'stock_out',
            referenceType: 'invoice',
            referenceId: invoice.id,
            extra: {
                unitId: item.unit ?? null,
                notes: `Stock reduced due to recurring Invoice #${invoice.invoiceNumber}`,
                createdBy: schedule.userId,
            },
        });
    }
    await (0, ledgerPosting_1.postSaleCogs)(postingTx, {
        userId: schedule.userId,
        invoiceId: invoice.id,
        date: runDate,
        cost: totalCogs.toString(),
    });
}
async function generateInvoiceFromSchedule(client, schedule, runDate, _userId) {
    const run = async (tx) => {
        const created = await createInvoiceWithNumber(tx, schedule, runDate);
        await postGeneratedInvoice(tx, created, schedule, runDate);
        return { invoiceId: created.id, invoiceNumber: created.invoiceNumber };
    };
    const maybeClient = client;
    if (typeof maybeClient.$transaction === 'function') {
        return maybeClient.$transaction((tx) => run(tx));
    }
    return run(client);
}
async function runDueSchedules(today = startOfToday(), db = prisma_1.prisma) {
    const due = await db.recurringInvoiceSchedule.findMany({
        where: { status: 'ACTIVE', nextRunDate: { lte: today } },
    });
    const successes = [];
    const failures = [];
    for (const schedule of due) {
        try {
            const status = await db.$transaction(async (tx) => {
                const result = await generateInvoiceFromSchedule(tx, schedule, today);
                const advance = (0, schedule_1.advanceAfterRun)({
                    startOn: schedule.startOn,
                    endsOn: schedule.endsOn,
                    neverExpire: schedule.neverExpire,
                    maxOccurrences: schedule.maxOccurrences,
                    occurrencesCount: schedule.occurrencesCount,
                    cadence: cadenceOf(schedule),
                }, today);
                await tx.recurringInvoiceSchedule.update({
                    where: { id: schedule.id },
                    data: {
                        nextRunDate: advance.nextRunDate,
                        occurrencesCount: advance.occurrencesCount,
                        lastRunDate: today,
                        status: advance.status,
                    },
                });
                return { invoiceNumber: result.invoiceNumber, status: advance.status };
            });
            successes.push({
                scheduleId: schedule.id,
                invoiceNumber: status.invoiceNumber,
                status: status.status,
            });
        }
        catch (err) {
            failures.push({
                scheduleId: schedule.id,
                error: err instanceof Error ? err.message : String(err),
            });
        }
    }
    return { processed: due.length, successes, failures };
}
function cadenceOf(s) {
    return {
        repeatEvery: s.repeatEvery ?? 'month',
        customIntervalNumber: s.customIntervalNumber ?? undefined,
        customIntervalType: s.customIntervalType ?? undefined,
    };
}
function startOfToday() {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
}
//# sourceMappingURL=runner.js.map