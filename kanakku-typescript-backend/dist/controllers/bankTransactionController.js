"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.list = list;
exports.getById = getById;
exports.create = create;
exports.remove = remove;
exports.importPreview = importPreview;
exports.importConfirm = importConfirm;
exports.suggestMatches = suggestMatches;
exports.link = link;
exports.unlink = unlink;
exports.analyse = analyse;
exports.analyseAll = analyseAll;
exports.approveBankTransaction = approveBankTransaction;
exports.rejectBankTransaction = rejectBankTransaction;
const client_1 = require("@prisma/client");
const sync_1 = require("csv-parse/sync");
const prisma_1 = require("../lib/prisma");
const tenantScope_1 = require("../lib/tenantScope");
const reconciliationMatcher_1 = require("../lib/reconciliationMatcher");
const applyProposal_1 = require("../lib/moneyFlow/applyProposal");
const explainPosting_1 = require("../lib/moneyFlow/explainPosting");
const explanationHints_1 = require("../lib/moneyFlow/explanationHints");
const types_1 = require("../lib/moneyFlow/types");
const prismaError_1 = require("../middleware/prismaError");
function toNumber(v) {
    if (v === null || v === undefined)
        return 0;
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
}
function isDebitType(t) {
    return t === 'WITHDRAWAL' || t === 'TRANSFER_OUT' || t === 'PAYMENT';
}
const MONEY_IN_TYPES = new Set(['DEPOSIT', 'RECEIPT', 'TRANSFER_IN']);
const DOCUMENT_RELATED_TYPES = new Set([
    'INVOICE_PAYMENT',
    'SUPPLIER_PAYMENT',
    'EXPENSE',
    'PETTYCASH',
]);
function isDocumentLinked(relatedType, relatedId) {
    return relatedType !== null && DOCUMENT_RELATED_TYPES.has(relatedType) && relatedId !== null;
}
function txnDirection(type) {
    return MONEY_IN_TYPES.has(type) ? 'money_in' : 'money_out';
}
async function resolveDefaultCurrencyCode() {
    const defaultCurrency = await prisma_1.prisma.currency.findFirst({
        where: { isDefault: true, isDeleted: false },
        select: { code: true },
    });
    return defaultCurrency?.code ?? null;
}
async function getOrCreateDefaultPaymentMode(tx) {
    const slug = 'other';
    const existing = await tx.paymentMode.findUnique({ where: { slug } });
    if (existing) {
        return { id: existing.id, name: existing.name, slug: existing.slug };
    }
    const created = await tx.paymentMode.create({
        data: { name: 'Other', slug, status: true },
    });
    return { id: created.id, name: created.name, slug: created.slug };
}
function contactName(c) {
    if (!c)
        return null;
    if (c.organisation)
        return c.organisation;
    const full = [c.firstName, c.lastName].filter(Boolean).join(' ').trim();
    return full || null;
}
async function buildExplanationMap(txns, userId) {
    const out = new Map();
    const invoicePaymentIds = new Set();
    const supplierPaymentIds = new Set();
    const expenseIds = new Set();
    const srcOf = new Map();
    for (const t of txns) {
        const postedType = t.postedSourceType;
        const postedId = t.postedSourceId;
        const rel = t.relatedType;
        const relId = t.relatedId;
        if (t.explainStatus !== 'EXPLAINED') {
            if (rel === 'INVOICE_PAYMENT' && relId) {
                invoicePaymentIds.add(relId);
                srcOf.set(t.id, { model: 'invoicePayment', id: relId });
            }
            else if (rel === 'SUPPLIER_PAYMENT' && relId) {
                supplierPaymentIds.add(relId);
                srcOf.set(t.id, { model: 'supplierPayment', id: relId });
            }
            else if (rel === 'EXPENSE' && relId) {
                expenseIds.add(relId);
                srcOf.set(t.id, { model: 'expense', id: relId });
            }
            else {
                srcOf.set(t.id, null);
            }
            continue;
        }
        if ((postedType === 'InvoicePayment' && postedId) || (rel === 'INVOICE_PAYMENT' && relId)) {
            const id = (postedType === 'InvoicePayment' ? postedId : relId);
            invoicePaymentIds.add(id);
            srcOf.set(t.id, { model: 'invoicePayment', id });
        }
        else if ((postedType === 'SupplierPayment' && postedId) ||
            (rel === 'SUPPLIER_PAYMENT' && relId)) {
            const id = (postedType === 'SupplierPayment' ? postedId : relId);
            supplierPaymentIds.add(id);
            srcOf.set(t.id, { model: 'supplierPayment', id });
        }
        else if ((postedType === 'Expense' && postedId) || (rel === 'EXPENSE' && relId)) {
            const id = (postedType === 'Expense' ? postedId : relId);
            expenseIds.add(id);
            srcOf.set(t.id, { model: 'expense', id });
        }
        else if (t.categoryId) {
            srcOf.set(t.id, { model: 'category' });
        }
        else if (t.transactionTypeKey) {
            srcOf.set(t.id, { model: 'typeKey' });
        }
        else {
            srcOf.set(t.id, null);
        }
    }
    const [invoicePayments, supplierPayments, expenses] = await Promise.all([
        invoicePaymentIds.size
            ? prisma_1.prisma.invoicePayment.findMany({
                where: { id: { in: [...invoicePaymentIds] }, invoice: { userId } },
                select: {
                    id: true,
                    invoice: {
                        select: {
                            id: true,
                            invoiceNumber: true,
                            customer: { select: { name: true } },
                            contact: { select: { firstName: true, lastName: true, organisation: true } },
                        },
                    },
                },
            })
            : Promise.resolve([]),
        supplierPaymentIds.size
            ? prisma_1.prisma.supplierPayment.findMany({
                where: { id: { in: [...supplierPaymentIds] }, purchase: { userId } },
                select: {
                    id: true,
                    purchase: {
                        select: {
                            id: true,
                            purchaseId: true,
                            supplier: { select: { supplier_name: true } },
                            contact: { select: { firstName: true, lastName: true, organisation: true } },
                        },
                    },
                },
            })
            : Promise.resolve([]),
        expenseIds.size
            ? prisma_1.prisma.expense.findMany({
                where: { id: { in: [...expenseIds] }, userId },
                select: {
                    id: true,
                    description: true,
                    expenseCategory: { select: { title: true } },
                    supplier: { select: { supplier_name: true } },
                    contact: { select: { firstName: true, lastName: true, organisation: true } },
                },
            })
            : Promise.resolve([]),
    ]);
    const invoicePaymentById = new Map(invoicePayments.map((p) => [p.id, p]));
    const supplierPaymentById = new Map(supplierPayments.map((p) => [p.id, p]));
    const expenseById = new Map(expenses.map((e) => [e.id, e]));
    const categoryIds = new Set();
    const jeSourceIds = new Set();
    const jeSourceTypes = new Set();
    for (const t of txns) {
        const src = srcOf.get(t.id);
        if (!src)
            continue;
        if (src.model === 'category' && t.category?.accountId) {
            categoryIds.add(t.category.accountId);
        }
        if (t.postedSourceType && t.postedSourceId) {
            jeSourceTypes.add(t.postedSourceType);
            jeSourceIds.add(t.postedSourceId);
        }
    }
    const [catAccounts, journalEntries] = await Promise.all([
        categoryIds.size
            ? prisma_1.prisma.account.findMany({
                where: { id: { in: [...categoryIds] }, userId },
                select: { id: true, code: true, name: true },
            })
            : Promise.resolve([]),
        jeSourceIds.size
            ? prisma_1.prisma.journalEntry.findMany({
                where: {
                    userId,
                    isDeleted: false,
                    sourceType: { in: [...jeSourceTypes] },
                    sourceId: { in: [...jeSourceIds] },
                },
                select: {
                    sourceType: true,
                    sourceId: true,
                    lines: {
                        select: {
                            accountId: true,
                            debit: true,
                            credit: true,
                            account: { select: { code: true, name: true } },
                        },
                    },
                },
            })
            : Promise.resolve([]),
    ]);
    const catAccountById = new Map(catAccounts.map((a) => [a.id, a]));
    const jeByKey = new Map(journalEntries.map((je) => [`${je.sourceType}:${je.sourceId}`, je]));
    function resolvePostedAccount(t) {
        if (!t.postedSourceType || !t.postedSourceId)
            return null;
        const je = jeByKey.get(`${t.postedSourceType}:${t.postedSourceId}`);
        if (!je || je.lines.length === 0)
            return null;
        const nonBank = je.lines.filter((l) => l.accountId !== t.bankGlAccountId);
        const candidates = nonBank.length ? nonBank : je.lines;
        const principal = candidates.reduce((best, l) => {
            const amt = Math.abs(toNumber(l.debit)) + Math.abs(toNumber(l.credit));
            const bestAmt = Math.abs(toNumber(best.debit)) + Math.abs(toNumber(best.credit));
            return amt > bestAmt ? l : best;
        });
        const a = principal.account;
        return a ? { code: a.code, name: a.name } : null;
    }
    for (const t of txns) {
        const src = srcOf.get(t.id) ?? null;
        if (!src)
            continue;
        const posted = resolvePostedAccount(t);
        const linkage = {
            relatedType: t.relatedType,
            relatedId: t.relatedId,
            accountCode: posted?.code ?? null,
            accountName: posted?.name ?? null,
        };
        if (src.model === 'invoicePayment') {
            const p = invoicePaymentById.get(src.id);
            if (!p?.invoice)
                continue;
            const inv = p.invoice;
            const no = inv.invoiceNumber ?? inv.id;
            const party = inv.customer?.name ?? contactName(inv.contact) ?? null;
            out.set(t.id, {
                kind: 'invoice',
                label: `Invoice ${no}${party ? ` — ${party}` : ''}`,
                documentNo: no,
                partyName: party,
                link: `/admin/invoices/${inv.id}`,
                entityId: inv.id,
                ...linkage,
            });
        }
        else if (src.model === 'supplierPayment') {
            const p = supplierPaymentById.get(src.id);
            if (!p?.purchase)
                continue;
            const pur = p.purchase;
            const no = pur.purchaseId ?? pur.id;
            const party = pur.supplier?.supplier_name ?? contactName(pur.contact) ?? null;
            out.set(t.id, {
                kind: 'bill',
                label: `Bill ${no}${party ? ` — ${party}` : ''}`,
                documentNo: no,
                partyName: party,
                link: `/admin/purchases/${pur.id}`,
                entityId: pur.id,
                ...linkage,
            });
        }
        else if (src.model === 'expense') {
            const e = expenseById.get(src.id);
            const detail = e?.expenseCategory?.title ?? e?.description ?? t.explainedDescription ?? null;
            const party = e?.supplier?.supplier_name ?? contactName(e?.contact ?? null) ?? null;
            out.set(t.id, {
                kind: 'expense',
                label: `Expense${detail ? ` — ${detail}` : ''}`,
                documentNo: null,
                partyName: party,
                link: null,
                entityId: e?.id ?? src.id,
                ...linkage,
            });
        }
        else if (src.model === 'category') {
            const name = t.category?.name ?? null;
            const catAcc = t.category?.accountId ? catAccountById.get(t.category.accountId) : null;
            out.set(t.id, {
                kind: 'category',
                label: name ?? 'Categorised',
                documentNo: null,
                partyName: null,
                link: null,
                entityId: t.categoryId,
                ...linkage,
                accountCode: catAcc?.code ?? linkage.accountCode,
                accountName: catAcc?.name ?? linkage.accountName,
            });
        }
        else if (src.model === 'typeKey') {
            const def = t.transactionTypeKey ? (0, types_1.getTransactionType)(t.transactionTypeKey) : undefined;
            const kind = transactionTypeKind(t.transactionTypeKey);
            out.set(t.id, {
                kind,
                label: def?.label ?? t.explainedDescription ?? 'Explained',
                documentNo: null,
                partyName: null,
                link: null,
                entityId: t.relatedId,
                ...linkage,
            });
        }
    }
    return out;
}
function transactionTypeKind(key) {
    if (!key)
        return 'other';
    const def = (0, types_1.getTransactionType)(key);
    switch (def?.postingBehaviour) {
        case 'owner_funds':
            return 'owner';
        case 'user_payment':
            return 'user';
        case 'capital_asset':
        case 'asset_disposal':
            return 'asset';
        case 'credit_note_link':
            return 'credit_note';
        default:
            return 'category';
    }
}
async function buildProposal(t, userId) {
    if (t.explainStatus !== 'FOR_APPROVAL')
        return null;
    const base = { confidence: t.matchConfidence, score: t.matchScore };
    if (t.proposedRelatedType === 'INVOICE' && t.proposedRelatedId) {
        const inv = await prisma_1.prisma.invoice.findFirst({
            where: { id: t.proposedRelatedId, userId },
            select: {
                id: true,
                invoiceNumber: true,
                customer: { select: { name: true } },
                contact: { select: { firstName: true, lastName: true, organisation: true } },
            },
        });
        if (inv) {
            const no = inv.invoiceNumber ?? inv.id;
            const party = inv.customer?.name ?? contactName(inv.contact) ?? null;
            return {
                kind: 'invoice',
                label: `Proposed: Invoice ${no}${party ? ` — ${party}` : ''}`,
                documentNo: no,
                partyName: party,
                link: `/admin/invoices/${inv.id}`,
                ...base,
            };
        }
    }
    else if (t.proposedRelatedType === 'PURCHASE' && t.proposedRelatedId) {
        const pur = await prisma_1.prisma.purchase.findFirst({
            where: { id: t.proposedRelatedId, userId },
            select: {
                id: true,
                purchaseId: true,
                supplier: { select: { supplier_name: true } },
                contact: { select: { firstName: true, lastName: true, organisation: true } },
            },
        });
        if (pur) {
            const no = pur.purchaseId ?? pur.id;
            const party = pur.supplier?.supplier_name ?? contactName(pur.contact) ?? null;
            return {
                kind: 'bill',
                label: `Proposed: Bill ${no}${party ? ` — ${party}` : ''}`,
                documentNo: no,
                partyName: party,
                link: `/admin/purchases/${pur.id}`,
                ...base,
            };
        }
    }
    if (t.proposedCategoryId) {
        const cat = await prisma_1.prisma.transactionCategory.findFirst({
            where: { id: t.proposedCategoryId, userId },
            select: { name: true },
        });
        if (cat) {
            return {
                kind: 'category',
                label: `Proposed: ${cat.name}`,
                documentNo: null,
                partyName: null,
                link: null,
                ...base,
            };
        }
    }
    const def = t.proposedTransactionTypeKey
        ? (0, types_1.getTransactionType)(t.proposedTransactionTypeKey)
        : undefined;
    return {
        kind: transactionTypeKind(t.proposedTransactionTypeKey),
        label: `Proposed: ${def?.label ?? 'Match'}`,
        documentNo: null,
        partyName: null,
        link: null,
        ...base,
    };
}
async function list(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const page = Math.max(1, parseInt(req.query.page ?? '1', 10));
        const limit = Math.min(100, Math.max(1, parseInt(req.query.limit ?? '20', 10)));
        const accounts = await prisma_1.prisma.bankDetail.findMany({
            where: { userId, isDeleted: false },
            select: { id: true },
        });
        const accountIds = accounts.map((a) => a.id);
        const baseWhere = {
            bankAccountId: { in: accountIds },
            isDeleted: false,
        };
        const where = { ...baseWhere };
        const bankAccountIdFilter = req.query.bankAccountId;
        if (bankAccountIdFilter)
            where.bankAccountId = bankAccountIdFilter;
        const type = req.query.type;
        if (type)
            where.type = type;
        const isReconciled = req.query.isReconciled;
        if (isReconciled === 'true' || isReconciled === 'false') {
            where.isReconciled = isReconciled === 'true';
        }
        const from = req.query.from;
        const to = req.query.to;
        if (from || to) {
            where.transactionDate = {
                ...(from ? { gte: new Date(from) } : {}),
                ...(to ? { lte: new Date(to) } : {}),
            };
        }
        const explainStatusFilter = req.query.explainStatus;
        if (explainStatusFilter) {
            where.explainStatus = explainStatusFilter;
        }
        const categoryIdFilter = req.query.categoryId;
        if (categoryIdFilter)
            where.categoryId = categoryIdFilter;
        const search = req.query.search?.trim();
        if (search) {
            where.OR = [
                { referenceNo: { contains: search } },
                { remarks: { contains: search } },
            ];
        }
        const [rows, total, companyDefaultCurrency, unexplainedCount, forApprovalCount, allCount] = await Promise.all([
            prisma_1.prisma.bankTransaction.findMany({
                where,
                include: {
                    bankAccount: {
                        select: {
                            id: true,
                            bankName: true,
                            accountNumber: true,
                            accountHoldername: true,
                            currencyCode: true,
                            accountId: true,
                        },
                    },
                    paymentMode: { select: { id: true, name: true, slug: true } },
                    category: { select: { id: true, name: true, group: true, accountId: true } },
                },
                orderBy: [{ transactionDate: 'desc' }, { createdAt: 'desc' }],
                skip: (page - 1) * limit,
                take: limit,
            }),
            prisma_1.prisma.bankTransaction.count({ where }),
            resolveDefaultCurrencyCode(),
            prisma_1.prisma.bankTransaction.count({ where: { ...baseWhere, explainStatus: 'UNEXPLAINED' } }),
            prisma_1.prisma.bankTransaction.count({ where: { ...baseWhere, explainStatus: 'FOR_APPROVAL' } }),
            prisma_1.prisma.bankTransaction.count({ where: baseWhere }),
        ]);
        const labelTxns = rows.map((r) => ({
            id: r.id,
            explainStatus: r.explainStatus,
            relatedType: r.relatedType,
            relatedId: r.relatedId,
            postedSourceType: r.postedSourceType,
            postedSourceId: r.postedSourceId,
            bankGlAccountId: r.bankAccount?.accountId ?? null,
            categoryId: r.categoryId,
            category: r.category
                ? { id: r.category.id, name: r.category.name, accountId: r.category.accountId }
                : null,
            transactionTypeKey: r.transactionTypeKey,
            userPaymentReason: r.userPaymentReason,
            explainedDescription: r.explainedDescription,
            proposedRelatedType: r.proposedRelatedType,
            proposedRelatedId: r.proposedRelatedId,
            proposedTransactionTypeKey: r.proposedTransactionTypeKey,
            proposedCategoryId: r.proposedCategoryId,
            matchConfidence: r.matchConfidence,
            matchScore: r.matchScore,
        }));
        const explanationMap = await buildExplanationMap(labelTxns, userId);
        const proposalMap = new Map();
        await Promise.all(labelTxns
            .filter((t) => t.explainStatus === 'FOR_APPROVAL')
            .map(async (t) => {
            const p = await buildProposal(t, userId);
            if (p)
                proposalMap.set(t.id, p);
        }));
        const transformed = rows.map((r) => ({
            id: r.id,
            bankAccountId: r.bankAccountId,
            bankAccount: r.bankAccount
                ? {
                    id: r.bankAccount.id,
                    bankName: r.bankAccount.bankName,
                    accountNumber: r.bankAccount.accountNumber,
                    accountHoldername: r.bankAccount.accountHoldername,
                    currencyCode: r.bankAccount.currencyCode,
                }
                : null,
            transactionDate: r.transactionDate,
            type: r.type,
            direction: txnDirection(r.type),
            amount: toNumber(r.amount),
            balanceBefore: toNumber(r.balanceBefore),
            balanceAfter: toNumber(r.balanceAfter),
            currencyCode: r.bankAccount?.currencyCode ?? companyDefaultCurrency ?? null,
            paymentMode: r.paymentMode
                ? { id: r.paymentMode.id, name: r.paymentMode.name, slug: r.paymentMode.slug }
                : null,
            referenceNo: r.referenceNo,
            remarks: r.remarks,
            relatedType: r.relatedType,
            relatedId: r.relatedId,
            isReconciled: r.isReconciled,
            reconciledBy: r.reconciledBy,
            reconciliationDate: r.reconciliationDate,
            explainStatus: r.explainStatus,
            autoPosted: r.autoPosted,
            transactionTypeKey: r.transactionTypeKey,
            explainedDescription: r.explainedDescription,
            categoryId: r.categoryId,
            category: r.category ?? null,
            explanation: explanationMap.get(r.id) ?? null,
            ...(r.explainStatus === 'FOR_APPROVAL'
                ? { proposal: proposalMap.get(r.id) ?? null }
                : {}),
        }));
        res.json({
            success: true,
            data: {
                bankTransactions: transformed,
                transactions: transformed,
                pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
                counts: {
                    unexplained: unexplainedCount,
                    forApproval: forApprovalCount,
                    all: allCount,
                },
            },
        });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('bankTransaction list error:', err);
        res.status(500).json({ success: false, message: 'Failed to list bank transactions' });
    }
}
async function getById(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const row = await prisma_1.prisma.bankTransaction.findFirst({
            where: { id, bankAccount: { userId, isDeleted: false }, isDeleted: false },
            include: {
                bankAccount: { select: { id: true, bankName: true, accountNumber: true } },
                paymentMode: { select: { id: true, name: true, slug: true } },
                category: { select: { id: true, name: true, group: true } },
            },
        });
        if (!row) {
            res.status(404).json({ success: false, message: 'Bank transaction not found' });
            return;
        }
        const labelTxn = {
            id: row.id,
            explainStatus: row.explainStatus,
            relatedType: row.relatedType,
            relatedId: row.relatedId,
            postedSourceType: row.postedSourceType,
            postedSourceId: row.postedSourceId,
            categoryId: row.categoryId,
            category: row.category ? { id: row.category.id, name: row.category.name } : null,
            transactionTypeKey: row.transactionTypeKey,
            userPaymentReason: row.userPaymentReason,
            explainedDescription: row.explainedDescription,
            proposedRelatedType: row.proposedRelatedType,
            proposedRelatedId: row.proposedRelatedId,
            proposedTransactionTypeKey: row.proposedTransactionTypeKey,
            proposedCategoryId: row.proposedCategoryId,
            matchConfidence: row.matchConfidence,
            matchScore: row.matchScore,
        };
        const explanationMap = await buildExplanationMap([labelTxn], userId);
        const proposal = row.explainStatus === 'FOR_APPROVAL' ? await buildProposal(labelTxn, userId) : null;
        res.json({
            success: true,
            data: {
                bankTransaction: {
                    ...row,
                    amount: toNumber(row.amount),
                    balanceBefore: toNumber(row.balanceBefore),
                    balanceAfter: toNumber(row.balanceAfter),
                    explanation: explanationMap.get(row.id) ?? null,
                    ...(row.explainStatus === 'FOR_APPROVAL' ? { proposal } : {}),
                },
            },
        });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('bankTransaction getById error:', err);
        res.status(500).json({ success: false, message: 'Failed to load bank transaction' });
    }
}
async function create(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const body = req.body;
        if (!body.bankAccountId || !body.amount || !body.type) {
            res.status(400).json({
                success: false,
                message: 'bankAccountId, type, amount required',
            });
            return;
        }
        const account = await prisma_1.prisma.bankDetail.findFirst({
            where: { id: body.bankAccountId, userId, isDeleted: false },
        });
        if (!account) {
            res.status(404).json({ success: false, message: 'Bank account not found' });
            return;
        }
        const amount = new client_1.Prisma.Decimal(Number(body.amount));
        const balanceBefore = new client_1.Prisma.Decimal((account.currentBalance ?? new client_1.Prisma.Decimal(0)).toString());
        const balanceAfter = isDebitType(body.type)
            ? balanceBefore.minus(amount)
            : balanceBefore.plus(amount);
        const autoPostEligibleIds = [];
        const created = await prisma_1.prisma.$transaction(async (tx) => {
            let paymentModeId = body.paymentModeId;
            if (!paymentModeId) {
                const pm = await getOrCreateDefaultPaymentMode(tx);
                paymentModeId = pm.id;
            }
            const t = await tx.bankTransaction.create({
                data: {
                    bankAccountId: body.bankAccountId,
                    transactionDate: body.transactionDate ? new Date(body.transactionDate) : new Date(),
                    type: body.type,
                    amount,
                    balanceBefore,
                    balanceAfter,
                    paymentModeId,
                    referenceNo: body.referenceNo || '',
                    remarks: body.remarks || '',
                    relatedType: 'MANUAL',
                    relatedId: null,
                },
            });
            await tx.bankDetail.update({
                where: { id: body.bankAccountId },
                data: { currentBalance: balanceAfter },
            });
            try {
                const applied = await (0, applyProposal_1.applyAutoMatch)(tx, {
                    id: t.id,
                    type: t.type,
                    amount: toNumber(t.amount),
                    transactionDate: t.transactionDate,
                    referenceNo: t.referenceNo,
                    remarks: t.remarks,
                    relatedType: t.relatedType,
                    explainStatus: t.explainStatus,
                }, userId);
                if (applied.autoPostEligible)
                    autoPostEligibleIds.push(t.id);
            }
            catch (matchErr) {
                console.error('bankTransaction create auto-analyse error:', matchErr);
            }
            return t;
        });
        await runAutoPostPass(userId, autoPostEligibleIds);
        res.status(201).json({
            success: true,
            message: 'Bank transaction created',
            data: {
                bankTransaction: {
                    ...created,
                    amount: toNumber(created.amount),
                    balanceBefore: toNumber(created.balanceBefore),
                    balanceAfter: toNumber(created.balanceAfter),
                },
            },
        });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('bankTransaction create error:', err);
        res.status(500).json({ success: false, message: 'Failed to create bank transaction' });
    }
}
async function remove(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const existing = await prisma_1.prisma.bankTransaction.findFirst({
            where: { id, bankAccount: { userId, isDeleted: false }, isDeleted: false },
        });
        if (!existing) {
            res.status(404).json({ success: false, message: 'Bank transaction not found' });
            return;
        }
        if (isDocumentLinked(existing.relatedType, existing.relatedId)) {
            res.status(409).json({
                success: false,
                message: `This transaction is linked to a ${existing.relatedType}; remove it by voiding/deleting that document instead of the bank transaction.`,
            });
            return;
        }
        await prisma_1.prisma.$transaction(async (tx) => {
            const appliedDelta = new client_1.Prisma.Decimal(existing.balanceAfter.toString()).minus(new client_1.Prisma.Decimal(existing.balanceBefore.toString()));
            const account = await tx.bankDetail.findFirst({
                where: { id: existing.bankAccountId, userId, isDeleted: false },
                select: { id: true, currentBalance: true },
            });
            if (account) {
                const newBalance = new client_1.Prisma.Decimal((account.currentBalance ?? new client_1.Prisma.Decimal(0)).toString()).minus(appliedDelta);
                await tx.bankDetail.update({
                    where: { id: account.id },
                    data: { currentBalance: newBalance },
                });
            }
            await tx.bankTransaction.update({ where: { id }, data: { isDeleted: true } });
        });
        res.json({ success: true, message: 'Bank transaction deleted' });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('bankTransaction remove error:', err);
        res.status(500).json({ success: false, message: 'Failed to delete bank transaction' });
    }
}
const REFERENCE_COLUMN_ALIASES = [
    'reference',
    'ref',
    'ref_no',
    'reference_no',
    'referenceno',
    'cheque',
    'cheque_no',
    'chq',
    'chq_no',
    'utr',
    'rrn',
    'transaction_id',
    'transaction id',
];
function extractReference(row) {
    for (const [key, value] of Object.entries(row)) {
        if (REFERENCE_COLUMN_ALIASES.includes(key.trim().toLowerCase())) {
            const trimmed = (value || '').trim();
            if (trimmed)
                return trimmed;
        }
    }
    return '';
}
async function importPreview(req, res) {
    try {
        (0, tenantScope_1.requireUserId)(req);
        const file = req.file;
        if (!file) {
            res.status(400).json({ success: false, message: 'CSV file required' });
            return;
        }
        const csvText = file.buffer.toString('utf-8');
        let records;
        try {
            records = (0, sync_1.parse)(csvText, {
                columns: true,
                skip_empty_lines: true,
                trim: true,
            });
        }
        catch (e) {
            res.status(400).json({
                success: false,
                message: `CSV parse error: ${e instanceof Error ? e.message : String(e)}`,
            });
            return;
        }
        const previewRows = records.map((row) => {
            const date = row.date || row.Date || row.transaction_date || '';
            const description = row.description || row.Description || row.narration || row.remarks || '';
            const amountStr = row.amount || row.Amount || '';
            const typeStr = (row.type || row.Type || '').toUpperCase();
            const reference = extractReference(row);
            const errors = [];
            if (!date || isNaN(new Date(date).getTime()))
                errors.push('invalid date');
            const amt = Number(amountStr);
            if (!Number.isFinite(amt) || amt === 0)
                errors.push('invalid amount');
            let inferredType = 'DEPOSIT';
            if (typeStr === 'WITHDRAWAL' || typeStr === 'DEBIT' || amt < 0) {
                inferredType = 'WITHDRAWAL';
            }
            return {
                date,
                description,
                amount: Math.abs(amt) || 0,
                type: inferredType,
                reference,
                ...(errors.length ? { error: errors.join('; ') } : {}),
            };
        });
        res.json({
            success: true,
            data: {
                previewRows,
                validCount: previewRows.filter((r) => !r.error).length,
                invalidCount: previewRows.filter((r) => r.error).length,
            },
        });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('bankTransaction importPreview error:', err);
        res.status(500).json({ success: false, message: 'Failed to parse CSV' });
    }
}
async function importConfirm(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const body = req.body;
        if (!body.bankAccountId || !Array.isArray(body.rows) || body.rows.length === 0) {
            res.status(400).json({
                success: false,
                message: 'bankAccountId + non-empty rows[] required',
            });
            return;
        }
        const account = await prisma_1.prisma.bankDetail.findFirst({
            where: { id: body.bankAccountId, userId, isDeleted: false },
        });
        if (!account) {
            res.status(404).json({ success: false, message: 'Bank account not found' });
            return;
        }
        let runningBalance = new client_1.Prisma.Decimal((account.currentBalance ?? new client_1.Prisma.Decimal(0)).toString());
        const autoPostEligibleIds = [];
        const created = await prisma_1.prisma.$transaction(async (tx) => {
            const pm = await getOrCreateDefaultPaymentMode(tx);
            const out = [];
            for (const row of body.rows) {
                const amount = new client_1.Prisma.Decimal(row.amount);
                const before = runningBalance;
                const isDebit = row.type === 'WITHDRAWAL';
                const after = isDebit ? before.minus(amount) : before.plus(amount);
                runningBalance = after;
                const t = await tx.bankTransaction.create({
                    data: {
                        bankAccountId: body.bankAccountId,
                        transactionDate: new Date(row.date),
                        type: row.type === 'WITHDRAWAL' ? 'WITHDRAWAL' : 'DEPOSIT',
                        amount,
                        balanceBefore: before,
                        balanceAfter: after,
                        paymentModeId: pm.id,
                        referenceNo: row.reference || '',
                        remarks: row.description,
                        relatedType: 'MANUAL',
                        relatedId: null,
                    },
                });
                try {
                    const applied = await (0, applyProposal_1.applyAutoMatch)(tx, {
                        id: t.id,
                        type: t.type,
                        amount: toNumber(t.amount),
                        transactionDate: t.transactionDate,
                        referenceNo: t.referenceNo,
                        remarks: t.remarks,
                        relatedType: t.relatedType,
                        explainStatus: t.explainStatus,
                    }, userId);
                    if (applied.autoPostEligible)
                        autoPostEligibleIds.push(t.id);
                }
                catch (matchErr) {
                    console.error('bankTransaction import auto-analyse error:', matchErr);
                }
                out.push({ id: t.id });
            }
            await tx.bankDetail.update({
                where: { id: body.bankAccountId },
                data: { currentBalance: runningBalance },
            });
            return out;
        });
        await runAutoPostPass(userId, autoPostEligibleIds);
        res.status(201).json({
            success: true,
            message: `${created.length} bank transactions imported`,
            data: { ids: created.map((c) => c.id) },
        });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('bankTransaction importConfirm error:', err);
        res.status(500).json({ success: false, message: 'Failed to import bank transactions' });
    }
}
async function suggestMatches(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const txn = await prisma_1.prisma.bankTransaction.findFirst({
            where: {
                id,
                bankAccount: { userId, isDeleted: false },
                isDeleted: false,
                isReconciled: false,
            },
        });
        if (!txn) {
            res
                .status(404)
                .json({ success: false, message: 'Bank transaction not found or already reconciled' });
            return;
        }
        const txnAmount = Number(txn.amount);
        const isInbound = txn.type === 'DEPOSIT' || txn.type === 'TRANSFER_IN' || txn.type === 'RECEIPT';
        let candidates = [];
        if (isInbound) {
            const payments = await prisma_1.prisma.invoicePayment.findMany({
                where: {
                    invoice: { userId, isDeleted: false },
                    paymentTransactionId: null,
                },
                include: {
                    invoice: { select: { id: true, invoiceNumber: true } },
                },
                orderBy: { received_on: 'desc' },
                take: 100,
            });
            candidates = payments.map((p) => ({
                id: p.id,
                kind: 'INVOICE_PAYMENT',
                amount: Number(p.amount),
                date: p.received_on,
                reference: p.notes ?? '',
                parentLabel: p.invoice?.invoiceNumber ?? p.invoiceId,
            }));
        }
        else {
            const payments = await prisma_1.prisma.supplierPayment.findMany({
                where: { createdBy: userId, isDeleted: false },
                include: {
                    purchase: { select: { id: true, purchaseId: true } },
                },
                orderBy: { paymentDate: 'desc' },
                take: 100,
            });
            candidates = payments.map((p) => ({
                id: p.id,
                kind: 'SUPPLIER_PAYMENT',
                amount: Number(p.paidAmount ?? p.amount),
                date: p.paymentDate,
                reference: p.referenceNumber ?? '',
                parentLabel: p.purchase?.purchaseId ?? p.purchaseId,
            }));
        }
        const matches = (0, reconciliationMatcher_1.matchBankTransaction)({
            txnAmount,
            txnDate: txn.transactionDate,
            txnReference: txn.referenceNo ?? '',
            candidates,
        });
        res.json({
            success: true,
            data: {
                bankTransactionId: txn.id,
                matches: matches.slice(0, 10).map((m) => ({
                    candidateId: m.candidate.id,
                    kind: m.candidate.kind,
                    amount: m.candidate.amount,
                    date: m.candidate.date,
                    reference: m.candidate.reference,
                    parentLabel: m.candidate.parentLabel,
                    score: m.score,
                    reasons: m.reasons,
                })),
            },
        });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('bankTransaction suggestMatches error:', err);
        res.status(500).json({ success: false, message: 'Failed to suggest matches' });
    }
}
async function link(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const body = req.body;
        if (!body.relatedType || !body.relatedId) {
            res
                .status(400)
                .json({ success: false, message: 'relatedType + relatedId required' });
            return;
        }
        const txn = await prisma_1.prisma.bankTransaction.findFirst({
            where: { id, bankAccount: { userId, isDeleted: false }, isDeleted: false },
        });
        if (!txn) {
            res.status(404).json({ success: false, message: 'Bank transaction not found' });
            return;
        }
        if (txn.explainStatus === 'EXPLAINED' || txn.postedSourceType != null) {
            res.status(409).json({
                success: false,
                message: `This transaction is linked to a posted document (${txn.postedSourceType ?? txn.relatedType ?? 'source'}); undo it by voiding/deleting that document instead of linking.`,
            });
            return;
        }
        if (txn.relatedType != null && txn.relatedType !== 'MANUAL') {
            res.status(409).json({
                success: false,
                message: `Bank transaction is already linked to its source (${txn.relatedType}${txn.relatedId ? ` ${txn.relatedId}` : ''}) and cannot be linked again.`,
            });
            return;
        }
        const alreadyLinked = await prisma_1.prisma.bankTransaction.findFirst({
            where: {
                id: { not: id },
                isDeleted: false,
                relatedType: body.relatedType,
                relatedId: body.relatedId,
                bankAccount: { userId, isDeleted: false },
            },
            select: { id: true },
        });
        if (alreadyLinked) {
            res.status(409).json({
                success: false,
                message: `This ${body.relatedType} (${body.relatedId}) is already reconciled to another bank transaction (${alreadyLinked.id}) and cannot be linked again.`,
            });
            return;
        }
        const updated = await prisma_1.prisma.bankTransaction.update({
            where: { id },
            data: {
                relatedType: body.relatedType,
                relatedId: body.relatedId,
                isReconciled: true,
                reconciledBy: userId,
                reconciliationDate: new Date(),
                reconciliationNote: body.note ?? null,
            },
        });
        res.json({
            success: true,
            message: 'Linked + reconciled',
            data: { bankTransaction: { ...updated } },
        });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('bankTransaction link error:', err);
        res.status(500).json({ success: false, message: 'Failed to link' });
    }
}
async function unlink(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const txn = await prisma_1.prisma.bankTransaction.findFirst({
            where: { id, bankAccount: { userId, isDeleted: false }, isDeleted: false },
        });
        if (!txn) {
            res.status(404).json({ success: false, message: 'Bank transaction not found' });
            return;
        }
        if (txn.explainStatus === 'EXPLAINED' || txn.postedSourceType != null) {
            res.status(409).json({
                success: false,
                message: `This transaction is linked to a posted document (${txn.postedSourceType ?? txn.relatedType ?? 'source'}); undo it by voiding/deleting that document instead of unlinking.`,
            });
            return;
        }
        const updated = await prisma_1.prisma.bankTransaction.update({
            where: { id },
            data: {
                relatedType: 'MANUAL',
                relatedId: null,
                isReconciled: false,
                reconciledBy: null,
                reconciliationDate: null,
                reconciliationNote: null,
            },
        });
        res.json({
            success: true,
            message: 'Unlinked',
            data: { bankTransaction: { ...updated } },
        });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('bankTransaction unlink error:', err);
        res.status(500).json({ success: false, message: 'Failed to unlink' });
    }
}
async function analyse(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const txn = await prisma_1.prisma.bankTransaction.findFirst({
            where: { id, bankAccount: { userId, isDeleted: false }, isDeleted: false },
        });
        if (!txn) {
            res.status(404).json({ success: false, message: 'Bank transaction not found' });
            return;
        }
        const { status, candidates, best, autoPostEligible } = await (0, applyProposal_1.applyAutoMatch)(prisma_1.prisma, {
            id: txn.id,
            type: txn.type,
            amount: toNumber(txn.amount),
            transactionDate: txn.transactionDate,
            referenceNo: txn.referenceNo,
            remarks: txn.remarks,
            relatedType: txn.relatedType,
            explainStatus: txn.explainStatus,
        }, userId);
        if (autoPostEligible)
            await runAutoPostPass(userId, [txn.id]);
        res.json({ success: true, data: { status, candidates, best } });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('bankTransaction analyse error:', err);
        res.status(500).json({ success: false, message: 'Failed to analyse bank transaction' });
    }
}
const ANALYSE_ALL_CAP = 500;
async function analyseAll(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const txns = await prisma_1.prisma.bankTransaction.findMany({
            where: {
                bankAccount: { userId, isDeleted: false },
                isDeleted: false,
                relatedType: 'MANUAL',
                explainStatus: 'UNEXPLAINED',
            },
            take: ANALYSE_ALL_CAP,
            orderBy: { transactionDate: 'desc' },
        });
        let analysed = 0;
        let queued = 0;
        const autoPostEligibleIds = [];
        for (const txn of txns) {
            analysed += 1;
            try {
                const { status, autoPostEligible } = await (0, applyProposal_1.applyAutoMatch)(prisma_1.prisma, {
                    id: txn.id,
                    type: txn.type,
                    amount: toNumber(txn.amount),
                    transactionDate: txn.transactionDate,
                    referenceNo: txn.referenceNo,
                    remarks: txn.remarks,
                    relatedType: txn.relatedType,
                    explainStatus: txn.explainStatus,
                }, userId);
                if (status === 'FOR_APPROVAL')
                    queued += 1;
                if (autoPostEligible)
                    autoPostEligibleIds.push(txn.id);
            }
            catch (matchErr) {
                console.error('bankTransaction analyseAll item error:', matchErr);
            }
        }
        const autoPosted = await runAutoPostPass(userId, autoPostEligibleIds);
        res.json({ success: true, data: { analysed, queued, autoPosted } });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('bankTransaction analyseAll error:', err);
        res.status(500).json({ success: false, message: 'Failed to analyse bank transactions' });
    }
}
function proposalLinkFields(relatedType, relatedId) {
    if (!relatedId)
        return {};
    switch (relatedType) {
        case 'INVOICE':
        case 'INVOICE_PAYMENT':
            return { invoiceId: relatedId };
        case 'PURCHASE':
        case 'SUPPLIER_PAYMENT':
        case 'BILL':
            return { billId: relatedId };
        default:
            return {};
    }
}
async function claimForApproval(userId, id, opts) {
    const res = await prisma_1.prisma.bankTransaction.updateMany({
        where: { id, explainStatus: 'FOR_APPROVAL', bankAccount: { userId, isDeleted: false }, isDeleted: false },
        data: { explainStatus: 'EXPLAINED', ...(opts?.markAutoPosted ? { autoPosted: true } : {}) },
    });
    return res.count > 0;
}
async function releaseClaim(userId, id, opts) {
    await prisma_1.prisma.bankTransaction.updateMany({
        where: { id, bankAccount: { userId, isDeleted: false }, isDeleted: false },
        data: { explainStatus: 'FOR_APPROVAL', ...(opts?.markAutoPosted ? { autoPosted: false } : {}) },
    });
}
function assembleProposalExplainInput(txn, userId, body, opts) {
    const proposalLinks = proposalLinkFields(txn.proposedRelatedType, txn.proposedRelatedId);
    const transactionTypeKey = body.transactionTypeKey ??
        txn.proposedTransactionTypeKey ??
        txn.transactionTypeKey ??
        undefined;
    if (!transactionTypeKey)
        return null;
    const categoryId = body.categoryId ?? txn.proposedCategoryId ?? txn.categoryId ?? undefined;
    const payToUserId = body.payToUserId ?? txn.payToUserId ?? undefined;
    const invoiceId = body.invoiceId ?? proposalLinks.invoiceId;
    const billId = body.billId ?? proposalLinks.billId;
    return {
        bankTxnId: txn.id,
        userId,
        transactionTypeKey,
        categoryId,
        payToUserId,
        invoiceId,
        billId,
        taxTreatment: body.taxTreatment,
        manualTaxAmount: body.manualTaxAmount,
        explainedDescription: body.explainedDescription ?? txn.explainedDescription ?? undefined,
        attachment: body.attachment,
        assetType: body.assetType,
        depreciationMethod: body.depreciationMethod,
        assetLifeMonths: body.assetLifeMonths,
        creditNoteId: body.creditNoteId,
        assetId: body.assetId,
        reason: body.reason ?? txn.userPaymentReason ?? undefined,
        onPosted: async (tx) => {
            await (0, explanationHints_1.recordHint)(tx, {
                userId,
                payee: txn.remarks || txn.referenceNo,
                transactionTypeKey,
                categoryId,
                payToUserId,
            });
            await tx.bankTransaction.update({
                where: { id: txn.id },
                data: {
                    proposedTransactionTypeKey: null,
                    proposedCategoryId: null,
                    proposedRelatedType: null,
                    proposedRelatedId: null,
                    matchConfidence: null,
                    matchScore: null,
                    ...(opts?.markAutoPosted ? { autoPosted: true } : {}),
                },
            });
        },
    };
}
async function runAutoPostPass(userId, eligibleIds) {
    if (eligibleIds.length === 0)
        return 0;
    let posted = 0;
    try {
        const settings = await prisma_1.prisma.companySettings.findFirst({
            where: { userId },
            select: { bankAutoPostEnabled: true },
        });
        if (!settings?.bankAutoPostEnabled)
            return 0;
        for (const id of eligibleIds) {
            const claimed = await claimForApproval(userId, id, { markAutoPosted: true });
            if (!claimed)
                continue;
            try {
                const txn = await prisma_1.prisma.bankTransaction.findFirst({
                    where: { id, bankAccount: { userId, isDeleted: false }, isDeleted: false },
                });
                const input = txn
                    ? assembleProposalExplainInput(txn, userId, {}, { markAutoPosted: true })
                    : null;
                if (!input) {
                    await releaseClaim(userId, id, { markAutoPosted: true });
                    continue;
                }
                await (0, explainPosting_1.explainAndPost)(input);
                posted += 1;
            }
            catch (err) {
                await releaseClaim(userId, id, { markAutoPosted: true });
                console.warn(`bank auto-post skipped for ${id}; left in FOR_APPROVAL queue:`, err instanceof Error ? err.message : err);
            }
        }
    }
    catch (passErr) {
        console.warn('bank auto-post pass aborted; eligible rows left in FOR_APPROVAL queue:', passErr instanceof Error ? passErr.message : passErr);
    }
    return posted;
}
async function approveBankTransaction(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const body = (req.body ?? {});
        const txn = await prisma_1.prisma.bankTransaction.findFirst({
            where: { id, bankAccount: { userId, isDeleted: false }, isDeleted: false },
        });
        if (!txn) {
            res.status(404).json({ success: false, message: 'Bank transaction not found' });
            return;
        }
        if (txn.explainStatus !== 'FOR_APPROVAL') {
            res.status(409).json({
                success: false,
                message: 'Bank transaction is not awaiting approval',
            });
            return;
        }
        const input = assembleProposalExplainInput(txn, userId, body);
        if (!input) {
            res.status(400).json({
                success: false,
                message: 'No proposed transaction type to approve',
            });
            return;
        }
        const claimed = await claimForApproval(userId, id);
        if (!claimed) {
            res.status(409).json({
                success: false,
                message: 'Bank transaction is not awaiting approval',
            });
            return;
        }
        let out;
        try {
            out = await (0, explainPosting_1.explainAndPost)(input);
        }
        catch (postErr) {
            await releaseClaim(userId, id);
            throw postErr;
        }
        res.status(200).json({ success: true, message: 'Approved and posted', data: out });
    }
    catch (err) {
        if (err instanceof explainPosting_1.ExplainError) {
            res.status(err.status).json({ success: false, message: err.message });
            return;
        }
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        (0, prismaError_1.sendPrismaError)(res, err);
    }
}
async function rejectBankTransaction(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const txn = await prisma_1.prisma.bankTransaction.findFirst({
            where: { id, bankAccount: { userId, isDeleted: false }, isDeleted: false },
        });
        if (!txn) {
            res.status(404).json({ success: false, message: 'Bank transaction not found' });
            return;
        }
        if (txn.explainStatus !== 'FOR_APPROVAL') {
            res.status(409).json({
                success: false,
                message: 'Bank transaction is not awaiting approval',
            });
            return;
        }
        const updated = await prisma_1.prisma.bankTransaction.update({
            where: { id },
            data: {
                explainStatus: 'UNEXPLAINED',
                proposedTransactionTypeKey: null,
                proposedCategoryId: null,
                proposedRelatedType: null,
                proposedRelatedId: null,
                matchConfidence: null,
                matchScore: null,
                transactionTypeKey: null,
                categoryId: null,
                payToUserId: null,
            },
        });
        res.status(200).json({
            success: true,
            message: 'Rejected; returned to unexplained',
            data: { bankTransaction: { id: updated.id, explainStatus: updated.explainStatus } },
        });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('bankTransaction reject error:', err);
        res.status(500).json({ success: false, message: 'Failed to reject bank transaction' });
    }
}
const handlers = {
    list,
    getById,
    create,
    remove,
    importPreview,
    importConfirm,
    suggestMatches,
    link,
    unlink,
    analyse,
    analyseAll,
    approveBankTransaction,
    rejectBankTransaction,
};
module.exports = handlers;
module.exports.default = handlers;
//# sourceMappingURL=bankTransactionController.js.map