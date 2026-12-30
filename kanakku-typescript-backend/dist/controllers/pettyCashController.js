"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.createPettyCash = createPettyCash;
exports.listPettyCash = listPettyCash;
exports.returnPettyCash = returnPettyCash;
exports.listPettyCashTransactions = listPettyCashTransactions;
exports.getFinancialSummary = getFinancialSummary;
const client_1 = require("@prisma/client");
const dayjs_1 = __importDefault(require("dayjs"));
const prisma_1 = require("../lib/prisma");
const tenantScope_1 = require("../lib/tenantScope");
const explainedBankFields_1 = require("../lib/moneyFlow/explainedBankFields");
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
async function createPettyCash(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { bankAccountId, amount: rawAmount, paymentModeId, } = req.body;
        const amount = parseFloat(String(rawAmount));
        if (Number.isNaN(amount) || amount <= 0) {
            res.status(400).json({
                success: false,
                message: 'Invalid amount',
            });
            return;
        }
        if (!bankAccountId || !paymentModeId) {
            res.status(400).json({
                success: false,
                message: 'bankAccountId and paymentModeId are required',
            });
            return;
        }
        const result = await prisma_1.prisma.$transaction(async (tx) => {
            const paymentMode = await tx.paymentMode.findUnique({
                where: { id: paymentModeId },
            });
            if (!paymentMode) {
                return { status: 404, body: { success: false, message: 'Payment mode not found' } };
            }
            const bankAccount = await tx.bankDetail.findUnique({
                where: { id: bankAccountId },
            });
            if (!bankAccount || bankAccount.isDeleted) {
                return { status: 404, body: { success: false, message: 'Bank account not found' } };
            }
            const bankBalance = Number(bankAccount.currentBalance ?? 0);
            if (bankBalance < amount) {
                return { status: 400, body: { success: false, message: 'Insufficient bank balance' } };
            }
            const bankTransactionType = paymentMode.slug === 'cash' ? 'WITHDRAWAL' : 'TRANSFER_OUT';
            let pettyCash = await tx.pettyCash.findFirst({ where: { userId } });
            const pettyBalanceBefore = pettyCash ? Number(pettyCash.currentBalance ?? 0) : 0;
            const pettyBalanceAfter = pettyBalanceBefore + amount;
            if (!pettyCash) {
                pettyCash = await tx.pettyCash.create({
                    data: {
                        userId,
                        openingBalance: toDecimal(amount),
                        currentBalance: toDecimal(amount),
                        asOnDate: new Date(),
                    },
                });
            }
            else {
                pettyCash = await tx.pettyCash.update({
                    where: { id: pettyCash.id },
                    data: {
                        currentBalance: toDecimal(pettyBalanceAfter),
                        asOnDate: new Date(),
                    },
                });
            }
            const bankBalanceAfter = bankBalance - amount;
            const bankTransaction = await tx.bankTransaction.create({
                data: {
                    bankAccountId: bankAccount.id,
                    transactionDate: new Date(),
                    type: bankTransactionType,
                    amount: toDecimal(amount),
                    balanceBefore: toDecimal(bankBalance),
                    balanceAfter: toDecimal(bankBalanceAfter),
                    paymentModeId: paymentModeId,
                    relatedType: 'PETTYCASH',
                    relatedId: pettyCash.id,
                    remarks: 'Transfer to petty cash',
                    ...(0, explainedBankFields_1.explainedBankFields)({
                        postedSourceType: 'PettyCash',
                        postedSourceId: pettyCash.id,
                        posted: false,
                        approvedById: userId,
                        approvedAt: new Date(),
                    }),
                },
            });
            await tx.bankDetail.update({
                where: { id: bankAccount.id },
                data: {
                    currentBalance: toDecimal(bankBalanceAfter),
                    asOnDate: new Date(),
                },
            });
            const pettyTransaction = await tx.pettyCashTransaction.create({
                data: {
                    pettyCashId: pettyCash.id,
                    transactionDate: new Date(),
                    transactionType: 'ADD',
                    amount: toDecimal(amount),
                    balanceBefore: toDecimal(pettyBalanceBefore),
                    balanceAfter: toDecimal(pettyBalanceAfter),
                    remarks: 'Transferred from bank account',
                    relatedType: 'BANK',
                    relatedId: bankTransaction.id,
                },
            });
            return {
                status: 201,
                body: {
                    success: true,
                    message: 'Petty cash created/updated successfully with bank transfer',
                    data: {
                        pettyCash,
                        bankTransaction: {
                            ...bankTransaction,
                            type: bankTransactionType,
                            paymentMode: paymentMode.name,
                        },
                        pettyTransaction,
                    },
                },
            };
        });
        res.status(result.status).json(result.body);
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('Petty cash creation error:', err);
        res.status(500).json({
            success: false,
            message: 'Error creating petty cash',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function listPettyCash(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const pettyCash = await prisma_1.prisma.pettyCash.findFirst({
            where: { isDeleted: false, userId },
        });
        if (!pettyCash) {
            res.status(200).json({
                success: true,
                message: 'No petty cash found',
                data: { pettyCash: null },
            });
            return;
        }
        const pettyCashData = {
            id: pettyCash.id,
            openingBalance: Number(pettyCash.openingBalance ?? 0),
            currentBalance: Number(pettyCash.currentBalance ?? 0),
            asOnDate: pettyCash.asOnDate,
            createdAt: pettyCash.createdAt,
            updatedAt: pettyCash.updatedAt,
        };
        res.status(200).json({
            success: true,
            message: 'Petty cash details fetched successfully',
            data: {
                pettyCash: pettyCashData,
            },
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('List petty cash error:', err);
        res.status(500).json({
            success: false,
            message: 'Error fetching petty cash details',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function returnPettyCash(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { bankAccountId, amount: rawAmount, paymentModeId, remarks, } = req.body;
        if (!bankAccountId || rawAmount === undefined || rawAmount === null || rawAmount === '' || !paymentModeId) {
            res.status(400).json({
                success: false,
                message: 'bankAccountId, amount, and paymentModeId are required',
            });
            return;
        }
        const result = await prisma_1.prisma.$transaction(async (tx) => {
            const paymentMode = await tx.paymentMode.findUnique({
                where: { id: paymentModeId },
            });
            if (!paymentMode) {
                return { status: 404, body: { success: false, message: 'Payment mode not found' } };
            }
            const pettyCash = await tx.pettyCash.findFirst({ where: { userId } });
            if (!pettyCash) {
                return { status: 404, body: { success: false, message: 'Petty cash not found' } };
            }
            const pettyBalanceBefore = Number(pettyCash.currentBalance ?? 0);
            const returnAmount = parseFloat(String(rawAmount));
            if (Number.isNaN(returnAmount) || returnAmount <= 0) {
                return {
                    status: 400,
                    body: { success: false, message: 'Invalid amount' },
                };
            }
            if (pettyBalanceBefore < returnAmount) {
                return {
                    status: 400,
                    body: { success: false, message: 'Insufficient petty cash balance' },
                };
            }
            const bankAccount = await tx.bankDetail.findUnique({
                where: { id: bankAccountId },
            });
            if (!bankAccount || bankAccount.isDeleted) {
                return { status: 404, body: { success: false, message: 'Bank account not found' } };
            }
            const pettyBalanceAfter = pettyBalanceBefore - returnAmount;
            const bankBalanceBefore = Number(bankAccount.currentBalance ?? 0);
            const bankBalanceAfter = bankBalanceBefore + returnAmount;
            const bankTransactionType = paymentMode.slug === 'cash' ? 'DEPOSIT' : 'TRANSFER_IN';
            const bankTransaction = await tx.bankTransaction.create({
                data: {
                    bankAccountId: bankAccount.id,
                    transactionDate: new Date(),
                    type: bankTransactionType,
                    amount: toDecimal(returnAmount),
                    balanceBefore: toDecimal(bankBalanceBefore),
                    balanceAfter: toDecimal(bankBalanceAfter),
                    paymentModeId: paymentModeId,
                    relatedType: 'PETTYCASH',
                    relatedId: pettyCash.id,
                    remarks: remarks || 'Returned petty cash deposit',
                    ...(0, explainedBankFields_1.explainedBankFields)({
                        postedSourceType: 'PettyCash',
                        postedSourceId: pettyCash.id,
                        posted: false,
                        approvedById: userId,
                        approvedAt: new Date(),
                    }),
                },
            });
            const pettyTransaction = await tx.pettyCashTransaction.create({
                data: {
                    pettyCashId: pettyCash.id,
                    transactionDate: new Date(),
                    transactionType: 'RETURN',
                    amount: toDecimal(returnAmount),
                    balanceBefore: toDecimal(pettyBalanceBefore),
                    balanceAfter: toDecimal(pettyBalanceAfter),
                    remarks: remarks || 'Returned to bank',
                    relatedType: 'BANK',
                    relatedId: bankTransaction.id,
                },
            });
            const updatedPettyCash = await tx.pettyCash.update({
                where: { id: pettyCash.id },
                data: {
                    currentBalance: toDecimal(pettyBalanceAfter),
                    asOnDate: new Date(),
                },
            });
            const updatedBankAccount = await tx.bankDetail.update({
                where: { id: bankAccount.id },
                data: {
                    currentBalance: toDecimal(bankBalanceAfter),
                    asOnDate: new Date(),
                },
            });
            return {
                status: 200,
                body: {
                    success: true,
                    message: 'Petty cash successfully returned to bank',
                    data: {
                        pettyCash: updatedPettyCash,
                        bankAccount: updatedBankAccount,
                        pettyTransaction,
                        bankTransaction: {
                            ...bankTransaction,
                            type: bankTransactionType,
                            paymentMode: paymentMode.name,
                        },
                    },
                },
            };
        });
        res.status(result.status).json(result.body);
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('Petty cash return error:', err);
        res.status(500).json({
            success: false,
            message: 'Error returning petty cash',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function listPettyCashTransactions(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { page = '1', limit = '10', search = '', transactionType, relatedType, startDate, endDate, } = req.query;
        const pageN = Number(page);
        const limitN = Number(limit);
        const skip = (pageN - 1) * limitN;
        const where = {
            isDeleted: false,
            pettyCash: { userId },
        };
        if (transactionType &&
            ['ADD', 'SPEND', 'RETURN'].includes(transactionType)) {
            where.transactionType = transactionType;
        }
        if (relatedType &&
            ['BANK', 'SUPPLIER_PAYMENT', 'EXPENSE'].includes(relatedType)) {
            where.relatedType = relatedType;
        }
        if (startDate || endDate) {
            where.transactionDate = {};
            if (startDate)
                where.transactionDate.gte = new Date(startDate);
            if (endDate)
                where.transactionDate.lte = new Date(endDate);
        }
        if (search) {
            where.OR = [{ remarks: { contains: search } }];
        }
        const [total, txns] = await Promise.all([
            prisma_1.prisma.pettyCashTransaction.count({ where }),
            prisma_1.prisma.pettyCashTransaction.findMany({
                where,
                orderBy: { transactionDate: 'desc' },
                skip,
                take: limitN,
            }),
        ]);
        const bankRelatedIds = txns
            .filter((t) => t.relatedType === 'BANK')
            .map((t) => t.relatedId);
        const bankTransactions = bankRelatedIds.length
            ? await prisma_1.prisma.bankTransaction.findMany({
                where: { id: { in: bankRelatedIds } },
                include: {
                    bankAccount: true,
                    paymentMode: true,
                },
            })
            : [];
        const bankTxMap = new Map(bankTransactions.map((bt) => [bt.id, bt]));
        const formatted = txns.map((txn) => {
            const bankTx = txn.relatedType === 'BANK' ? bankTxMap.get(txn.relatedId) : undefined;
            let displayPaymentMode;
            if (txn.relatedType === 'BANK' && bankTx?.paymentMode) {
                displayPaymentMode = {
                    id: bankTx.paymentMode.id,
                    name: bankTx.paymentMode.name,
                    slug: bankTx.paymentMode.slug,
                };
            }
            else if (txn.relatedType === 'EXPENSE') {
                displayPaymentMode = { name: 'Petty Cash', slug: 'petty_cash' };
            }
            else if (txn.relatedType === 'SUPPLIER_PAYMENT') {
                displayPaymentMode = { name: 'Petty Cash', slug: 'petty_cash' };
            }
            else {
                displayPaymentMode = { name: 'Unknown', slug: 'unknown' };
            }
            let transactionSource;
            if (txn.relatedType === 'BANK') {
                const bankDetail = bankTx?.bankAccount;
                transactionSource = {
                    type: bankTx?.type ?? '',
                    bankInfo: {
                        bankName: bankDetail?.bankName ?? null,
                        accountHolderName: bankDetail?.accountHoldername ?? null,
                        accountNumber: bankDetail?.accountNumber ?? null,
                        ifscCode: bankDetail?.IFSCCode ?? null,
                    },
                };
            }
            else if (txn.relatedType === 'EXPENSE') {
                transactionSource = {
                    type: 'EXPENSE_PAYMENT',
                    description: 'Expense Payment',
                };
            }
            else if (txn.relatedType === 'SUPPLIER_PAYMENT') {
                transactionSource = {
                    type: 'SUPPLIER_PAYMENT',
                    description: 'Supplier Payment',
                };
            }
            else {
                transactionSource = {
                    type: 'OTHER',
                    description: 'Other Transaction',
                };
            }
            return {
                id: txn.id,
                transactionDate: txn.transactionDate,
                transactionType: txn.transactionType,
                relatedType: txn.relatedType,
                amount: Number(txn.amount),
                balanceBefore: Number(txn.balanceBefore),
                balanceAfter: Number(txn.balanceAfter),
                remarks: txn.remarks,
                paymentMode: displayPaymentMode,
                transactionSource,
                createdAt: txn.createdAt,
                updatedAt: txn.updatedAt,
            };
        });
        res.status(200).json({
            success: true,
            message: 'Petty cash transactions fetched successfully',
            data: {
                transactions: formatted,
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
        console.error('List petty cash transactions error:', err);
        res.status(500).json({
            success: false,
            message: 'Error fetching petty cash transactions',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function getFinancialSummary(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const bankAggregate = await prisma_1.prisma.bankDetail.aggregate({
            where: { userId, isDeleted: false, status: true },
            _sum: { currentBalance: true },
        });
        const pettyAggregate = await prisma_1.prisma.pettyCash.aggregate({
            where: { isDeleted: false, userId },
            _sum: { currentBalance: true },
        });
        const bankCurrentBalance = Number(bankAggregate._sum.currentBalance ?? 0);
        const pettyCashCurrentBalance = Number(pettyAggregate._sum.currentBalance ?? 0);
        const today = (0, dayjs_1.default)();
        const start30 = today.subtract(29, 'day').startOf('day').toDate();
        const bankTx30Raw = await prisma_1.prisma.bankTransaction.findMany({
            where: { isDeleted: false, transactionDate: { gte: start30 }, bankAccount: { userId } },
            orderBy: { transactionDate: 'asc' },
            select: { transactionDate: true, balanceAfter: true },
        });
        const pettyTx30Raw = await prisma_1.prisma.pettyCashTransaction.findMany({
            where: { isDeleted: false, transactionDate: { gte: start30 }, pettyCash: { userId } },
            orderBy: { transactionDate: 'asc' },
            select: { transactionDate: true, balanceAfter: true },
        });
        const groupByDay = (rows) => {
            const map = new Map();
            for (const r of rows) {
                const key = (0, dayjs_1.default)(r.transactionDate).format('YYYY-MM-DD');
                map.set(key, Number(r.balanceAfter));
            }
            return map;
        };
        const bankByDay = groupByDay(bankTx30Raw);
        const pettyByDay = groupByDay(pettyTx30Raw);
        const last30Days = [];
        for (let i = 0; i < 30; i++) {
            const dateObj = today.subtract(29 - i, 'day');
            const dateLabel = dateObj.format('D MMM');
            const dateKey = dateObj.format('YYYY-MM-DD');
            const bank = bankByDay.get(dateKey) ?? bankCurrentBalance;
            const petty = pettyByDay.get(dateKey) ?? pettyCashCurrentBalance;
            last30Days.push({
                label: dateLabel,
                bank: Number(bank),
                pettyCash: Number(petty),
            });
        }
        const start12 = today.subtract(11, 'month').startOf('month').toDate();
        const bankTx12Raw = await prisma_1.prisma.bankTransaction.findMany({
            where: { isDeleted: false, transactionDate: { gte: start12 }, bankAccount: { userId } },
            orderBy: { transactionDate: 'asc' },
            select: { transactionDate: true, balanceAfter: true },
        });
        const pettyTx12Raw = await prisma_1.prisma.pettyCashTransaction.findMany({
            where: { isDeleted: false, transactionDate: { gte: start12 }, pettyCash: { userId } },
            orderBy: { transactionDate: 'asc' },
            select: { transactionDate: true, balanceAfter: true },
        });
        const groupByMonth = (rows) => {
            const map = new Map();
            for (const r of rows) {
                const d = (0, dayjs_1.default)(r.transactionDate);
                const key = `${d.year()}-${d.month() + 1}`;
                map.set(key, Number(r.balanceAfter));
            }
            return map;
        };
        const bankByMonth = groupByMonth(bankTx12Raw);
        const pettyByMonth = groupByMonth(pettyTx12Raw);
        const last12Months = [];
        for (let i = 0; i < 12; i++) {
            const date = today.subtract(11 - i, 'month');
            const label = date.format('MMM YYYY');
            const month = date.month() + 1;
            const year = date.year();
            const key = `${year}-${month}`;
            const bank = bankByMonth.get(key) ?? bankCurrentBalance;
            const petty = pettyByMonth.get(key) ?? pettyCashCurrentBalance;
            last12Months.push({
                label,
                bank: Number(bank),
                pettyCash: Number(petty),
            });
        }
        res.status(200).json({
            success: true,
            data: {
                totals: {
                    bankCurrentBalance,
                    pettyCashCurrentBalance,
                },
                chartData: {
                    last30Days,
                    last12Months,
                },
            },
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('Error in getFinancialSummary:', err);
        res.status(500).json({
            success: false,
            message: 'Something went wrong.',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
const _scopeRef = tenantScope_1.tenantScope;
module.exports = {
    createPettyCash,
    listPettyCash,
    returnPettyCash,
    listPettyCashTransactions,
    getFinancialSummary,
};
module.exports.createPettyCash = createPettyCash;
module.exports.listPettyCash = listPettyCash;
module.exports.returnPettyCash = returnPettyCash;
module.exports.listPettyCashTransactions = listPettyCashTransactions;
module.exports.getFinancialSummary = getFinancialSummary;
//# sourceMappingURL=pettyCashController.js.map