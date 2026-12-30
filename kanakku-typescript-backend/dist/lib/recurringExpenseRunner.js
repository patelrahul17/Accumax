"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.runRecurringForExpense = runRecurringForExpense;
exports.runDueRecurringExpenses = runDueRecurringExpenses;
const prisma_1 = require("./prisma");
const recurringInvoiceRunner_1 = require("./recurringInvoiceRunner");
const documentNumbering_1 = require("./documentNumbering");
const ledgerPosting_1 = require("./ledger/ledgerPosting");
const bankAccount_1 = require("./ledger/bankAccount");
function startOfToday() {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
}
async function runRecurringForExpense(expenseId) {
    return await (0, documentNumbering_1.withDocumentNumberRetry)('expenseId', () => prisma_1.prisma.$transaction(async (tx) => {
        const source = await tx.expense.findFirst({
            where: { id: expenseId, isRecurring: true, isDeleted: false },
        });
        if (!source)
            throw new Error('SOURCE_NOT_FOUND');
        if (source.stopped)
            throw new Error('SOURCE_STOPPED');
        const scheduledDate = source.nextRecurringDate ?? startOfToday();
        const newExpenseNumber = await (0, documentNumbering_1.nextDocumentNumber)({
            model: tx.expense,
            field: 'expenseId',
            prefix: 'EXP-',
            tenantWhere: { userId: source.userId },
        });
        const { id: _id, createdAt: _ca, updatedAt: _ua, expenseId: _eid, parentExpense: _pe, lastRecurringDate: _lr, nextRecurringDate: _nr, ...rest } = source;
        const created = await tx.expense.create({
            data: {
                ...rest,
                expenseId: newExpenseNumber,
                parentExpense: source.id,
                expenseDate: scheduledDate,
                isRecurring: false,
                lastRecurringDate: null,
                nextRecurringDate: null,
            },
        });
        const advancedNext = (0, recurringInvoiceRunner_1.getNextRecurringDate)(scheduledDate, source);
        await tx.expense.update({
            where: { id: source.id },
            data: {
                lastRecurringDate: scheduledDate,
                nextRecurringDate: advancedNext,
            },
        });
        const mapping = await tx.ledgerAccountMapping.findFirst({
            where: { userId: created.userId, roleKey: 'PURCHASES' },
            select: { accountId: true },
        });
        if (mapping?.accountId) {
            const taxAmount = created.tax != null ? String(created.tax) : '0';
            let paymentModeSlug = null;
            if (created.sourceType === 'BANK' && created.paymentModeId) {
                const pmDoc = await tx.paymentMode.findUnique({
                    where: { id: created.paymentModeId },
                    select: { slug: true },
                });
                paymentModeSlug = pmDoc?.slug ?? null;
            }
            let employeePayableAccountId;
            if (created.sourceType === 'EMPLOYEE_PAID') {
                const owed = await tx.account.findFirst({
                    where: { userId: created.userId, code: '9250', isDeleted: false },
                    select: { id: true },
                });
                if (!owed?.id) {
                    throw new Error('Amounts Owed to Employees account (9250) is not initialized for this company.');
                }
                employeePayableAccountId = owed.id;
            }
            const bankGlAccountId = created.sourceType === 'BANK'
                ? await (0, bankAccount_1.resolveBankGlAccountId)(tx, created.bankId ?? null)
                : null;
            await (0, ledgerPosting_1.postExpense)(tx, {
                userId: created.userId,
                expenseId: created.id,
                date: created.expenseDate,
                total: String(created.amount),
                tax: taxAmount,
                expenseAccountId: mapping.accountId,
                sourceType: created.sourceType ?? null,
                paymentModeSlug,
                bankGlAccountId,
                ...(employeePayableAccountId ? { employeePayableAccountId } : {}),
                ...(created.costCenterId !== undefined ? { costCenterId: created.costCenterId } : {}),
                ...(created.projectId !== undefined ? { projectId: created.projectId } : {}),
                ...(created.currencyCode ? { currencyCode: created.currencyCode } : {}),
                ...(created.exchangeRate != null ? { exchangeRate: created.exchangeRate } : {}),
            });
        }
        return { source, newExpenseId: created.id, nextRecurringDate: advancedNext };
    }));
}
const MAX_CATCHUP_PER_EXPENSE = 480;
async function runDueRecurringExpenses() {
    const today = startOfToday();
    const due = await prisma_1.prisma.expense.findMany({
        where: {
            isRecurring: true,
            isDeleted: false,
            stopped: false,
            parentExpense: null,
            nextRecurringDate: { lte: today },
            OR: [
                { neverExpire: true },
                { endsOn: null },
                { endsOn: { gte: today } },
            ],
        },
        select: { id: true, referenceNo: true },
    });
    const successes = [];
    const failures = [];
    for (const exp of due) {
        try {
            let runs = 0;
            for (;;) {
                const out = await runRecurringForExpense(exp.id);
                successes.push(`${exp.referenceNo ?? exp.id} → ${out.newExpenseId}`);
                runs += 1;
                if (out.nextRecurringDate == null ||
                    out.nextRecurringDate.getTime() > today.getTime() ||
                    runs >= MAX_CATCHUP_PER_EXPENSE) {
                    break;
                }
            }
        }
        catch (err) {
            failures.push({ id: exp.id, error: err instanceof Error ? err.message : String(err) });
        }
    }
    return { processed: due.length, successes, failures };
}
//# sourceMappingURL=recurringExpenseRunner.js.map