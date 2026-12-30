"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createExpense = createExpense;
exports.getAllExpenses = getAllExpenses;
exports.getExpenseById = getExpenseById;
exports.updateExpense = updateExpense;
exports.deleteExpense = deleteExpense;
exports.getRecurringExpenses = getRecurringExpenses;
exports.getExpenseChildren = getExpenseChildren;
exports.runRecurringExpenseNow = runRecurringExpenseNow;
exports.setExpenseRecurringStatus = setExpenseRecurringStatus;
exports.approveExpense = approveExpense;
exports.rejectExpense = rejectExpense;
const client_1 = require("@prisma/client");
const express_validator_1 = require("express-validator");
const prisma_1 = require("../lib/prisma");
const tenantScope_1 = require("../lib/tenantScope");
const contactIdentity_1 = require("../lib/contacts/contactIdentity");
const httpErrors_1 = require("../lib/httpErrors");
const recurringExpenseRunner_1 = require("../lib/recurringExpenseRunner");
const ledgerPosting_1 = require("../lib/ledger/ledgerPosting");
const bankAccount_1 = require("../lib/ledger/bankAccount");
const explainedBankFields_1 = require("../lib/moneyFlow/explainedBankFields");
const approvals_1 = require("../lib/ledger/approvals");
const postingGate_1 = require("../lib/ledger/postingGate");
const expenseFxGuard_1 = require("../lib/ledger/expenseFxGuard");
const money_1 = require("../lib/ledger/money");
function handleUnauthorized(res, err) {
    if (err instanceof tenantScope_1.UnauthorizedError) {
        res.status(err.status).json({ success: false, message: err.message });
        return true;
    }
    return false;
}
function toDecimal(value, fallback = 0) {
    return new client_1.Prisma.Decimal(typeof value === 'number' || typeof value === 'string' ? value : fallback);
}
function asNumber(value, fallback = 0) {
    if (value === null || value === undefined || value === '')
        return fallback;
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
}
function buildBaseUrl(req) {
    return `${req.protocol}://${req.get('host')}/`;
}
function parseCustomFields(input) {
    if (!input)
        return [];
    if (typeof input === 'string') {
        try {
            const parsed = JSON.parse(input);
            return Array.isArray(parsed) ? parsed : [];
        }
        catch {
            return [];
        }
    }
    return Array.isArray(input) ? input : [];
}
async function generateNextExpenseId(tx, prefix = 'EXP-') {
    const last = await tx.expense.findFirst({
        where: { expenseId: { not: null } },
        orderBy: { createdAt: 'desc' },
        select: { expenseId: true },
    });
    let lastNumber = 0;
    if (last?.expenseId) {
        const match = last.expenseId.match(/\d+$/);
        if (match)
            lastNumber = parseInt(match[0], 10);
    }
    return `${prefix}${String(lastNumber + 1).padStart(6, '0')}`;
}
async function postExpenseLedger(tx, expense, userId) {
    const mapping = await tx.ledgerAccountMapping.findFirst({
        where: { userId, roleKey: 'PURCHASES' },
        select: { accountId: true },
    });
    if (!mapping?.accountId)
        return;
    const taxAmount = expense.tax != null ? String(expense.tax) : '0';
    let paymentModeSlug = null;
    if (expense.sourceType === 'BANK' && expense.paymentModeId) {
        const pmDoc = await tx.paymentMode.findUnique({
            where: { id: expense.paymentModeId },
            select: { slug: true },
        });
        paymentModeSlug = pmDoc?.slug ?? null;
    }
    let employeePayableAccountId;
    if (expense.sourceType === 'EMPLOYEE_PAID') {
        const owed = await tx.account.findFirst({
            where: { userId, code: '9250', isDeleted: false },
            select: { id: true },
        });
        if (!owed?.id) {
            throw new Error('Amounts Owed to Employees account (9250) is not initialized for this company. Run prisma:import or the 9250 backfill.');
        }
        employeePayableAccountId = owed.id;
    }
    const bankGlAccountId = expense.sourceType === 'BANK'
        ? await (0, bankAccount_1.resolveBankGlAccountId)(tx, expense.bankId ?? null)
        : null;
    await (0, ledgerPosting_1.postExpense)(tx, {
        userId,
        expenseId: expense.id,
        date: expense.expenseDate ?? new Date(),
        total: String(expense.amount),
        tax: taxAmount,
        expenseAccountId: mapping.accountId,
        sourceType: expense.sourceType ?? null,
        paymentModeSlug,
        bankGlAccountId,
        ...(employeePayableAccountId ? { employeePayableAccountId } : {}),
        ...(expense.costCenterId !== undefined ? { costCenterId: expense.costCenterId } : {}),
        ...(expense.projectId !== undefined ? { projectId: expense.projectId } : {}),
        ...(expense.currencyCode ? { currencyCode: expense.currencyCode } : {}),
        ...(expense.exchangeRate != null ? { exchangeRate: expense.exchangeRate } : {}),
    });
}
async function createExpense(req, res) {
    try {
        const errors = (0, express_validator_1.validationResult)(req);
        if (!errors.isEmpty()) {
            const formattedErrors = {};
            errors.array().forEach((err) => {
                const path = err.path ??
                    err.param ??
                    'general';
                formattedErrors[path] = err.msg;
            });
            res.status(400).json({
                errors: formattedErrors,
            });
            return;
        }
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { referenceNo, amount, expenseDate, paymentMode, paymentStatus, description, expenseCategoryId, sourceType, bankId, supplierId, paidByUserId, customFields = [], currencyCode: rawCurrencyCode, exchangeRate: rawExchangeRate, } = req.body;
        const docCurrencyCode = typeof rawCurrencyCode === 'string' && rawCurrencyCode.trim().length === 3
            ? rawCurrencyCode.trim().toUpperCase()
            : undefined;
        const docExchangeRate = rawExchangeRate != null && rawExchangeRate !== ''
            ? toDecimal(rawExchangeRate)
            : undefined;
        const recurringBody = req.body;
        const isRecurringFlag = recurringBody.isRecurring === true || recurringBody.isRecurring === 'true';
        if (!sourceType || !['BANK', 'PETTY_CASH', 'EMPLOYEE_PAID'].includes(sourceType)) {
            res.status(400).json({
                success: false,
                message: 'Validation failed.',
                errors: {
                    sourceType: 'Invalid source type. Must be BANK, PETTY_CASH or EMPLOYEE_PAID.',
                },
            });
            return;
        }
        if (sourceType === 'EMPLOYEE_PAID') {
            if (!paidByUserId) {
                res.status(400).json({
                    success: false,
                    message: 'Validation failed.',
                    errors: { paidByUserId: 'Paid-by person is required for reimbursable expenses.' },
                });
                return;
            }
            const person = await prisma_1.prisma.user.findFirst({
                where: { id: paidByUserId, isDeleted: false, OR: [{ id: userId }, { ownerId: userId }] },
                select: { id: true },
            });
            if (!person) {
                res.status(400).json({
                    success: false,
                    message: 'Validation failed.',
                    errors: { paidByUserId: 'Paid-by person not found in your workspace.' },
                });
                return;
            }
        }
        if (sourceType === 'BANK' && !bankId) {
            res.status(400).json({
                success: false,
                message: 'Validation failed.',
                errors: { bankId: 'Bank ID is required for BANK expenses.' },
            });
            return;
        }
        if (sourceType === 'BANK' && !paymentMode) {
            res.status(400).json({
                success: false,
                message: 'Validation failed.',
                errors: { paymentMode: 'Payment mode is required for BANK expenses.' },
            });
            return;
        }
        if (!expenseCategoryId) {
            res.status(400).json({
                success: false,
                message: 'Validation failed.',
                errors: { expenseCategoryId: 'Expense category is required.' },
            });
            return;
        }
        const expenseAmount = parseFloat(String(amount));
        if (isNaN(expenseAmount) || expenseAmount <= 0) {
            res.status(400).json({
                success: false,
                message: 'Validation failed.',
                errors: { amount: 'Amount must be a valid positive number.' },
            });
            return;
        }
        let attachment = null;
        if (req.file) {
            attachment = req.file.path;
        }
        const files = req.files;
        const expenseDate_ = expenseDate ? new Date(expenseDate) : new Date();
        const fxResolution = await (0, expenseFxGuard_1.resolveExpenseFxRate)(prisma_1.prisma, userId, docCurrencyCode, docExchangeRate, expenseDate_);
        if (fxResolution.error) {
            res.status(422).json({
                success: false,
                message: 'Validation failed.',
                errors: { currencyCode: fxResolution.error },
            });
            return;
        }
        const effectiveExchangeRate = fxResolution.rate;
        const baseExpenseAmount = (0, money_1.toBaseAmount)(expenseAmount, effectiveExchangeRate ?? null);
        if (sourceType === 'BANK') {
            const bank = await prisma_1.prisma.bankDetail.findFirst({
                where: { id: bankId, userId },
            });
            if (!bank)
                throw new Error('Bank not found.');
            const currentBalance = Number(bank.currentBalance ?? 0);
            if (baseExpenseAmount > currentBalance) {
                res.status(400).json({
                    success: false,
                    message: 'Validation failed.',
                    errors: { amount: 'Insufficient bank balance for this expense.' },
                });
                return;
            }
        }
        if (sourceType === 'PETTY_CASH') {
            const pettyCash = await prisma_1.prisma.pettyCash.findFirst({
                where: { userId, isDeleted: false },
            });
            if (!pettyCash) {
                res.status(400).json({
                    success: false,
                    message: 'Validation failed.',
                    errors: { amount: 'Petty cash not found.' },
                });
                return;
            }
            const currentBalance = Number(pettyCash.currentBalance ?? 0);
            if (baseExpenseAmount > currentBalance) {
                res.status(400).json({
                    success: false,
                    message: 'Validation failed.',
                    errors: {
                        amount: `Insufficient balance, current balance is ${currentBalance}`,
                    },
                });
                return;
            }
        }
        const parsedFields = parseCustomFields(customFields);
        const savedExpense = await prisma_1.prisma.$transaction(async (tx) => {
            const settings = await tx.companySettings.findFirst({ where: { userId } });
            const approvalsEnabled = settings?.approvalsEnabled ?? false;
            const generatedExpenseId = await generateNextExpenseId(tx);
            const expense = await tx.expense.create({
                data: {
                    expenseId: generatedExpenseId,
                    referenceNo: referenceNo || '',
                    amount: toDecimal(expenseAmount),
                    expenseDate: expenseDate ? new Date(expenseDate) : new Date(),
                    paymentModeId: sourceType === 'BANK' ? paymentMode : null,
                    paymentStatus: (paymentStatus ||
                        'PENDING'),
                    description: description || '',
                    attachment,
                    expenseCategoryId: expenseCategoryId,
                    sourceType: sourceType,
                    bankId: sourceType === 'BANK' ? bankId : null,
                    supplierId: supplierId || null,
                    ...{ paidByUserId: sourceType === 'EMPLOYEE_PAID' ? paidByUserId : null },
                    userId,
                    isRecurring: isRecurringFlag,
                    repeatEvery: (recurringBody.repeatEvery ||
                        'month'),
                    customIntervalNumber: recurringBody.customIntervalNumber
                        ? Number(recurringBody.customIntervalNumber)
                        : null,
                    customIntervalType: recurringBody.customIntervalType ||
                        null,
                    startOn: recurringBody.startOn
                        ? new Date(recurringBody.startOn)
                        : null,
                    endsOn: recurringBody.endsOn
                        ? new Date(recurringBody.endsOn)
                        : null,
                    neverExpire: recurringBody.neverExpire === true || recurringBody.neverExpire === 'true',
                    stopped: recurringBody.stopped === true || recurringBody.stopped === 'true',
                    nextRecurringDate: isRecurringFlag && recurringBody.startOn
                        ? new Date(recurringBody.startOn)
                        : null,
                    approvalStatus: (0, approvals_1.initialApprovalStatus)(approvalsEnabled),
                    costCenterId: typeof req.body.costCenterId === 'string' && req.body.costCenterId ? req.body.costCenterId : null,
                    projectId: typeof req.body.projectId === 'string' && req.body.projectId ? req.body.projectId : null,
                    ...(docCurrencyCode ? { currencyCode: docCurrencyCode } : {}),
                    ...(effectiveExchangeRate !== undefined ? { exchangeRate: effectiveExchangeRate } : {}),
                },
            });
            if (sourceType === 'BANK') {
                const paymentModeDetails = await tx.paymentMode.findUnique({
                    where: { id: paymentMode },
                });
                if (!paymentModeDetails)
                    throw new Error('Payment mode not found.');
                const bank = await tx.bankDetail.findFirst({
                    where: { id: bankId, userId },
                });
                if (!bank)
                    throw new Error('Bank not found.');
                const balanceBefore = Number(bank.currentBalance ?? 0);
                const balanceAfter = Number((balanceBefore - baseExpenseAmount).toFixed(2));
                await tx.bankDetail.update({
                    where: { id: bank.id },
                    data: { currentBalance: toDecimal(balanceAfter) },
                });
                await tx.bankTransaction.create({
                    data: {
                        bankAccountId: bankId,
                        transactionDate: new Date(),
                        type: (paymentModeDetails.slug === 'cash'
                            ? 'WITHDRAWAL'
                            : 'TRANSFER_OUT'),
                        amount: toDecimal(baseExpenseAmount),
                        balanceBefore: toDecimal(balanceBefore),
                        balanceAfter: toDecimal(balanceAfter),
                        paymentModeId: paymentMode,
                        referenceNo: referenceNo || null,
                        remarks: description || null,
                        relatedType: 'EXPENSE',
                        relatedId: expense.id,
                        ...(0, explainedBankFields_1.explainedBankFields)({
                            postedSourceType: 'Expense',
                            postedSourceId: expense.id,
                            posted: (0, approvals_1.shouldPostOnCreate)(approvalsEnabled) &&
                                (0, postingGate_1.shouldPost)(settings, expense.expenseDate ?? new Date()),
                            approvedById: userId,
                            approvedAt: new Date(),
                        }),
                    },
                });
            }
            if (sourceType === 'PETTY_CASH') {
                const pettyCash = await tx.pettyCash.findFirst({
                    where: { userId, isDeleted: false },
                });
                if (!pettyCash)
                    throw new Error('Petty cash not found.');
                const balanceBefore = Number(pettyCash.currentBalance ?? 0);
                const balanceAfter = Number((balanceBefore - baseExpenseAmount).toFixed(2));
                await tx.pettyCash.update({
                    where: { id: pettyCash.id },
                    data: { currentBalance: toDecimal(balanceAfter) },
                });
                await tx.pettyCashTransaction.create({
                    data: {
                        pettyCashId: pettyCash.id,
                        transactionDate: new Date(),
                        transactionType: 'SPEND',
                        amount: toDecimal(baseExpenseAmount),
                        balanceBefore: toDecimal(balanceBefore),
                        balanceAfter: toDecimal(balanceAfter),
                        remarks: description || null,
                        relatedType: 'EXPENSE',
                        relatedId: expense.id,
                    },
                });
            }
            const records = [];
            for (const field of parsedFields) {
                let value = field.value ?? null;
                if (files && files.length > 0) {
                    const fileField = files.find((f) => f.fieldname === `customField_${field.fieldId}`);
                    if (fileField)
                        value = fileField.path;
                }
                records.push({
                    customFieldId: field.fieldId,
                    module: 'expense',
                    recordId: expense.id,
                    value: (value ?? null),
                    createdBy: userId,
                });
            }
            if (records.length > 0) {
                await tx.customFieldValue.createMany({ data: records });
            }
            await tx.expenseChangeLog.create({
                data: {
                    expenseId: expense.id,
                    changedBy: userId,
                    changes: [
                        {
                            field: 'create',
                            oldValue: null,
                            newValue: expense,
                        },
                    ],
                },
            });
            if ((0, approvals_1.shouldPostOnCreate)(approvalsEnabled)) {
                await postExpenseLedger(tx, expense, userId);
            }
            return expense;
        });
        res.status(201).json({
            success: true,
            message: 'Expense created successfully',
            data: savedExpense,
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        if ((0, httpErrors_1.handleLedgerError)(res, err))
            return;
        console.error('Create expense error:', err);
        res.status(500).json({
            success: false,
            message: 'Error creating expense',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function getAllExpenses(req, res) {
    try {
        const scope = (0, tenantScope_1.tenantScope)(req);
        const { page = '1', limit = '10', paymentStatus, search = '', startDate, endDate, paymentMode, sourceType, } = req.query;
        const pageN = Number(page);
        const limitN = Number(limit);
        const skip = (pageN - 1) * limitN;
        const where = { ...scope };
        if (paymentStatus &&
            ['PAID', 'CANCELLED', 'PENDING'].includes(paymentStatus.toUpperCase())) {
            where.paymentStatus = paymentStatus.toUpperCase();
        }
        if (paymentMode) {
            where.paymentModeId = paymentMode;
        }
        if (sourceType &&
            ['BANK', 'PETTY_CASH'].includes(sourceType.toUpperCase())) {
            where.sourceType = sourceType.toUpperCase();
        }
        const supplierIdFilter = req.query.supplierId;
        if (supplierIdFilter) {
            where.supplierId = supplierIdFilter;
        }
        const expenseCategoryIdFilter = req.query.expenseCategoryId;
        if (expenseCategoryIdFilter) {
            where.expenseCategoryId = expenseCategoryIdFilter;
        }
        if (startDate || endDate) {
            where.expenseDate = {};
            if (startDate)
                where.expenseDate.gte = new Date(startDate);
            if (endDate)
                where.expenseDate.lte = new Date(endDate);
        }
        if (search) {
            where.OR = [
                { expenseId: { contains: search } },
                { referenceNo: { contains: search } },
                { description: { contains: search } },
            ];
        }
        const [total, expenses] = await Promise.all([
            prisma_1.prisma.expense.count({ where }),
            prisma_1.prisma.expense.findMany({
                where,
                include: {
                    paymentMode: { select: { id: true, name: true, slug: true } },
                    expenseCategory: { select: { id: true, title: true } },
                    bank: {
                        select: { id: true, bankName: true, accountNumber: true },
                    },
                    supplier: { select: { id: true, supplier_name: true } },
                    contact: {
                        select: {
                            id: true,
                            firstName: true,
                            lastName: true,
                            organisation: true,
                            email: true,
                            mobile: true,
                            telephone: true,
                            image: true,
                        },
                    },
                    user: { select: { id: true, firstName: true, lastName: true, email: true } },
                },
                orderBy: { createdAt: 'desc' },
                skip,
                take: limitN,
            }),
        ]);
        const expenseModule = await prisma_1.prisma.module.findFirst({
            where: { moduleSlug: 'expenses' },
        });
        let tableFields = [];
        if (expenseModule) {
            tableFields = await prisma_1.prisma.customField.findMany({
                where: {
                    moduleId: expenseModule.id,
                    showInTable: true,
                    deletedAt: null,
                },
                select: { id: true, fieldSlug: true, labelName: true },
            });
        }
        const expenseIds = expenses.map((e) => e.id);
        const customValues = await prisma_1.prisma.customFieldValue.findMany({
            where: {
                module: 'expense',
                recordId: { in: expenseIds },
            },
        });
        const customValueMap = {};
        customValues.forEach((val) => {
            const expId = val.recordId.toString();
            if (!customValueMap[expId]) {
                customValueMap[expId] = {};
            }
            customValueMap[expId][val.customFieldId] = val.value;
        });
        const baseUrl = buildBaseUrl(req);
        const formattedExpenses = expenses.map((exp) => {
            const customFieldsObject = {};
            tableFields.forEach((field) => {
                const expenseValues = customValueMap[exp.id] || {};
                customFieldsObject[field.fieldSlug] = expenseValues[field.id] ?? null;
            });
            return {
                id: exp.id,
                expenseId: exp.expenseId,
                referenceNo: exp.referenceNo,
                amount: exp.amount,
                currencyCode: exp.currencyCode ?? null,
                expenseDate: exp.expenseDate
                    ? exp.expenseDate.toISOString().split('T')[0]
                    : null,
                sourceType: exp.sourceType,
                expenseCategory: exp.expenseCategory
                    ? { id: exp.expenseCategory.id, name: exp.expenseCategory.title }
                    : null,
                paymentMode: exp.paymentMode
                    ? { id: exp.paymentMode.id, name: exp.paymentMode.name }
                    : null,
                bank: exp.bank
                    ? {
                        id: exp.bank.id,
                        bankName: exp.bank.bankName,
                        accountNumber: exp.bank.accountNumber,
                    }
                    : null,
                supplier: (exp.contact ?? exp.supplier)
                    ? {
                        id: exp.supplier?.id ?? exp.contact?.id ?? null,
                        name: (exp.contact ? (0, contactIdentity_1.resolveDisplayName)(exp.contact) : '') ||
                            exp.supplier?.supplier_name ||
                            '',
                    }
                    : null,
                paymentStatus: exp.paymentStatus,
                description: exp.description,
                attachment: exp.attachment
                    ? `${baseUrl}${exp.attachment.replace(/\\/g, '/')}`
                    : null,
                createdBy: exp.user
                    ? { id: exp.user.id, name: `${exp.user.firstName ?? ''} ${exp.user.lastName ?? ''}`.trim() }
                    : null,
                customFields: customFieldsObject,
                createdAt: exp.createdAt?.toISOString(),
                updatedAt: exp.updatedAt?.toISOString(),
            };
        });
        res.status(200).json({
            success: true,
            message: 'Expenses retrieved successfully',
            data: {
                expenses: formattedExpenses,
                pagination: {
                    total,
                    page: pageN,
                    limit: limitN,
                    totalPages: Math.ceil(total / limitN),
                },
            },
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('List expenses error:', err);
        res.status(500).json({
            success: false,
            message: 'Error fetching expenses',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function getExpenseById(req, res) {
    try {
        const scope = (0, tenantScope_1.tenantScope)(req);
        const { id } = req.params;
        const expense = await prisma_1.prisma.expense.findFirst({
            where: { ...scope, id },
            include: {
                paymentMode: { select: { id: true, name: true, slug: true } },
                expenseCategory: { select: { id: true, title: true } },
                bank: { select: { id: true, bankName: true, accountNumber: true } },
                supplier: { select: { id: true, supplier_name: true } },
                contact: {
                    select: {
                        id: true,
                        firstName: true,
                        lastName: true,
                        organisation: true,
                        email: true,
                        mobile: true,
                        telephone: true,
                        image: true,
                    },
                },
                user: { select: { id: true, firstName: true, lastName: true, email: true } },
            },
        });
        if (!expense) {
            res.status(404).json({
                success: false,
                message: 'Expense not found',
            });
            return;
        }
        const expenseModule = await prisma_1.prisma.module.findFirst({
            where: { moduleSlug: 'expenses' },
        });
        let customFields = [];
        if (expenseModule) {
            customFields = await prisma_1.prisma.customField.findMany({
                where: { moduleId: expenseModule.id, deletedAt: null },
                select: {
                    id: true,
                    fieldSlug: true,
                    labelName: true,
                    fieldType: { select: { slug: true } },
                },
            });
        }
        const values = await prisma_1.prisma.customFieldValue.findMany({
            where: { module: 'expense', recordId: id },
        });
        const valueMap = {};
        values.forEach((v) => {
            valueMap[v.customFieldId] = v.value;
        });
        const customFieldResponse = {};
        customFields.forEach((field) => {
            customFieldResponse[field.fieldSlug] = valueMap[field.id] ?? null;
        });
        const baseUrl = buildBaseUrl(req);
        res.status(200).json({
            success: true,
            message: 'Expense retrieved successfully',
            data: {
                id: expense.id,
                expenseId: expense.expenseId,
                referenceNo: expense.referenceNo,
                amount: expense.amount,
                currencyCode: expense.currencyCode ?? null,
                expenseDate: expense.expenseDate
                    ? expense.expenseDate.toISOString().split('T')[0]
                    : null,
                sourceType: expense.sourceType,
                expenseCategory: expense.expenseCategory
                    ? {
                        id: expense.expenseCategory.id,
                        name: expense.expenseCategory.title,
                    }
                    : null,
                paymentMode: expense.paymentMode
                    ? { id: expense.paymentMode.id, name: expense.paymentMode.name }
                    : null,
                bank: expense.bank
                    ? {
                        id: expense.bank.id,
                        bankName: expense.bank.bankName,
                        accountNumber: expense.bank.accountNumber,
                    }
                    : null,
                supplier: (expense.contact ?? expense.supplier)
                    ? {
                        id: expense.supplier?.id ?? expense.contact?.id ?? null,
                        name: (expense.contact ? (0, contactIdentity_1.resolveDisplayName)(expense.contact) : '') ||
                            expense.supplier?.supplier_name ||
                            '',
                    }
                    : null,
                paymentStatus: expense.paymentStatus,
                description: expense.description,
                attachment: expense.attachment
                    ? `${baseUrl}${expense.attachment.replace(/\\/g, '/')}`
                    : null,
                createdBy: expense.user
                    ? { id: expense.user.id, name: `${expense.user.firstName ?? ''} ${expense.user.lastName ?? ''}`.trim() }
                    : null,
                customFields: customFieldResponse,
                createdAt: expense.createdAt?.toISOString(),
                updatedAt: expense.updatedAt?.toISOString(),
            },
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('Get expense by ID error:', err);
        res.status(500).json({
            success: false,
            message: 'Error fetching expense',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function updateExpense(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const scope = (0, tenantScope_1.tenantScope)(req);
        const { id } = req.params;
        const expense = await prisma_1.prisma.expense.findFirst({
            where: { ...scope, id },
        });
        if (!expense) {
            res.status(404).json({
                success: false,
                message: 'Expense not found',
            });
            return;
        }
        const errors = (0, express_validator_1.validationResult)(req);
        if (!errors.isEmpty()) {
            res.status(400).json({
                errors: errors.array(),
            });
            return;
        }
        const { referenceNo, amount, expenseDate, paymentMode, paymentStatus, description, expenseCategoryId, sourceType, bankId, paidByUserId, customFields = [], currencyCode: updRawCurrencyCode, exchangeRate: updRawExchangeRate, } = req.body;
        const updCurrencyCode = typeof updRawCurrencyCode === 'string' && updRawCurrencyCode.trim().length === 3
            ? updRawCurrencyCode.trim().toUpperCase()
            : undefined;
        const updExchangeRate = updRawExchangeRate != null && updRawExchangeRate !== ''
            ? toDecimal(updRawExchangeRate)
            : undefined;
        const attachment = req.file
            ? req.file.path
            : expense.attachment;
        const fields = [
            'referenceNo',
            'amount',
            'expenseDate',
            'paymentMode',
            'paymentStatus',
            'description',
            'expenseCategoryId',
            'sourceType',
            'bankId',
            'attachment',
            'paidByUserId',
        ];
        const bodyMap = {
            referenceNo,
            amount,
            expenseDate,
            paymentMode,
            paymentStatus,
            description,
            expenseCategoryId,
            sourceType,
            bankId,
            attachment,
            paidByUserId,
        };
        const existingMap = {
            referenceNo: expense.referenceNo,
            amount: expense.amount,
            expenseDate: expense.expenseDate,
            paymentMode: expense.paymentModeId,
            paymentStatus: expense.paymentStatus,
            description: expense.description,
            expenseCategoryId: expense.expenseCategoryId,
            sourceType: expense.sourceType,
            bankId: expense.bankId,
            attachment: expense.attachment,
            paidByUserId: expense.paidByUserId ?? null,
        };
        const oldSourceType = expense.sourceType;
        const oldBankId = expense.bankId;
        const oldAmount = Number(expense.amount);
        const changes = [];
        const newValues = {};
        fields.forEach((field) => {
            const incoming = field === 'attachment' ? attachment : bodyMap[field] ?? existingMap[field];
            if (existingMap[field] !== incoming) {
                changes.push({
                    field,
                    oldValue: existingMap[field],
                    newValue: incoming,
                });
                newValues[field] = incoming;
            }
        });
        const finalSourceType = (sourceType ?? expense.sourceType);
        const finalPaidByUserId = paidByUserId !== undefined
            ? paidByUserId
            : expense.paidByUserId ?? null;
        if (finalSourceType === 'EMPLOYEE_PAID') {
            if (!finalPaidByUserId) {
                res.status(400).json({
                    success: false,
                    message: 'Validation failed.',
                    errors: { paidByUserId: 'Paid-by person is required for reimbursable expenses.' },
                });
                return;
            }
            const person = await prisma_1.prisma.user.findFirst({
                where: {
                    id: finalPaidByUserId,
                    isDeleted: false,
                    OR: [{ id: userId }, { ownerId: userId }],
                },
                select: { id: true },
            });
            if (!person) {
                res.status(400).json({
                    success: false,
                    message: 'Validation failed.',
                    errors: { paidByUserId: 'Paid-by person not found in your workspace.' },
                });
                return;
            }
        }
        const updateData = {};
        if ('referenceNo' in newValues)
            updateData.referenceNo = newValues.referenceNo ?? null;
        if ('amount' in newValues)
            updateData.amount = toDecimal(newValues.amount);
        if ('expenseDate' in newValues)
            updateData.expenseDate = newValues.expenseDate
                ? new Date(String(newValues.expenseDate))
                : new Date();
        if ('paymentMode' in newValues) {
            updateData.paymentMode = newValues.paymentMode
                ? { connect: { id: newValues.paymentMode } }
                : { disconnect: true };
        }
        if ('paymentStatus' in newValues)
            updateData.paymentStatus = newValues.paymentStatus;
        if ('description' in newValues)
            updateData.description = newValues.description ?? null;
        if ('expenseCategoryId' in newValues)
            updateData.expenseCategory = {
                connect: { id: newValues.expenseCategoryId },
            };
        if ('sourceType' in newValues)
            updateData.sourceType = newValues.sourceType;
        if ('bankId' in newValues) {
            updateData.bank = newValues.bankId
                ? { connect: { id: newValues.bankId } }
                : { disconnect: true };
        }
        if ('attachment' in newValues)
            updateData.attachment = newValues.attachment ?? null;
        updateData.paidByUser =
            finalSourceType === 'EMPLOYEE_PAID' && finalPaidByUserId
                ? { connect: { id: finalPaidByUserId } }
                : { disconnect: true };
        if (updCurrencyCode !== undefined) {
            updateData.currencyCode = updCurrencyCode;
        }
        if (updExchangeRate !== undefined) {
            updateData.exchangeRate = updExchangeRate;
        }
        const body = req.body;
        if (body.supplierId !== undefined) {
            const newSupplierId = body.supplierId || null;
            if (newSupplierId) {
                updateData.supplier = { connect: { id: newSupplierId } };
            }
            else {
                updateData.supplier = { disconnect: true };
            }
            if (expense.supplierId !== newSupplierId) {
                changes.push({
                    field: 'supplierId',
                    oldValue: expense.supplierId,
                    newValue: newSupplierId,
                });
            }
        }
        if (body.isRecurring !== undefined) {
            const newVal = body.isRecurring === true || body.isRecurring === 'true';
            updateData.isRecurring = newVal;
            if (expense.isRecurring !== newVal) {
                changes.push({
                    field: 'isRecurring',
                    oldValue: expense.isRecurring,
                    newValue: newVal,
                });
            }
        }
        if (body.repeatEvery !== undefined) {
            const newVal = body.repeatEvery || null;
            updateData.repeatEvery = newVal;
            if (expense.repeatEvery !== newVal) {
                changes.push({
                    field: 'repeatEvery',
                    oldValue: expense.repeatEvery,
                    newValue: newVal,
                });
            }
        }
        if (body.customIntervalNumber !== undefined) {
            const newVal = body.customIntervalNumber === null || body.customIntervalNumber === ''
                ? null
                : Number(body.customIntervalNumber);
            updateData.customIntervalNumber = newVal;
            if (expense.customIntervalNumber !== newVal) {
                changes.push({
                    field: 'customIntervalNumber',
                    oldValue: expense.customIntervalNumber,
                    newValue: newVal,
                });
            }
        }
        if (body.customIntervalType !== undefined) {
            const newVal = body.customIntervalType || null;
            updateData.customIntervalType = newVal;
            if (expense.customIntervalType !== newVal) {
                changes.push({
                    field: 'customIntervalType',
                    oldValue: expense.customIntervalType,
                    newValue: newVal,
                });
            }
        }
        if (body.startOn !== undefined) {
            const newVal = body.startOn ? new Date(body.startOn) : null;
            updateData.startOn = newVal;
            changes.push({
                field: 'startOn',
                oldValue: expense.startOn,
                newValue: newVal,
            });
        }
        if (body.endsOn !== undefined) {
            const newVal = body.endsOn ? new Date(body.endsOn) : null;
            updateData.endsOn = newVal;
            changes.push({
                field: 'endsOn',
                oldValue: expense.endsOn,
                newValue: newVal,
            });
        }
        if (body.neverExpire !== undefined) {
            const newVal = body.neverExpire === true || body.neverExpire === 'true';
            updateData.neverExpire = newVal;
            if (expense.neverExpire !== newVal) {
                changes.push({
                    field: 'neverExpire',
                    oldValue: expense.neverExpire,
                    newValue: newVal,
                });
            }
        }
        if (body.stopped !== undefined) {
            const newVal = body.stopped === true || body.stopped === 'true';
            updateData.stopped = newVal;
            if (expense.stopped !== newVal) {
                changes.push({
                    field: 'stopped',
                    oldValue: expense.stopped,
                    newValue: newVal,
                });
            }
        }
        if (body.lastRecurringDate !== undefined) {
            const newVal = body.lastRecurringDate
                ? new Date(body.lastRecurringDate)
                : null;
            updateData.lastRecurringDate = newVal;
            changes.push({
                field: 'lastRecurringDate',
                oldValue: expense.lastRecurringDate,
                newValue: newVal,
            });
        }
        if (body.nextRecurringDate !== undefined) {
            const newVal = body.nextRecurringDate
                ? new Date(body.nextRecurringDate)
                : null;
            updateData.nextRecurringDate = newVal;
            changes.push({
                field: 'nextRecurringDate',
                oldValue: expense.nextRecurringDate,
                newValue: newVal,
            });
        }
        let newExpenseRate;
        {
            const postUpdateCurrencyCode = updCurrencyCode !== undefined ? updCurrencyCode : (expense.currencyCode ?? undefined);
            const postUpdateSuppliedRate = updExchangeRate !== undefined ? updExchangeRate : (expense.exchangeRate ?? undefined);
            const updExpenseDate = newValues.expenseDate
                ? new Date(String(newValues.expenseDate))
                : (expense.expenseDate ?? new Date());
            const fxResolutionUpd = await (0, expenseFxGuard_1.resolveExpenseFxRate)(prisma_1.prisma, userId, postUpdateCurrencyCode, postUpdateSuppliedRate, updExpenseDate);
            if (fxResolutionUpd.error) {
                res.status(422).json({
                    success: false,
                    message: 'Validation failed.',
                    errors: { currencyCode: fxResolutionUpd.error },
                });
                return;
            }
            if (fxResolutionUpd.rate !== undefined && updExchangeRate === undefined) {
                updateData.exchangeRate = fxResolutionUpd.rate;
            }
            newExpenseRate = fxResolutionUpd.rate;
        }
        const oldBaseAmount = (0, money_1.toBaseAmount)(oldAmount, expense.exchangeRate ?? null);
        const newBaseAmount = (0, money_1.toBaseAmount)(asNumber(amount, 0), newExpenseRate ?? null);
        const parsedFields = parseCustomFields(customFields);
        const files = req.files;
        const updatedExpense = await prisma_1.prisma.$transaction(async (tx) => {
            const updated = await tx.expense.update({
                where: { id: expense.id },
                data: updateData,
            });
            const ledgerSettings = await tx.companySettings.findFirst({ where: { userId } });
            const didPostExpense = (0, postingGate_1.shouldPost)(ledgerSettings, updated.expenseDate ?? new Date());
            if (oldSourceType !== sourceType) {
                if (oldSourceType === 'BANK' && oldBankId) {
                    await tx.bankTransaction.deleteMany({
                        where: { relatedType: 'EXPENSE', relatedId: expense.id },
                    });
                    const bank = await tx.bankDetail.findUnique({
                        where: { id: oldBankId },
                    });
                    if (bank) {
                        const newBalance = Number((Number(bank.currentBalance ?? 0) + oldBaseAmount).toFixed(2));
                        await tx.bankDetail.update({
                            where: { id: bank.id },
                            data: { currentBalance: toDecimal(newBalance) },
                        });
                    }
                }
                else if (oldSourceType === 'PETTY_CASH') {
                    const pettyCash = await tx.pettyCash.findFirst({
                        where: { userId, isDeleted: false },
                    });
                    await tx.pettyCashTransaction.deleteMany({
                        where: { relatedType: 'EXPENSE', relatedId: expense.id },
                    });
                    if (pettyCash) {
                        const newBalance = Number((Number(pettyCash.currentBalance ?? 0) + oldBaseAmount).toFixed(2));
                        await tx.pettyCash.update({
                            where: { id: pettyCash.id },
                            data: { currentBalance: toDecimal(newBalance) },
                        });
                    }
                }
                if (sourceType === 'BANK') {
                    const bank = await tx.bankDetail.findFirst({
                        where: { id: bankId, userId },
                    });
                    if (!bank)
                        throw new Error('Bank not found');
                    const balanceBefore = Number(bank.currentBalance ?? 0);
                    const balanceAfter = Number((balanceBefore - newBaseAmount).toFixed(2));
                    await tx.bankDetail.update({
                        where: { id: bank.id },
                        data: { currentBalance: toDecimal(balanceAfter) },
                    });
                    await tx.bankTransaction.create({
                        data: {
                            bankAccountId: bankId,
                            transactionDate: new Date(),
                            type: 'PAYMENT',
                            amount: toDecimal(newBaseAmount),
                            balanceBefore: toDecimal(balanceBefore),
                            balanceAfter: toDecimal(balanceAfter),
                            paymentModeId: paymentMode,
                            relatedType: 'EXPENSE',
                            relatedId: expense.id,
                            remarks: description || null,
                            ...(0, explainedBankFields_1.explainedBankFields)({
                                postedSourceType: 'Expense',
                                postedSourceId: expense.id,
                                posted: didPostExpense,
                                approvedById: userId,
                                approvedAt: new Date(),
                            }),
                        },
                    });
                }
                else if (sourceType === 'PETTY_CASH') {
                    const pettyCash = await tx.pettyCash.findFirst({
                        where: { userId, isDeleted: false },
                    });
                    if (!pettyCash)
                        throw new Error('Petty cash not found');
                    const balanceBefore = Number(pettyCash.currentBalance ?? 0);
                    const balanceAfter = Number((balanceBefore - newBaseAmount).toFixed(2));
                    await tx.pettyCash.update({
                        where: { id: pettyCash.id },
                        data: { currentBalance: toDecimal(balanceAfter) },
                    });
                    await tx.pettyCashTransaction.create({
                        data: {
                            pettyCashId: pettyCash.id,
                            transactionDate: new Date(),
                            transactionType: 'SPEND',
                            amount: toDecimal(newBaseAmount),
                            balanceBefore: toDecimal(balanceBefore),
                            balanceAfter: toDecimal(balanceAfter),
                            relatedType: 'EXPENSE',
                            relatedId: expense.id,
                            remarks: description || null,
                        },
                    });
                }
            }
            else {
                const diff = newBaseAmount - oldBaseAmount;
                if (diff !== 0) {
                    if (sourceType === 'BANK' && bankId) {
                        const bank = await tx.bankDetail.findFirst({
                            where: { id: bankId, userId },
                        });
                        if (!bank)
                            throw new Error('Bank not found');
                        const balanceBefore = Number(bank.currentBalance ?? 0);
                        const balanceAfter = Number((balanceBefore - diff).toFixed(2));
                        await tx.bankDetail.update({
                            where: { id: bank.id },
                            data: { currentBalance: toDecimal(balanceAfter) },
                        });
                        await tx.bankTransaction.create({
                            data: {
                                bankAccountId: bankId,
                                transactionDate: new Date(),
                                type: (diff > 0
                                    ? 'TRANSFER_OUT'
                                    : 'TRANSFER_IN'),
                                amount: toDecimal(Math.abs(diff)),
                                balanceBefore: toDecimal(balanceBefore),
                                balanceAfter: toDecimal(balanceAfter),
                                paymentModeId: paymentMode,
                                relatedType: 'EXPENSE',
                                relatedId: expense.id,
                                remarks: description || null,
                                ...(0, explainedBankFields_1.explainedBankFields)({
                                    postedSourceType: 'Expense',
                                    postedSourceId: expense.id,
                                    posted: didPostExpense,
                                    approvedById: userId,
                                    approvedAt: new Date(),
                                }),
                            },
                        });
                    }
                    else if (sourceType === 'PETTY_CASH') {
                        const pettyCash = await tx.pettyCash.findFirst({
                            where: { userId, isDeleted: false },
                        });
                        if (!pettyCash)
                            throw new Error('Petty cash not found');
                        const balanceBefore = Number(pettyCash.currentBalance ?? 0);
                        const balanceAfter = Number((balanceBefore - diff).toFixed(2));
                        await tx.pettyCash.update({
                            where: { id: pettyCash.id },
                            data: { currentBalance: toDecimal(balanceAfter) },
                        });
                        await tx.pettyCashTransaction.create({
                            data: {
                                pettyCashId: pettyCash.id,
                                transactionDate: new Date(),
                                transactionType: (diff > 0
                                    ? 'SPEND'
                                    : 'ADD'),
                                amount: toDecimal(Math.abs(diff)),
                                balanceBefore: toDecimal(balanceBefore),
                                balanceAfter: toDecimal(balanceAfter),
                                relatedType: 'EXPENSE',
                                relatedId: expense.id,
                                remarks: description || null,
                            },
                        });
                    }
                }
            }
            await tx.customFieldValue.deleteMany({
                where: { module: 'expense', recordId: expense.id },
            });
            const records = [];
            for (const field of parsedFields) {
                let value = field.value ?? null;
                if (files && files.length > 0) {
                    const fileField = files.find((f) => f.fieldname === `customField_${field.fieldId}`);
                    if (fileField)
                        value = fileField.path;
                }
                records.push({
                    customFieldId: field.fieldId,
                    module: 'expense',
                    recordId: expense.id,
                    value: (value ?? null),
                    createdBy: userId,
                });
            }
            if (records.length > 0) {
                await tx.customFieldValue.createMany({ data: records });
            }
            if (changes.length > 0) {
                await tx.expenseChangeLog.create({
                    data: {
                        expenseId: expense.id,
                        changedBy: userId,
                        changes: changes,
                    },
                });
            }
            {
                await (0, ledgerPosting_1.voidDocument)(tx, {
                    userId,
                    sourceType: 'Expense',
                    sourceId: expense.id,
                    event: 'recorded',
                });
                const mapping = await tx.ledgerAccountMapping.findFirst({
                    where: { userId, roleKey: 'PURCHASES' },
                    select: { accountId: true },
                });
                if (mapping?.accountId) {
                    const effectiveSourceType = (sourceType ?? expense.sourceType);
                    let paymentModeSlug = null;
                    if (effectiveSourceType === 'BANK') {
                        const effectivePaymentModeId = paymentMode ?? expense.paymentModeId;
                        if (effectivePaymentModeId) {
                            const pmDoc = await tx.paymentMode.findUnique({
                                where: { id: effectivePaymentModeId },
                                select: { slug: true },
                            });
                            paymentModeSlug = pmDoc?.slug ?? null;
                        }
                    }
                    let employeePayableAccountId;
                    if (effectiveSourceType === 'EMPLOYEE_PAID') {
                        const owed = await tx.account.findFirst({
                            where: { userId, code: '9250', isDeleted: false },
                            select: { id: true },
                        });
                        if (!owed?.id) {
                            throw new Error('Amounts Owed to Employees account (9250) is not initialized for this company.');
                        }
                        employeePayableAccountId = owed.id;
                    }
                    const effectiveCurrencyCode = updCurrencyCode !== undefined ? updCurrencyCode : (updated.currencyCode ?? undefined);
                    const effectiveExchangeRate = updExchangeRate !== undefined ? updExchangeRate : (updated.exchangeRate ?? undefined);
                    const bankGlAccountId = effectiveSourceType === 'BANK'
                        ? await (0, bankAccount_1.resolveBankGlAccountId)(tx, updated.bankId ?? null)
                        : null;
                    await (0, ledgerPosting_1.postExpense)(tx, {
                        userId,
                        expenseId: expense.id,
                        date: updated.expenseDate ?? new Date(),
                        total: String(updated.amount),
                        tax: updated.tax != null ? String(updated.tax) : '0',
                        expenseAccountId: mapping.accountId,
                        sourceType: effectiveSourceType,
                        paymentModeSlug,
                        bankGlAccountId,
                        ...(employeePayableAccountId ? { employeePayableAccountId } : {}),
                        ...(effectiveCurrencyCode ? { currencyCode: effectiveCurrencyCode } : {}),
                        ...(effectiveExchangeRate != null ? { exchangeRate: effectiveExchangeRate } : {}),
                    });
                }
            }
            return updated;
        });
        res.status(200).json({
            success: true,
            message: 'Expense updated successfully',
            data: updatedExpense,
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        if ((0, httpErrors_1.handleLedgerError)(res, err))
            return;
        console.error('Update expense error:', err);
        res.status(500).json({
            success: false,
            message: 'Error updating expense',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function deleteExpense(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const scope = (0, tenantScope_1.tenantScope)(req);
        const { id } = req.params;
        const expense = await prisma_1.prisma.expense.findFirst({
            where: { ...scope, id },
        });
        if (!expense) {
            res
                .status(404)
                .json({ success: false, message: 'Expense not found' });
            return;
        }
        await prisma_1.prisma.$transaction(async (tx) => {
            await (0, ledgerPosting_1.reverseDocument)(tx, {
                userId,
                sourceType: 'Expense',
                sourceId: id,
                event: 'recorded',
            });
            if (!expense.isDeleted) {
                const amount = (0, money_1.toBaseAmount)(Number(expense.amount ?? 0), expense.exchangeRate ?? null);
                if (expense.sourceType === 'BANK' && expense.bankId && amount) {
                    const bank = await tx.bankDetail.findFirst({
                        where: { id: expense.bankId, userId },
                    });
                    if (bank) {
                        const balanceBefore = Number(bank.currentBalance ?? 0);
                        const balanceAfter = Number((balanceBefore + amount).toFixed(2));
                        let isCash = false;
                        if (expense.paymentModeId) {
                            const pm = await tx.paymentMode.findUnique({
                                where: { id: expense.paymentModeId },
                                select: { slug: true },
                            });
                            isCash = pm?.slug === 'cash';
                        }
                        const reversalType = (isCash ? 'DEPOSIT' : 'TRANSFER_IN');
                        await tx.bankDetail.update({
                            where: { id: bank.id },
                            data: { currentBalance: toDecimal(balanceAfter) },
                        });
                        await tx.bankTransaction.create({
                            data: {
                                bankAccountId: bank.id,
                                transactionDate: new Date(),
                                type: reversalType,
                                amount: toDecimal(amount),
                                balanceBefore: toDecimal(balanceBefore),
                                balanceAfter: toDecimal(balanceAfter),
                                paymentModeId: expense.paymentModeId,
                                remarks: `Reversal of deleted expense ${expense.expenseId ?? expense.id}`,
                                relatedType: 'EXPENSE',
                                relatedId: expense.id,
                            },
                        });
                    }
                }
                else if (expense.sourceType === 'PETTY_CASH' && amount) {
                    const pettyCash = await tx.pettyCash.findFirst({
                        where: { userId, isDeleted: false },
                    });
                    if (pettyCash) {
                        const balanceBefore = Number(pettyCash.currentBalance ?? 0);
                        const balanceAfter = Number((balanceBefore + amount).toFixed(2));
                        await tx.pettyCash.update({
                            where: { id: pettyCash.id },
                            data: { currentBalance: toDecimal(balanceAfter) },
                        });
                        await tx.pettyCashTransaction.create({
                            data: {
                                pettyCashId: pettyCash.id,
                                transactionDate: new Date(),
                                transactionType: 'RETURN',
                                amount: toDecimal(amount),
                                balanceBefore: toDecimal(balanceBefore),
                                balanceAfter: toDecimal(balanceAfter),
                                remarks: `Reversal of deleted expense ${expense.expenseId ?? expense.id}`,
                                relatedType: 'EXPENSE',
                                relatedId: expense.id,
                            },
                        });
                    }
                }
            }
            await tx.expense.update({
                where: { id: expense.id },
                data: { isDeleted: true },
            });
        });
        res.status(200).json({
            success: true,
            message: 'Expense deleted successfully',
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        if ((0, httpErrors_1.handleLedgerError)(res, err))
            return;
        console.error('Delete expense error:', err);
        res.status(500).json({
            success: false,
            message: 'Error deleting expense',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function getRecurringExpenses(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const page = Math.max(1, parseInt(req.query.page ?? '1', 10));
        const limit = Math.min(100, Math.max(1, parseInt(req.query.limit ?? '10', 10)));
        const search = (req.query.search ?? '').trim();
        const where = {
            userId,
            isDeleted: false,
            isRecurring: true,
            parentExpense: null,
        };
        if (search) {
            where.OR = [{ referenceNo: { contains: search } }];
        }
        const [rows, total] = await Promise.all([
            prisma_1.prisma.expense.findMany({
                where,
                orderBy: { createdAt: 'desc' },
                skip: (page - 1) * limit,
                take: limit,
                include: {
                    supplier: { select: { id: true, supplier_name: true } },
                    contact: {
                        select: {
                            id: true,
                            firstName: true,
                            lastName: true,
                            organisation: true,
                            email: true,
                            mobile: true,
                            telephone: true,
                            image: true,
                        },
                    },
                    expenseCategory: { select: { id: true, title: true } },
                    _count: { select: { children: true } },
                },
            }),
            prisma_1.prisma.expense.count({ where }),
        ]);
        const data = rows.map((exp) => ({
            id: exp.id,
            referenceNo: exp.referenceNo,
            amount: exp.amount,
            supplier: (exp.contact ?? exp.supplier)
                ? {
                    id: exp.supplier?.id ?? exp.contact?.id ?? null,
                    name: (exp.contact ? (0, contactIdentity_1.resolveDisplayName)(exp.contact) : '') ||
                        exp.supplier?.supplier_name ||
                        '',
                }
                : null,
            category: exp.expenseCategory ? { id: exp.expenseCategory.id, name: exp.expenseCategory.title } : null,
            repeatEvery: exp.repeatEvery,
            customIntervalNumber: exp.customIntervalNumber,
            customIntervalType: exp.customIntervalType,
            startOn: exp.startOn,
            endsOn: exp.endsOn,
            neverExpire: exp.neverExpire,
            stopped: exp.stopped,
            lastRecurringDate: exp.lastRecurringDate,
            nextRecurringDate: exp.nextRecurringDate,
            childrenCount: exp._count.children,
        }));
        res.json({
            success: true,
            data: {
                recurringExpenses: data,
                pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
            },
        });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('getRecurringExpenses error:', err);
        res.status(500).json({ success: false, message: 'Failed to list recurring expenses' });
    }
}
async function getExpenseChildren(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const parent = await prisma_1.prisma.expense.findFirst({
            where: { id, userId, isDeleted: false },
            select: { id: true },
        });
        if (!parent) {
            res.status(404).json({ success: false, message: 'Recurring parent not found' });
            return;
        }
        const rows = await prisma_1.prisma.expense.findMany({
            where: { parentExpense: id, isDeleted: false },
            orderBy: { createdAt: 'desc' },
            select: {
                id: true,
                referenceNo: true,
                amount: true,
                expenseDate: true,
                paymentStatus: true,
            },
        });
        res.json({
            success: true,
            data: { children: rows.map((r) => ({ ...r })) },
        });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('getExpenseChildren error:', err);
        res.status(500).json({ success: false, message: 'Failed to list child expenses' });
    }
}
async function runRecurringExpenseNow(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const owned = await prisma_1.prisma.expense.findFirst({
            where: { id, userId, isDeleted: false, isRecurring: true, parentExpense: null },
            select: { id: true, stopped: true },
        });
        if (!owned) {
            res.status(404).json({ success: false, message: 'Recurring parent not found' });
            return;
        }
        if (owned.stopped) {
            res.status(400).json({ success: false, message: 'Recurring schedule is stopped. Resume it first.' });
            return;
        }
        const out = await (0, recurringExpenseRunner_1.runRecurringForExpense)(id);
        res.status(201).json({
            success: true,
            message: 'Recurring iteration created',
            data: { newExpenseId: out.newExpenseId },
        });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        const msg = err instanceof Error ? err.message : String(err);
        if (msg === 'SOURCE_NOT_FOUND') {
            res.status(404).json({ success: false, message: 'Recurring parent not found' });
            return;
        }
        if (msg === 'SOURCE_STOPPED') {
            res.status(400).json({ success: false, message: 'Recurring schedule is stopped' });
            return;
        }
        console.error('runRecurringExpenseNow error:', err);
        res.status(500).json({ success: false, message: 'Failed to run recurring' });
    }
}
async function setExpenseRecurringStatus(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const body = req.body;
        if (typeof body.stopped !== 'boolean') {
            res.status(400).json({ success: false, message: 'Body must include { stopped: boolean }' });
            return;
        }
        const existing = await prisma_1.prisma.expense.findFirst({
            where: { id, userId, isDeleted: false, isRecurring: true, parentExpense: null },
            select: { id: true },
        });
        if (!existing) {
            res.status(404).json({ success: false, message: 'Recurring parent not found' });
            return;
        }
        const updated = await prisma_1.prisma.expense.update({
            where: { id },
            data: { stopped: body.stopped },
            select: { id: true, stopped: true },
        });
        res.json({ success: true, message: 'Recurring status updated', data: updated });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('setExpenseRecurringStatus error:', err);
        res.status(500).json({ success: false, message: 'Failed to update recurring status' });
    }
}
const _expenseRef = null;
async function approveExpense(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const existing = await prisma_1.prisma.expense.findFirst({
            where: { id, isDeleted: false },
        });
        if (!existing) {
            res.status(404).json({ success: false, message: 'Expense not found' });
            return;
        }
        if (existing.approvalStatus !== 'PENDING') {
            res.status(409).json({
                success: false,
                message: 'Not pending approval',
                current: existing.approvalStatus,
            });
            return;
        }
        const updated = await prisma_1.prisma.$transaction(async (tx) => {
            const approved = await tx.expense.update({
                where: { id },
                data: {
                    approvalStatus: 'APPROVED',
                    approvedById: userId,
                    approvedAt: new Date(),
                },
            });
            await postExpenseLedger(tx, approved, userId);
            return approved;
        });
        res.status(200).json({ success: true, message: 'Expense approved', data: updated });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        if ((0, httpErrors_1.handleLedgerError)(res, err))
            return;
        console.error('approveExpense error:', err);
        res.status(500).json({
            success: false,
            message: 'Error approving expense',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function rejectExpense(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const { reason } = req.body;
        const existing = await prisma_1.prisma.expense.findFirst({
            where: { id, isDeleted: false },
        });
        if (!existing) {
            res.status(404).json({ success: false, message: 'Expense not found' });
            return;
        }
        if (existing.approvalStatus !== 'PENDING') {
            res.status(409).json({
                success: false,
                message: 'Not pending approval',
                current: existing.approvalStatus,
            });
            return;
        }
        const updated = await prisma_1.prisma.expense.update({
            where: { id },
            data: {
                approvalStatus: 'REJECTED',
                rejectionReason: reason ?? null,
            },
        });
        void userId;
        res.status(200).json({ success: true, message: 'Expense rejected', data: updated });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('rejectExpense error:', err);
        res.status(500).json({
            success: false,
            message: 'Error rejecting expense',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
module.exports = {
    createExpense,
    getAllExpenses,
    getExpenseById,
    updateExpense,
    deleteExpense,
    approveExpense,
    rejectExpense,
};
module.exports.createExpense = createExpense;
module.exports.getAllExpenses = getAllExpenses;
module.exports.getExpenseById = getExpenseById;
module.exports.updateExpense = updateExpense;
module.exports.deleteExpense = deleteExpense;
module.exports.getRecurringExpenses = getRecurringExpenses;
module.exports.getExpenseChildren = getExpenseChildren;
module.exports.runRecurringExpenseNow = runRecurringExpenseNow;
module.exports.setExpenseRecurringStatus = setExpenseRecurringStatus;
module.exports.approveExpense = approveExpense;
module.exports.rejectExpense = rejectExpense;
//# sourceMappingURL=expenseController.js.map