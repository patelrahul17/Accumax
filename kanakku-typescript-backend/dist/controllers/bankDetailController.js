"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createBankDetail = createBankDetail;
exports.updateBankDetail = updateBankDetail;
exports.getBankDetail = getBankDetail;
exports.listBankDetails = listBankDetails;
exports.listBankTransactions = listBankTransactions;
exports.updateBankDetailStatus = updateBankDetailStatus;
exports.deleteBankDetail = deleteBankDetail;
exports.reconcileTransaction = reconcileTransaction;
exports.listFinancialDetails = listFinancialDetails;
exports.listBankTransactionsReconciled = listBankTransactionsReconciled;
exports.getBankTransactionDetails = getBankTransactionDetails;
const client_1 = require("@prisma/client");
const prisma_1 = require("../lib/prisma");
const tenantScope_1 = require("../lib/tenantScope");
const contactIdentity_1 = require("../lib/contacts/contactIdentity");
function handleUnauthorized(res, err) {
    if (err instanceof tenantScope_1.UnauthorizedError) {
        res.status(err.status).json({ success: false, message: err.message });
        return true;
    }
    return false;
}
function toNumber(v) {
    if (v === null || v === undefined)
        return 0;
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
}
function toDecimal(v, fallback = 0) {
    if (typeof v === 'number' || typeof v === 'string') {
        return new client_1.Prisma.Decimal(v);
    }
    return new client_1.Prisma.Decimal(fallback);
}
function transformBankDetail(d) {
    return {
        id: d.id,
        accountHoldername: d.accountHoldername,
        bankName: d.bankName,
        branchName: d.branchName,
        accountNumber: d.accountNumber,
        bankCodeType: d.bankCodeType ?? null,
        IFSCCode: d.IFSCCode,
        accountType: d.accountType,
        openingBalance: toNumber(d.openingBalance),
        currentBalance: toNumber(d.currentBalance),
        asOnDate: d.asOnDate,
        currencyCode: d.currencyCode ?? null,
        status: d.status,
        userId: d.userId,
        createdAt: d.createdAt,
        updatedAt: d.updatedAt,
    };
}
async function getOrCreateBankPaymentMode(tx) {
    const slug = 'bank-transfer';
    const existing = await tx.paymentMode.findUnique({ where: { slug } });
    if (existing)
        return { id: existing.id };
    const created = await tx.paymentMode.create({
        data: { name: 'Bank Transfer', slug, status: true },
    });
    return { id: created.id };
}
async function resolveDefaultCurrencyCode() {
    const defaultCurrency = await prisma_1.prisma.currency.findFirst({
        where: { isDefault: true, isDeleted: false },
        select: { code: true },
    });
    return defaultCurrency?.code ?? null;
}
async function createBankDetail(req, res) {
    try {
        const { accountHoldername, bankName, branchName, accountNumber, bankCodeType, IFSCCode, accountType, openingBalance = 0, currentBalance, currencyCode, status = true, } = req.body;
        const userId = (0, tenantScope_1.requireUserId)(req);
        const resolvedCurrentBalance = currentBalance !== undefined ? currentBalance : openingBalance;
        const resolvedCurrencyCode = currencyCode && String(currencyCode).trim() !== ''
            ? String(currencyCode).trim().toUpperCase()
            : await resolveDefaultCurrencyCode();
        const user = await prisma_1.prisma.user.findUnique({ where: { id: userId } });
        if (!user) {
            res.status(404).json({
                success: false,
                message: 'User not found',
            });
            return;
        }
        const result = await prisma_1.prisma.$transaction(async (tx) => {
            const bankDetail = await tx.bankDetail.create({
                data: {
                    accountHoldername,
                    bankName,
                    branchName,
                    accountNumber,
                    bankCodeType: bankCodeType ?? null,
                    IFSCCode,
                    accountType,
                    openingBalance: toDecimal(openingBalance, 0),
                    currentBalance: toDecimal(resolvedCurrentBalance, 0),
                    asOnDate: new Date(),
                    currencyCode: resolvedCurrencyCode,
                    userId,
                    status,
                    isDeleted: false,
                },
            });
            const currentBalanceNum = toNumber(resolvedCurrentBalance);
            if (currentBalanceNum > 0) {
                const paymentMode = await getOrCreateBankPaymentMode(tx);
                await tx.bankTransaction.create({
                    data: {
                        bankAccountId: bankDetail.id,
                        transactionDate: new Date(),
                        type: 'DEPOSIT',
                        amount: toDecimal(currentBalanceNum),
                        balanceBefore: toDecimal(0),
                        balanceAfter: toDecimal(currentBalanceNum),
                        paymentModeId: paymentMode.id,
                        relatedType: 'MANUAL',
                        relatedId: null,
                        remarks: 'Initial deposit',
                    },
                });
            }
            return bankDetail;
        });
        res.status(201).json({
            success: true,
            message: 'Bank detail created successfully',
            data: result,
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('Bank detail creation error:', err);
        res.status(500).json({
            success: false,
            message: 'Error creating bank detail',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function updateBankDetail(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const updates = { ...req.body };
        delete updates.id;
        delete updates._id;
        delete updates.userId;
        delete updates.createdAt;
        delete updates.updatedAt;
        delete updates.isDeleted;
        const existing = await prisma_1.prisma.bankDetail.findFirst({
            where: { id, userId, isDeleted: false },
        });
        if (!existing) {
            res.status(404).json({
                success: false,
                message: 'Bank detail not found',
            });
            return;
        }
        const data = {};
        if (updates.accountHoldername !== undefined) {
            data.accountHoldername = updates.accountHoldername;
        }
        if (updates.bankName !== undefined) {
            data.bankName = updates.bankName;
        }
        if (updates.branchName !== undefined) {
            data.branchName = updates.branchName;
        }
        if (updates.accountNumber !== undefined) {
            data.accountNumber = updates.accountNumber;
        }
        if (updates.IFSCCode !== undefined) {
            data.IFSCCode = updates.IFSCCode;
        }
        if (updates.bankCodeType !== undefined) {
            data.bankCodeType = updates.bankCodeType || null;
        }
        if (updates.accountType !== undefined) {
            data.accountType = updates.accountType;
        }
        if (updates.openingBalance !== undefined) {
            data.openingBalance = toDecimal(updates.openingBalance, 0);
        }
        if (updates.currentBalance !== undefined) {
            data.currentBalance = toDecimal(updates.currentBalance, 0);
        }
        if (updates.asOnDate !== undefined) {
            data.asOnDate = updates.asOnDate
                ? new Date(updates.asOnDate)
                : null;
        }
        if (updates.status !== undefined) {
            data.status = Boolean(updates.status);
        }
        if (updates.currencyCode !== undefined) {
            const cc = updates.currencyCode;
            data.currencyCode =
                cc && String(cc).trim() !== ''
                    ? String(cc).trim().toUpperCase()
                    : null;
        }
        const updated = await prisma_1.prisma.$transaction(async (tx) => {
            return tx.bankDetail.update({
                where: { id },
                data,
            });
        });
        res.status(200).json({
            success: true,
            message: 'Bank detail updated successfully',
            data: updated,
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('Bank detail update error:', err);
        res.status(500).json({
            success: false,
            message: 'Error updating bank detail',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function getBankDetail(req, res) {
    try {
        const scope = (0, tenantScope_1.tenantScope)(req);
        const { id } = req.params;
        const bankDetail = await prisma_1.prisma.bankDetail.findFirst({
            where: { ...scope, id },
        });
        if (!bankDetail) {
            res.status(404).json({
                success: false,
                message: 'Bank detail not found',
            });
            return;
        }
        res.status(200).json({
            success: true,
            data: bankDetail,
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('Get bank detail error:', err);
        res.status(500).json({
            success: false,
            message: 'Error fetching bank detail',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function listBankDetails(req, res) {
    try {
        const scope = (0, tenantScope_1.tenantScope)(req);
        const { page = '1', limit = '10', status, search = '', } = req.query;
        const pageN = Number(page);
        const limitN = Number(limit);
        const skip = (pageN - 1) * limitN;
        const where = { ...scope };
        if (status !== undefined) {
            where.status = status === 'true';
        }
        if (search) {
            where.OR = [
                { accountHoldername: { contains: search } },
                { bankName: { contains: search } },
                { branchName: { contains: search } },
                { accountNumber: { contains: search } },
                { IFSCCode: { contains: search } },
            ];
        }
        const [bankDetails, total] = await Promise.all([
            prisma_1.prisma.bankDetail.findMany({
                where,
                orderBy: { createdAt: 'desc' },
                skip,
                take: limitN,
            }),
            prisma_1.prisma.bankDetail.count({ where }),
        ]);
        const transformedDetails = bankDetails.map((detail) => transformBankDetail(detail));
        res.status(200).json({
            success: true,
            message: 'Bank details fetched successfully',
            data: {
                bankDetails: transformedDetails,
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
        console.error('List bank details error:', err);
        res.status(500).json({
            success: false,
            message: 'Error fetching bank details',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function listBankTransactions(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { page = '1', limit = '10', bankAccountId, type, relatedType, search = '', } = req.query;
        const pageN = Number(page);
        const limitN = Number(limit);
        const skip = (pageN - 1) * limitN;
        const where = {
            isDeleted: false,
            bankAccount: { userId },
        };
        if (bankAccountId) {
            where.bankAccountId = bankAccountId;
        }
        if (type) {
            where.type = type.toUpperCase();
        }
        if (relatedType) {
            where.relatedType = relatedType.toUpperCase();
        }
        if (search) {
            where.OR = [
                { remarks: { contains: search } },
                { referenceNo: { contains: search } },
            ];
        }
        const [transactions, total] = await Promise.all([
            prisma_1.prisma.bankTransaction.findMany({
                where,
                include: {
                    bankAccount: {
                        select: {
                            id: true,
                            accountHoldername: true,
                            bankName: true,
                            accountNumber: true,
                        },
                    },
                    paymentMode: {
                        select: { id: true, name: true, slug: true },
                    },
                },
                orderBy: [{ transactionDate: 'desc' }, { createdAt: 'desc' }],
                skip,
                take: limitN,
            }),
            prisma_1.prisma.bankTransaction.count({ where }),
        ]);
        const transformedTransactions = transactions.map((tx) => ({
            id: tx.id,
            bankAccount: tx.bankAccount
                ? {
                    id: tx.bankAccount.id,
                    accountHoldername: tx.bankAccount.accountHoldername,
                    bankName: tx.bankAccount.bankName,
                    accountNumber: tx.bankAccount.accountNumber,
                }
                : null,
            transactionDate: tx.transactionDate,
            type: tx.type,
            amount: toNumber(tx.amount),
            balanceBefore: toNumber(tx.balanceBefore),
            balanceAfter: toNumber(tx.balanceAfter),
            paymentMode: tx.paymentMode
                ? {
                    id: tx.paymentMode.id,
                    name: tx.paymentMode.name,
                    slug: tx.paymentMode.slug,
                }
                : null,
            referenceNo: tx.referenceNo,
            remarks: tx.remarks,
            relatedType: tx.relatedType,
            relatedId: tx.relatedId,
            createdAt: tx.createdAt,
            updatedAt: tx.updatedAt,
        }));
        res.status(200).json({
            success: true,
            message: 'Bank transactions fetched successfully',
            data: {
                transactions: transformedTransactions,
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
        console.error('List bank transactions error:', err);
        res.status(500).json({
            success: false,
            message: 'Error fetching bank transactions',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function updateBankDetailStatus(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const { status } = req.body;
        if (typeof status !== 'boolean') {
            res.status(400).json({
                success: false,
                message: 'Status must be a boolean value',
            });
            return;
        }
        const existing = await prisma_1.prisma.bankDetail.findFirst({
            where: { id, userId, isDeleted: false },
        });
        if (!existing) {
            res.status(404).json({
                success: false,
                message: 'Bank detail not found',
            });
            return;
        }
        const bankDetail = await prisma_1.prisma.bankDetail.update({
            where: { id },
            data: { status },
        });
        res.status(200).json({
            success: true,
            message: 'Bank detail status updated successfully',
            data: {
                id: bankDetail.id,
                status: bankDetail.status,
            },
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('Bank detail status update error:', err);
        res.status(500).json({
            success: false,
            message: 'Error updating bank detail status',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function deleteBankDetail(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const existing = await prisma_1.prisma.bankDetail.findFirst({ where: { id, userId } });
        if (!existing) {
            res.status(404).json({
                success: false,
                message: 'Bank detail not found',
            });
            return;
        }
        await prisma_1.prisma.bankDetail.update({
            where: { id },
            data: { isDeleted: true },
        });
        res.status(200).json({
            success: true,
            message: 'Bank detail deleted successfully',
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('Delete bank detail error:', err);
        res.status(500).json({
            success: false,
            message: 'Error deleting bank detail',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function reconcileTransaction(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const { isReconciled, reconciliationNote } = req.body;
        const transaction = await prisma_1.prisma.bankTransaction.findFirst({
            where: { id, bankAccount: { userId } },
        });
        if (!transaction || transaction.isDeleted) {
            res.status(404).json({ success: false, message: 'Transaction not found.' });
            return;
        }
        const updated = await prisma_1.prisma.bankTransaction.update({
            where: { id },
            data: {
                isReconciled,
                reconciledBy: isReconciled ? userId : null,
                reconciliationDate: isReconciled ? new Date() : null,
                reconciliationNote: isReconciled ? reconciliationNote ?? null : null,
            },
        });
        res.status(200).json({
            success: true,
            message: `Transaction ${isReconciled ? 'reconciled' : 'unreconciled'} successfully.`,
            data: updated,
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('Error in reconcileTransaction:', err);
        res.status(500).json({
            success: false,
            message: 'Something went wrong.',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function listFinancialDetails(req, res) {
    try {
        const scope = (0, tenantScope_1.tenantScope)(req);
        const { status, search = '' } = req.query;
        const where = { ...scope };
        if (status !== undefined) {
            where.status = status === 'true';
        }
        if (search) {
            where.OR = [
                { accountHoldername: { contains: search } },
                { bankName: { contains: search } },
                { branchName: { contains: search } },
                { accountNumber: { contains: search } },
                { IFSCCode: { contains: search } },
            ];
        }
        const bankDetails = await prisma_1.prisma.bankDetail.findMany({
            where,
            orderBy: { createdAt: 'desc' },
        });
        const getDailyTotals = (rows) => {
            const buckets = new Map();
            for (const r of rows) {
                const d = r.updatedAt;
                const key = `${d.getUTCFullYear()}-${d.getUTCMonth() + 1}-${d.getUTCDate()}`;
                const cur = buckets.get(key) ?? 0;
                buckets.set(key, cur + toNumber(r.currentBalance));
            }
            const sortedKeys = Array.from(buckets.keys()).sort((a, b) => {
                const [ay, am, ad] = a.split('-').map(Number);
                const [by, bm, bd] = b.split('-').map(Number);
                if (by !== ay)
                    return by - ay;
                if (bm !== am)
                    return bm - am;
                return bd - ad;
            });
            const todayTotal = sortedKeys.length > 0 ? buckets.get(sortedKeys[0]) ?? 0 : 0;
            const lastTotal = sortedKeys.length > 1 ? buckets.get(sortedKeys[1]) ?? 0 : 0;
            return { todayTotal, lastTotal };
        };
        const allBankRows = await prisma_1.prisma.bankDetail.findMany({
            where: { ...scope },
            select: { currentBalance: true, updatedAt: true },
        });
        const allPettyRows = await prisma_1.prisma.pettyCash.findMany({
            where: { userId: scope.userId, isDeleted: false },
            select: { currentBalance: true, updatedAt: true },
        });
        const { todayTotal: bankCurrentTotal, lastTotal: bankLastTotal } = getDailyTotals(allBankRows);
        const { todayTotal: pettyCurrentTotal, lastTotal: pettyLastTotal } = getDailyTotals(allPettyRows);
        const bankFlag = bankCurrentTotal > bankLastTotal
            ? 'up'
            : bankCurrentTotal < bankLastTotal
                ? 'down'
                : 'equal';
        const pettyFlag = pettyCurrentTotal > pettyLastTotal
            ? 'up'
            : pettyCurrentTotal < pettyLastTotal
                ? 'down'
                : 'equal';
        const transformedDetails = bankDetails.map((detail) => transformBankDetail(detail));
        res.status(200).json({
            success: true,
            message: 'Financial details fetched successfully',
            data: {
                totals: {
                    bankCurrentTotal,
                    bankLastTotal,
                    bankFlag,
                    pettyCurrentTotal,
                    pettyLastTotal,
                    pettyFlag,
                },
                bankDetails: transformedDetails,
            },
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('List financial details error:', err);
        res.status(500).json({
            success: false,
            message: 'Error fetching financial details',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function listBankTransactionsReconciled(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { page = '1', limit = '10', bankAccountId, isReconciled, type, relatedType, search = '', startDate, endDate, } = req.query;
        const pageN = Number(page);
        const limitN = Number(limit);
        const skip = (pageN - 1) * limitN;
        const where = {
            isDeleted: false,
            bankAccount: { userId },
        };
        if (bankAccountId) {
            where.bankAccountId = bankAccountId;
        }
        if (isReconciled !== undefined) {
            where.isReconciled = isReconciled === 'true';
        }
        if (type) {
            where.type = type.toUpperCase();
        }
        if (relatedType) {
            where.relatedType = relatedType.toUpperCase();
        }
        if (startDate || endDate) {
            const dateFilter = {};
            if (startDate)
                dateFilter.gte = new Date(startDate);
            if (endDate)
                dateFilter.lte = new Date(endDate);
            where.transactionDate = dateFilter;
        }
        if (search) {
            where.OR = [
                { remarks: { contains: search } },
                { referenceNo: { contains: search } },
            ];
        }
        const [transactions, total] = await Promise.all([
            prisma_1.prisma.bankTransaction.findMany({
                where,
                include: {
                    bankAccount: {
                        select: {
                            id: true,
                            accountHoldername: true,
                            bankName: true,
                            accountNumber: true,
                        },
                    },
                    paymentMode: { select: { id: true, name: true, slug: true } },
                    reconciledByUser: {
                        select: {
                            id: true,
                            firstName: true,
                            lastName: true,
                            email: true,
                        },
                    },
                },
                orderBy: [{ transactionDate: 'desc' }, { createdAt: 'desc' }],
                skip,
                take: limitN,
            }),
            prisma_1.prisma.bankTransaction.count({ where }),
        ]);
        const transformedTransactions = transactions.map((tx) => ({
            id: tx.id,
            bankAccount: tx.bankAccount
                ? {
                    id: tx.bankAccount.id,
                    accountHoldername: tx.bankAccount.accountHoldername,
                    bankName: tx.bankAccount.bankName,
                    accountNumber: tx.bankAccount.accountNumber,
                }
                : null,
            transactionDate: tx.transactionDate,
            type: tx.type,
            amount: toNumber(tx.amount),
            balanceBefore: toNumber(tx.balanceBefore),
            balanceAfter: toNumber(tx.balanceAfter),
            paymentMode: tx.paymentMode
                ? {
                    id: tx.paymentMode.id,
                    name: tx.paymentMode.name,
                    slug: tx.paymentMode.slug,
                }
                : null,
            referenceNo: tx.referenceNo,
            remarks: tx.remarks,
            relatedType: tx.relatedType,
            relatedId: tx.relatedId,
            isReconciled: tx.isReconciled ?? false,
            reconciledBy: tx.reconciledByUser
                ? {
                    id: tx.reconciledByUser.id,
                    name: `${tx.reconciledByUser.firstName || ''} ${tx.reconciledByUser.lastName || ''}`.trim(),
                    email: tx.reconciledByUser.email,
                }
                : null,
            reconciliationDate: tx.reconciliationDate ?? null,
            reconciliationNote: tx.reconciliationNote ?? null,
            createdAt: tx.createdAt,
            updatedAt: tx.updatedAt,
        }));
        res.status(200).json({
            success: true,
            message: 'Bank transactions fetched successfully',
            data: {
                transactions: transformedTransactions,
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
        console.error('List bank transactions with reconciled filter error:', err);
        res.status(500).json({
            success: false,
            message: 'Error fetching bank transactions',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function getBankTransactionDetails(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const transaction = await prisma_1.prisma.bankTransaction.findFirst({
            where: { id, bankAccount: { userId } },
            include: {
                bankAccount: { select: { bankName: true, accountNumber: true } },
                paymentMode: { select: { name: true } },
                reconciledByUser: {
                    select: { firstName: true, lastName: true, email: true },
                },
            },
        });
        if (!transaction) {
            res.status(404).json({
                success: false,
                message: 'Bank transaction not found',
            });
            return;
        }
        const baseUrl = process.env.BASE_URL ?? '';
        let relatedData = null;
        switch (transaction.relatedType) {
            case 'EXPENSE': {
                if (transaction.relatedId) {
                    const expense = await prisma_1.prisma.expense.findUnique({
                        where: { id: transaction.relatedId },
                        include: {
                            expenseCategory: { select: { title: true } },
                            paymentMode: { select: { name: true } },
                            bank: { select: { bankName: true, accountNumber: true } },
                            user: {
                                select: {
                                    firstName: true,
                                    lastName: true,
                                    email: true,
                                    phone: true,
                                    profileImage: true,
                                },
                            },
                        },
                    });
                    if (expense) {
                        const user = expense.user
                            ? {
                                firstName: expense.user.firstName || '',
                                lastName: expense.user.lastName || '',
                                email: expense.user.email || '',
                                phone: expense.user.phone || '',
                                profileImage: expense.user.profileImage
                                    ? `${baseUrl}/${expense.user.profileImage}`
                                    : '',
                            }
                            : null;
                        const category = expense.expenseCategory
                            ? expense.expenseCategory.title
                            : '';
                        const paymentModeName = expense.paymentMode
                            ? expense.paymentMode.name
                            : '';
                        relatedData = {
                            id: expense.id,
                            expenseId: expense.expenseId,
                            referenceNo: expense.referenceNo || '',
                            amount: toNumber(expense.amount),
                            expenseDate: expense.expenseDate
                                ? expense.expenseDate.toISOString().split('T')[0]
                                : null,
                            paymentMode: paymentModeName,
                            category,
                            description: expense.description || '',
                            attachment: expense.attachment
                                ? `${baseUrl}/${expense.attachment}`
                                : '',
                            sourceType: expense.sourceType,
                            bank: expense.bank
                                ? {
                                    name: expense.bank.bankName,
                                    accountNumber: expense.bank.accountNumber,
                                }
                                : null,
                            createdBy: user,
                        };
                    }
                }
                break;
            }
            case 'SUPPLIER_PAYMENT': {
                if (transaction.relatedId) {
                    const contactSelect = {
                        id: true,
                        firstName: true,
                        lastName: true,
                        organisation: true,
                        email: true,
                        mobile: true,
                        telephone: true,
                        image: true,
                    };
                    const payment = await prisma_1.prisma.supplierPayment.findUnique({
                        where: { id: transaction.relatedId },
                        include: {
                            purchase: {
                                select: {
                                    purchaseId: true,
                                    totalAmount: true,
                                    contact: { select: contactSelect },
                                },
                            },
                            contact: { select: contactSelect },
                            supplier: {
                                select: {
                                    id: true,
                                    supplier_name: true,
                                    supplier_email: true,
                                    supplier_phone: true,
                                    profileImage: true,
                                },
                            },
                            paymentMode: { select: { name: true } },
                            bank: { select: { bankName: true, accountNumber: true } },
                            createdByUser: {
                                select: { firstName: true, lastName: true, email: true },
                            },
                        },
                    });
                    if (payment) {
                        const directContact = payment.contact ?? payment.purchase?.contact ?? null;
                        if (payment.supplier || directContact) {
                            const supplierName = (directContact ? (0, contactIdentity_1.resolveDisplayName)(directContact) : '') ||
                                payment.supplier?.supplier_name ||
                                '';
                            const supplierEmail = directContact?.email || payment.supplier?.supplier_email || null;
                            const supplierPhone = directContact?.mobile ||
                                directContact?.telephone ||
                                payment.supplier?.supplier_phone ||
                                null;
                            const rawImage = payment.supplier?.profileImage || directContact?.image;
                            const supplierProfileImage = rawImage ? `${baseUrl}/${rawImage}` : '';
                            relatedData = {
                                ...payment,
                                supplierId: {
                                    id: payment.supplier?.id ?? directContact?.id ?? null,
                                    supplier_name: supplierName,
                                    supplier_email: supplierEmail,
                                    supplier_phone: supplierPhone,
                                    profileImage: supplierProfileImage,
                                },
                            };
                        }
                        else {
                            relatedData = payment;
                        }
                    }
                    else {
                        relatedData = payment;
                    }
                }
                break;
            }
            case 'INVOICE_PAYMENT': {
                if (transaction.relatedId) {
                    relatedData = await prisma_1.prisma.invoicePayment.findUnique({
                        where: { id: transaction.relatedId },
                        include: {
                            invoice: {
                                select: { invoiceNumber: true, TotalAmount: true },
                            },
                            paymentMode: { select: { name: true } },
                            bank: { select: { bankName: true, accountNumber: true } },
                            receivedByUser: {
                                select: { firstName: true, lastName: true, email: true },
                            },
                        },
                    });
                }
                break;
            }
            default:
                relatedData = null;
                break;
        }
        res.status(200).json({
            success: true,
            data: relatedData,
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('Error fetching transaction details:', err);
        res.status(500).json({
            success: false,
            message: 'Internal server error',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
const all = {
    createBankDetail,
    updateBankDetail,
    getBankDetail,
    listBankDetails,
    updateBankDetailStatus,
    listBankTransactions,
    deleteBankDetail,
    reconcileTransaction,
    listFinancialDetails,
    listBankTransactionsReconciled,
    getBankTransactionDetails,
};
module.exports = { ...all };
module.exports.createBankDetail = createBankDetail;
module.exports.updateBankDetail = updateBankDetail;
module.exports.getBankDetail = getBankDetail;
module.exports.listBankDetails = listBankDetails;
module.exports.updateBankDetailStatus = updateBankDetailStatus;
module.exports.listBankTransactions = listBankTransactions;
module.exports.deleteBankDetail = deleteBankDetail;
module.exports.reconcileTransaction = reconcileTransaction;
module.exports.listFinancialDetails = listFinancialDetails;
module.exports.listBankTransactionsReconciled = listBankTransactionsReconciled;
module.exports.getBankTransactionDetails = getBankTransactionDetails;
//# sourceMappingURL=bankDetailController.js.map