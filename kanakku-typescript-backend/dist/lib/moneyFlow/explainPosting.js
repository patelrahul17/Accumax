"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ExplainError = void 0;
exports.explainAndPost = explainAndPost;
exports.unexplain = unexplain;
const prisma_1 = require("../prisma");
const types_1 = require("./types");
const postingEngine_1 = require("../ledger/postingEngine");
const ledgerPosting_1 = require("../ledger/ledgerPosting");
const applyInvoiceReceipt_1 = require("../ledger/applyInvoiceReceipt");
const applyBillPayment_1 = require("../ledger/applyBillPayment");
const postMoneyIn_1 = require("../ledger/postMoneyIn");
const postingGate_1 = require("../ledger/postingGate");
const taxEngine_1 = require("../taxEngine");
const money_1 = require("../ledger/money");
class ExplainError extends Error {
    status;
    constructor(status, message) {
        super(message);
        this.name = 'ExplainError';
        this.status = status;
    }
}
exports.ExplainError = ExplainError;
const MONEY_IN_TYPES = new Set(['DEPOSIT', 'RECEIPT', 'TRANSFER_IN']);
function isMoneyIn(bankTxnType) {
    return MONEY_IN_TYPES.has(bankTxnType);
}
function requireField(fields, field, value, label) {
    if (fields.includes(field) && (value === undefined || value === null || value === '')) {
        throw new ExplainError(400, `${label} is required for this transaction type`);
    }
}
function computeInclusiveTax(total, rate) {
    const percent = Number(rate.rate);
    if (!Number.isFinite(percent) || percent <= 0)
        return '0';
    const totalDec = (0, money_1.toDecimal)(total);
    const net = totalDec.dividedBy((0, money_1.toDecimal)(1).plus((0, money_1.toDecimal)(percent).dividedBy(100)));
    const out = (0, taxEngine_1.computeLineTaxes)({
        qty: 1,
        rate: net.toNumber(),
        appliedTaxes: [{ id: rate.id, name: rate.name, taxKind: rate.taxKind, rate: percent }],
    });
    return String(out.totalTax);
}
async function resolveTax(db, def, category, total, treatment, manualTaxAmount) {
    if (!def.taxApplicable || !category || category.taxApplicable === false) {
        return { amount: '0', taxRateId: null };
    }
    const t = (treatment ?? 'AUTO').toUpperCase();
    if (t === 'ZERO' || t === 'EXEMPT' || t === 'OUT_OF_SCOPE') {
        return { amount: '0', taxRateId: null };
    }
    if (t === 'MANUAL') {
        const amt = manualTaxAmount != null ? String(manualTaxAmount) : '0';
        return { amount: amt, taxRateId: null };
    }
    const rateId = t === 'AUTO' ? category.defaultTaxRateId ?? null : treatment ?? null;
    if (!rateId)
        return { amount: '0', taxRateId: null };
    const rate = await db.taxRate.findUnique({ where: { id: rateId } });
    if (!rate) {
        if (t === 'AUTO')
            return { amount: '0', taxRateId: null };
        throw new ExplainError(400, `Tax rate not found: ${rateId}`);
    }
    return { amount: computeInclusiveTax(total, rate), taxRateId: rate.id };
}
async function loadCategory(db, fields, categoryId) {
    requireField(fields, 'category', categoryId, 'Category');
    if (!categoryId)
        return null;
    const cat = await db.transactionCategory.findUnique({ where: { id: categoryId } });
    if (!cat)
        throw new ExplainError(400, 'Category not found');
    return cat;
}
function categoryAccountId(category) {
    const id = category?.accountId;
    if (!id)
        throw new ExplainError(400, 'Selected category has no ledger account mapping');
    return id;
}
async function paymentModeSlugFor(db, paymentModeId) {
    if (typeof paymentModeId !== 'string' || !paymentModeId)
        return null;
    const pm = await db.paymentMode.findUnique({ where: { id: paymentModeId } });
    return pm?.slug ?? null;
}
const ACCOUNT_TYPE_BY_CODE = {
    '9200': 'LIABILITY',
    '9210': 'EQUITY',
    '9220': 'EQUITY',
    '9230': 'EXPENSE',
    '9250': 'LIABILITY',
    '9260': 'LIABILITY',
    '9270': 'LIABILITY',
};
async function resolveAccountByCode(db, userId, code) {
    const acct = await db.account.findFirst({ where: { userId, code, isDeleted: false } });
    if (!acct)
        throw new ExplainError(400, `Required account code ${code} not found. Please ensure the ledger is initialized.`);
    const expectedType = ACCOUNT_TYPE_BY_CODE[code];
    if (expectedType && acct.accountType !== expectedType) {
        throw new ExplainError(500, `Account ${code} has unexpected type ${acct.accountType} (expected ${expectedType})`);
    }
    return acct.id;
}
async function explainAndPost(input) {
    return prisma_1.prisma.$transaction(async (txClient) => {
        const db = txClient;
        const bankTxn = await db.bankTransaction.findUnique({ where: { id: input.bankTxnId } });
        if (!bankTxn)
            throw new ExplainError(404, 'Bank transaction not found');
        const bank = await db.bankDetail.findUnique({ where: { id: bankTxn.bankAccountId } });
        if (!bank || bank.userId !== input.userId) {
            throw new ExplainError(404, 'Bank transaction not found');
        }
        const relatedTypeRaw = bankTxn.relatedType;
        if (relatedTypeRaw != null && relatedTypeRaw !== 'MANUAL') {
            if (bankTxn.explainStatus !== 'EXPLAINED') {
                await prisma_1.prisma.bankTransaction.update({
                    where: { id: bankTxn.id },
                    data: { explainStatus: 'EXPLAINED' },
                });
            }
            throw new ExplainError(409, `Bank transaction is already linked to its source (${relatedTypeRaw}${bankTxn.relatedId ? ` ${bankTxn.relatedId}` : ''}) and cannot be explained again.`);
        }
        const def = (0, types_1.getTransactionType)(input.transactionTypeKey);
        if (!def)
            throw new ExplainError(400, `Unknown transaction type: ${input.transactionTypeKey}`);
        requireField(def.fields, 'person', input.payToUserId, 'Payment-to person');
        requireField(def.fields, 'invoiceLink', input.invoiceId, 'Invoice');
        requireField(def.fields, 'billLink', input.billId, 'Bill');
        requireField(def.fields, 'creditNoteLink', input.creditNoteId, 'Credit note');
        const total = String(bankTxn.amount);
        const date = bankTxn.transactionDate ?? new Date();
        const currencyCode = bank.currencyCode ?? 'BASE';
        const bankGlAccountId = bank.accountId ?? null;
        const bankLeg = (side, amount) => bankGlAccountId
            ? { accountId: bankGlAccountId, side, amount }
            : { roleKey: 'BANK', side, amount };
        const moneyIn = isMoneyIn(String(bankTxn.type));
        void moneyIn;
        const userId = input.userId;
        let postedSourceType = null;
        let postedSourceId = null;
        let expenseId;
        let journalEntryId;
        let resolvedTaxAmount = '0';
        let relatedType;
        let relatedId;
        let createdAssetId;
        const ledgerSettings = await db.companySettings.findFirst({ where: { userId } });
        const willPost = (0, postingGate_1.shouldPost)(ledgerSettings, date);
        switch (def.postingBehaviour) {
            case 'generic_category': {
                const category = await loadCategory(db, def.fields, input.categoryId);
                const acctId = categoryAccountId(category);
                const tax = await resolveTax(db, def, category, total, input.taxTreatment, input.manualTaxAmount);
                resolvedTaxAmount = tax.amount;
                const paymentModeSlug = await paymentModeSlugFor(db, bankTxn.paymentModeId);
                const net = (0, money_1.toDecimal)(total).minus((0, money_1.toDecimal)(tax.amount)).toString();
                const expense = await db.expense.create({
                    data: {
                        amount: net,
                        tax: tax.amount,
                        taxRateId: tax.taxRateId,
                        expenseDate: date,
                        description: input.explainedDescription ?? bankTxn.remarks ?? '',
                        attachment: input.attachment ?? null,
                        sourceType: 'BANK',
                        bankId: bankTxn.bankAccountId,
                        userId,
                        expenseCategoryId: null,
                    },
                });
                expenseId = expense.id;
                await (0, ledgerPosting_1.postExpense)(db, {
                    userId,
                    expenseId: expense.id,
                    date,
                    total,
                    tax: tax.amount,
                    expenseAccountId: acctId,
                    sourceType: 'BANK',
                    paymentModeSlug,
                    bankGlAccountId,
                    currencyCode,
                });
                postedSourceType = 'Expense';
                postedSourceId = expense.id;
                break;
            }
            case 'income_generic': {
                const category = await loadCategory(db, def.fields, input.categoryId);
                const acctId = categoryAccountId(category);
                const tax = await resolveTax(db, def, category, total, input.taxTreatment, input.manualTaxAmount);
                resolvedTaxAmount = tax.amount;
                await (0, postMoneyIn_1.postMoneyIn)(db, {
                    userId,
                    sourceType: 'BankTxnExplain',
                    sourceId: bankTxn.id,
                    event: 'explained',
                    date,
                    total,
                    tax: tax.amount,
                    incomeAccountId: acctId,
                    bankGlAccountId,
                    currencyCode,
                });
                postedSourceType = 'BankTxnExplain';
                postedSourceId = bankTxn.id;
                break;
            }
            case 'capital_asset': {
                const category = await loadCategory(db, def.fields, input.categoryId);
                const acctId = categoryAccountId(category);
                const tax = await resolveTax(db, def, category, total, input.taxTreatment, input.manualTaxAmount);
                resolvedTaxAmount = tax.amount;
                const net = (0, money_1.toDecimal)(total).minus((0, money_1.toDecimal)(tax.amount)).toString();
                const instructions = [{ accountId: acctId, side: 'debit', amount: net }];
                if ((0, money_1.toDecimal)(tax.amount).greaterThan(0)) {
                    instructions.push({ roleKey: 'INPUT_TAX', side: 'debit', amount: tax.amount, taxRoleKey: 'INPUT_TAX' });
                }
                instructions.push(bankLeg('credit', total));
                const je = await postGated(db, {
                    userId, sourceType: 'BankTxnExplain', sourceId: bankTxn.id,
                    event: 'explained', date, currencyCode, instructions,
                });
                journalEntryId = je?.id;
                postedSourceType = 'BankTxnExplain';
                postedSourceId = bankTxn.id;
                {
                    const assetName = (input.explainedDescription ?? bankTxn.remarks ?? input.assetType ?? 'Capital Asset').trim() || 'Capital Asset';
                    const rawLife = input.assetLifeMonths;
                    const usefulLifeMonths = typeof rawLife === 'number' && rawLife > 0 ? rawLife : 60;
                    const rawMethod = (input.depreciationMethod ?? 'STRAIGHT_LINE').toUpperCase();
                    const method = rawMethod === 'REDUCING_BALANCE' || rawMethod === 'DECLINING_BALANCE'
                        ? 'REDUCING_BALANCE'
                        : rawMethod === 'NONE' || rawMethod === 'NO_DEPRECIATION'
                            ? 'NONE'
                            : 'STRAIGHT_LINE';
                    const createdAsset = await db.fixedAsset.create({
                        data: {
                            userId,
                            name: assetName,
                            cost: net,
                            salvageValue: '0',
                            usefulLifeMonths,
                            method,
                            acquisitionDate: date,
                            accumulatedDepreciation: '0',
                            status: 'active',
                            isDeleted: false,
                        },
                    });
                    createdAssetId = createdAsset.id;
                }
                break;
            }
            case 'owner_funds': {
                if (def.key === 'money_received_from_user') {
                    if (!input.payToUserId)
                        throw new ExplainError(400, 'Payment-to person is required for this transaction type');
                    if (!input.reason)
                        throw new ExplainError(400, 'Reason is required for Money Received from User');
                    const reasonDef = types_1.USER_PAYMENT_REASONS.money_received_from_user.find((r) => r.key === input.reason);
                    if (!reasonDef)
                        throw new ExplainError(400, `Invalid reason for Money Received from User: ${input.reason}`);
                    const acctId = await resolveAccountByCode(db, userId, reasonDef.accountCode);
                    const je = await postGated(db, {
                        userId, sourceType: 'BankTxnExplain', sourceId: bankTxn.id,
                        event: 'explained', date, currencyCode,
                        instructions: [
                            bankLeg('debit', total),
                            { accountId: acctId, side: 'credit', amount: total },
                        ],
                    });
                    journalEntryId = je?.id;
                    postedSourceType = 'BankTxnExplain';
                    postedSourceId = bankTxn.id;
                    break;
                }
                const category = await loadCategory(db, def.fields, input.categoryId);
                const acctId = categoryAccountId(category);
                const je = await postGated(db, {
                    userId, sourceType: 'BankTxnExplain', sourceId: bankTxn.id,
                    event: 'explained', date, currencyCode,
                    instructions: [
                        { roleKey: 'BANK', side: 'debit', amount: total },
                        { accountId: acctId, side: 'credit', amount: total },
                    ],
                });
                journalEntryId = je?.id;
                postedSourceType = 'BankTxnExplain';
                postedSourceId = bankTxn.id;
                break;
            }
            case 'user_payment': {
                if (def.key === 'money_paid_to_user') {
                    if (!input.payToUserId)
                        throw new ExplainError(400, 'Payment-to person is required for this transaction type');
                    if (!input.reason)
                        throw new ExplainError(400, 'Reason is required for Money Paid to User');
                    const reasonDef = types_1.USER_PAYMENT_REASONS.money_paid_to_user.find((r) => r.key === input.reason);
                    if (!reasonDef)
                        throw new ExplainError(400, `Invalid reason for Money Paid to User: ${input.reason}`);
                    const acctId = await resolveAccountByCode(db, userId, reasonDef.accountCode);
                    const je = await postGated(db, {
                        userId, sourceType: 'BankTxnExplain', sourceId: bankTxn.id,
                        event: 'explained', date, currencyCode,
                        instructions: [
                            { accountId: acctId, side: 'debit', amount: total },
                            bankLeg('credit', total),
                        ],
                    });
                    journalEntryId = je?.id;
                    postedSourceType = 'BankTxnExplain';
                    postedSourceId = bankTxn.id;
                    break;
                }
                requireField(def.fields, 'person', input.payToUserId, 'Payment-to person');
                const category = await loadCategory(db, def.fields, input.categoryId);
                const acctId = categoryAccountId(category);
                const je = await postGated(db, {
                    userId, sourceType: 'BankTxnExplain', sourceId: bankTxn.id,
                    event: 'explained', date, currencyCode,
                    instructions: [
                        { accountId: acctId, side: 'debit', amount: total },
                        { roleKey: 'BANK', side: 'credit', amount: total },
                    ],
                });
                journalEntryId = je?.id;
                postedSourceType = 'BankTxnExplain';
                postedSourceId = bankTxn.id;
                break;
            }
            case 'invoice_link': {
                if (!input.invoiceId)
                    throw new ExplainError(400, 'Invoice is required for this transaction type');
                const paymentModeId = typeof bankTxn.paymentModeId === 'string' && bankTxn.paymentModeId
                    ? bankTxn.paymentModeId
                    : null;
                if (!paymentModeId)
                    throw new ExplainError(400, 'Bank transaction has no payment mode; cannot create invoice receipt');
                const bankAccountId = bankTxn.bankAccountId;
                const paymentModeSlug = await paymentModeSlugFor(db, paymentModeId);
                let receiptResult;
                try {
                    receiptResult = await (0, applyInvoiceReceipt_1.applyInvoiceReceipt)(db, {
                        userId,
                        invoiceId: input.invoiceId,
                        amount: total,
                        date,
                        bankAccountId,
                        bankGlAccountId,
                        paymentModeId,
                        paymentModeSlug,
                        currencyCode,
                    });
                }
                catch (err) {
                    const msg = err instanceof Error ? err.message : String(err);
                    if (msg === 'INVOICE_NOT_FOUND')
                        throw new ExplainError(404, 'Invoice not found');
                    if (msg === 'INVOICE_ALREADY_PAID')
                        throw new ExplainError(400, 'Invoice is already fully paid');
                    if (msg.startsWith('PAYMENT_EXCEEDS:')) {
                        const remaining = msg.split(':')[1];
                        throw new ExplainError(400, `Payment amount exceeds invoice remaining balance of ${remaining}`);
                    }
                    throw err;
                }
                relatedType = 'INVOICE_PAYMENT';
                relatedId = receiptResult.invoicePaymentId;
                postedSourceType = 'InvoicePayment';
                postedSourceId = receiptResult.invoicePaymentId;
                break;
            }
            case 'bill_link': {
                if (!input.billId)
                    throw new ExplainError(400, 'Bill is required for this transaction type');
                const bankAccountId = bankTxn.bankAccountId;
                const paymentModeId = typeof bankTxn.paymentModeId === 'string' && bankTxn.paymentModeId
                    ? bankTxn.paymentModeId : null;
                const paymentModeSlug = await paymentModeSlugFor(db, paymentModeId);
                let billResult;
                try {
                    billResult = await (0, applyBillPayment_1.applyBillPayment)(db, {
                        userId,
                        purchaseId: input.billId,
                        amount: total,
                        date,
                        bankAccountId,
                        bankGlAccountId,
                        paymentModeId,
                        paymentModeSlug,
                        currencyCode,
                    });
                }
                catch (err) {
                    const msg = err instanceof Error ? err.message : String(err);
                    if (msg === 'BILL_NOT_FOUND')
                        throw new ExplainError(404, 'Bill not found');
                    if (msg === 'BILL_ALREADY_PAID')
                        throw new ExplainError(400, 'Bill is already fully paid');
                    if (msg.startsWith('PAYMENT_EXCEEDS:')) {
                        const remaining = msg.split(':')[1];
                        throw new ExplainError(400, `Payment amount exceeds bill remaining balance of ${remaining}`);
                    }
                    throw err;
                }
                relatedType = 'SUPPLIER_PAYMENT';
                relatedId = billResult.supplierPaymentId;
                postedSourceType = 'SupplierPayment';
                postedSourceId = billResult.supplierPaymentId;
                break;
            }
            case 'credit_note_link': {
                if (!input.creditNoteId)
                    throw new ExplainError(400, 'Credit note is required for this transaction type');
                const creditNote = await db.creditNote.findFirst({
                    where: { id: input.creditNoteId, userId, isDeleted: false },
                });
                if (!creditNote)
                    throw new ExplainError(404, 'Credit note not found');
                const je = await postGated(db, {
                    userId,
                    sourceType: 'CreditNote',
                    sourceId: input.creditNoteId,
                    event: 'refund',
                    date,
                    currencyCode,
                    instructions: [
                        { roleKey: 'AR', side: 'debit', amount: total },
                        bankLeg('credit', total),
                    ],
                });
                journalEntryId = je?.id;
                postedSourceType = 'CreditNote';
                postedSourceId = input.creditNoteId;
                break;
            }
            case 'asset_disposal': {
                if (!input.assetId) {
                    throw new ExplainError(400, 'A linked fixed asset is required for disposal');
                }
                const asset = await db.fixedAsset.findFirst({
                    where: { id: input.assetId, userId, isDeleted: false },
                });
                if (!asset)
                    throw new ExplainError(404, 'Fixed asset not found');
                if (asset.status !== 'active' && asset.status !== 'fully_depreciated') {
                    throw new ExplainError(400, `Asset cannot be disposed: status is '${asset.status}'`);
                }
                const tax = await resolveTax(db, def, { taxApplicable: true, defaultTaxRateId: null }, total, input.taxTreatment, input.manualTaxAmount);
                resolvedTaxAmount = tax.amount;
                await (0, ledgerPosting_1.postAssetDisposal)(db, {
                    userId,
                    assetId: input.assetId,
                    date,
                    grossProceeds: total,
                    tax: tax.amount,
                    cost: String(asset.cost),
                    accumulatedDepreciation: String(asset.accumulatedDepreciation),
                    bankGlAccountId,
                    currencyCode,
                });
                const netProceeds = (0, money_1.toDecimal)(total).minus((0, money_1.toDecimal)(tax.amount)).toString();
                await db.fixedAsset.update({
                    where: { id: input.assetId },
                    data: {
                        status: 'disposed',
                        disposalDate: date,
                        disposalProceeds: netProceeds,
                    },
                });
                postedSourceType = 'FixedAssetDisposal';
                postedSourceId = input.assetId;
                break;
            }
            default: {
                throw new ExplainError(400, `Unsupported posting behaviour: ${def.postingBehaviour}`);
            }
        }
        const retainLinkage = willPost || postedSourceType === 'InvoicePayment' || postedSourceType === 'SupplierPayment'
            || (postedSourceType === 'BankTxnExplain' && createdAssetId != null);
        await db.bankTransaction.update({
            where: { id: bankTxn.id },
            data: {
                transactionTypeKey: input.transactionTypeKey,
                categoryId: input.categoryId ?? null,
                payToUserId: input.payToUserId ?? null,
                taxTreatment: input.taxTreatment ?? null,
                taxAmount: resolvedTaxAmount,
                explainedDescription: input.explainedDescription ?? null,
                attachment: input.attachment ?? null,
                assetType: input.assetType ?? null,
                depreciationMethod: input.depreciationMethod ?? null,
                assetLifeMonths: input.assetLifeMonths ?? null,
                userPaymentReason: input.reason ?? null,
                explainStatus: 'EXPLAINED',
                approvedById: userId,
                approvedAt: new Date(),
                isReconciled: willPost,
                postedSourceType: retainLinkage ? postedSourceType : null,
                postedSourceId: retainLinkage ? postedSourceId : null,
                ...(relatedType ? { relatedType, relatedId: relatedId ?? null } : {}),
                ...(createdAssetId != null ? { createdAssetId } : {}),
            },
        });
        const result = { bankTxnId: bankTxn.id, journalEntryId, expenseId };
        if (input.onPosted) {
            await input.onPosted(txClient, result);
        }
        return result;
    });
}
async function postGated(db, p) {
    const settings = await db.companySettings.findFirst({ where: { userId: p.userId } });
    if (!(0, postingGate_1.shouldPost)(settings, p.date))
        return undefined;
    const effectiveCurrency = p.currencyCode && p.currencyCode !== 'BASE' ? p.currencyCode : 'BASE';
    return (0, postingEngine_1.post)(db, {
        userId: p.userId,
        sourceType: p.sourceType,
        sourceId: p.sourceId,
        event: p.event,
        date: p.date,
        currencyCode: effectiveCurrency,
        instructions: p.instructions,
    });
}
async function unexplain(input) {
    await prisma_1.prisma.$transaction(async (txClient) => {
        const db = txClient;
        const bankTxn = await db.bankTransaction.findUnique({ where: { id: input.bankTxnId } });
        if (!bankTxn)
            throw new ExplainError(404, 'Bank transaction not found');
        const bank = await db.bankDetail.findUnique({ where: { id: bankTxn.bankAccountId } });
        if (!bank || bank.userId !== input.userId) {
            throw new ExplainError(404, 'Bank transaction not found');
        }
        const postedSourceType = bankTxn.postedSourceType ?? null;
        const postedSourceId = bankTxn.postedSourceId ?? null;
        if (postedSourceType === 'Expense' && postedSourceId) {
            await (0, ledgerPosting_1.voidDocument)(db, {
                userId: input.userId,
                sourceType: 'Expense',
                sourceId: postedSourceId,
                event: 'recorded',
            });
            await db.expense.update({ where: { id: postedSourceId }, data: { isDeleted: true } });
        }
        else if (postedSourceType === 'InvoicePayment') {
            const invoicePaymentId = postedSourceId;
            if (invoicePaymentId) {
                await (0, ledgerPosting_1.voidDocument)(db, {
                    userId: input.userId,
                    sourceType: 'InvoicePayment',
                    sourceId: invoicePaymentId,
                    event: 'payment',
                });
                await db.invoicePayment.update({
                    where: { id: invoicePaymentId },
                    data: {
                        isVoided: true,
                        voidedById: input.userId,
                        voidedAt: new Date(),
                        voidReason: 'Unexplained from bank transaction',
                    },
                });
                const payment = await db.invoicePayment.findUnique({ where: { id: invoicePaymentId } });
                if (payment) {
                    const invoiceId = payment.invoiceId;
                    const paidAgg = await db.invoicePayment.aggregate({
                        where: { invoiceId, isVoided: false },
                        _sum: { amount: true },
                    });
                    const paid = Number(paidAgg._sum.amount ?? 0);
                    const inv = await db.invoice.findFirst({
                        where: { id: invoiceId, userId: input.userId, isDeleted: false },
                    });
                    if (inv) {
                        const total = Number(inv.TotalAmount);
                        let status = 'UNPAID';
                        if (paid >= total)
                            status = 'PAID';
                        else if (paid > 0)
                            status = 'PARTIALLY_PAID';
                        await db.invoice.update({ where: { id: invoiceId }, data: { status: status } });
                    }
                }
            }
            else {
                await (0, ledgerPosting_1.voidDocument)(db, {
                    userId: input.userId,
                    sourceType: 'InvoicePayment',
                    sourceId: input.bankTxnId,
                    event: 'payment',
                });
            }
        }
        else if (postedSourceType === 'SupplierPayment') {
            const supplierPaymentId = postedSourceId;
            if (supplierPaymentId) {
                await (0, ledgerPosting_1.voidDocument)(db, {
                    userId: input.userId,
                    sourceType: 'SupplierPayment',
                    sourceId: supplierPaymentId,
                    event: 'payment',
                });
                await db.supplierPayment.update({
                    where: { id: supplierPaymentId },
                    data: {
                        isVoided: true,
                        voidedById: input.userId,
                        voidedAt: new Date(),
                        voidReason: 'Unexplained from bank transaction',
                    },
                });
                const sp = await db.supplierPayment.findUnique({ where: { id: supplierPaymentId } });
                if (sp) {
                    const purchaseId = sp.purchaseId;
                    const paidAgg = await db.supplierPayment.aggregate({
                        where: { purchaseId, isVoided: false, isDeleted: false },
                        _sum: { amount: true },
                    });
                    const paid = Number(paidAgg._sum.amount ?? 0);
                    const purchase = await db.purchase.findFirst({
                        where: { id: purchaseId, userId: input.userId, isDeleted: false },
                    });
                    if (purchase) {
                        const purchaseTotal = Number(purchase.totalAmount);
                        const newBalance = purchaseTotal - paid;
                        let newStatus = 'pending';
                        if (newBalance <= 0)
                            newStatus = 'paid';
                        else if (paid > 0)
                            newStatus = 'partially_paid';
                        await db.purchase.update({
                            where: { id: purchaseId },
                            data: {
                                paidAmount: (0, money_1.toDecimal)(paid),
                                balanceAmount: (0, money_1.toDecimal)(newBalance),
                                status: newStatus,
                            },
                        });
                    }
                }
            }
            else {
                await (0, ledgerPosting_1.voidDocument)(db, {
                    userId: input.userId,
                    sourceType: 'SupplierPayment',
                    sourceId: input.bankTxnId,
                    event: 'payment',
                });
            }
        }
        else if (postedSourceType === 'CreditNote') {
            await (0, ledgerPosting_1.voidDocument)(db, {
                userId: input.userId,
                sourceType: 'CreditNote',
                sourceId: postedSourceId ?? input.bankTxnId,
                event: 'refund',
            });
        }
        else if (postedSourceType === 'FixedAssetDisposal' && postedSourceId) {
            await (0, ledgerPosting_1.voidDocument)(db, {
                userId: input.userId,
                sourceType: 'FixedAssetDisposal',
                sourceId: postedSourceId,
                event: 'disposal',
            });
            const disposed = await db.fixedAsset.findFirst({ where: { id: postedSourceId, userId: input.userId } });
            let restoreStatus = 'active';
            if (disposed) {
                const accum = (0, money_1.toDecimal)(String(disposed.accumulatedDepreciation ?? '0'));
                const cost = (0, money_1.toDecimal)(String(disposed.cost ?? '0'));
                const salvage = (0, money_1.toDecimal)(String(disposed.salvageValue ?? '0'));
                if (accum.greaterThanOrEqualTo(cost.minus(salvage)))
                    restoreStatus = 'fully_depreciated';
            }
            await db.fixedAsset.update({
                where: { id: postedSourceId },
                data: {
                    status: restoreStatus,
                    disposalDate: null,
                    disposalProceeds: null,
                },
            });
        }
        else {
            await (0, ledgerPosting_1.voidDocument)(db, {
                userId: input.userId,
                sourceType: postedSourceType ?? 'BankTxnExplain',
                sourceId: postedSourceId ?? input.bankTxnId,
                event: 'explained',
            });
            const linkedAssetId = bankTxn.createdAssetId ?? null;
            if (linkedAssetId) {
                const asset = await db.fixedAsset.findFirst({ where: { id: linkedAssetId, userId: input.userId } });
                if (asset) {
                    const hasDepreciation = (0, money_1.toDecimal)(String(asset.accumulatedDepreciation ?? '0')).greaterThan(0) ||
                        asset.lastDepreciatedOn != null;
                    if (hasDepreciation) {
                        throw new ExplainError(409, 'Cannot unexplain: depreciation has been posted against the linked fixed asset. ' +
                            'Reverse all depreciation entries first.');
                    }
                    await db.fixedAsset.update({
                        where: { id: linkedAssetId },
                        data: { isDeleted: true, status: 'disposed' },
                    });
                }
            }
        }
        await db.bankTransaction.update({
            where: { id: input.bankTxnId },
            data: {
                explainStatus: 'UNEXPLAINED',
                approvedById: null,
                approvedAt: null,
                isReconciled: false,
                postedSourceType: null,
                postedSourceId: null,
                createdAssetId: null,
                autoPosted: false,
            },
        });
    });
}
module.exports = { explainAndPost, unexplain, ExplainError };
module.exports.explainAndPost = explainAndPost;
module.exports.unexplain = unexplain;
module.exports.ExplainError = ExplainError;
//# sourceMappingURL=explainPosting.js.map