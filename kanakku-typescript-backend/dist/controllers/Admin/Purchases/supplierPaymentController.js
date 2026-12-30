"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createSupplierPayment = createSupplierPayment;
exports.listSupplierPayments = listSupplierPayments;
exports.updateSupplierPayment = updateSupplierPayment;
exports.deleteSupplierPayment = deleteSupplierPayment;
const client_1 = require("@prisma/client");
const express_validator_1 = require("express-validator");
const prisma_1 = require("../../../lib/prisma");
const tenantScope_1 = require("../../../lib/tenantScope");
const contactIdentity_1 = require("../../../lib/contacts/contactIdentity");
const httpErrors_1 = require("../../../lib/httpErrors");
const documentNumbering_1 = require("../../../lib/documentNumbering");
const ledgerPosting_1 = require("../../../lib/ledger/ledgerPosting");
const bankAccount_1 = require("../../../lib/ledger/bankAccount");
const money_1 = require("../../../lib/ledger/money");
const voidPaymentEffects_1 = require("../../../lib/ledger/voidPaymentEffects");
const explainedBankFields_1 = require("../../../lib/moneyFlow/explainedBankFields");
const postingGate_1 = require("../../../lib/ledger/postingGate");
function handleUnauthorized(res, err) {
    if (err instanceof tenantScope_1.UnauthorizedError) {
        res.status(err.status).json({ success: false, message: err.message });
        return true;
    }
    return false;
}
class OverpaymentError extends Error {
    status = 400;
    constructor(message) {
        super(message);
        this.name = 'OverpaymentError';
    }
}
function handleOverpayment(res, err) {
    if (err instanceof OverpaymentError) {
        res.status(err.status).json({ success: false, message: err.message });
        return true;
    }
    return false;
}
function safeDate(value) {
    if (!value)
        return null;
    const d = new Date(String(value));
    return Number.isNaN(d.getTime()) ? null : d;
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
function formatDateShort(d) {
    if (!d)
        return null;
    const day = d.getDate().toString().padStart(2, '0');
    const month = d.toLocaleString('default', { month: 'short' });
    return `${day}, ${month} ${d.getFullYear()}`;
}
function generateNextPaymentNumber(tx, userId, prefix = 'PAY-') {
    return (0, documentNumbering_1.nextDocumentNumber)({
        model: tx.supplierPayment,
        field: 'paymentId',
        prefix,
        tenantWhere: { purchase: { userId } },
    });
}
async function createSupplierPayment(req, res) {
    const errors = (0, express_validator_1.validationResult)(req);
    if (!errors.isEmpty()) {
        res.status(422).json({
            success: false,
            message: 'Validation failed.',
            errors: errors.array(),
        });
        return;
    }
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { purchaseId, contactId, referenceNumber, paymentDate, paymentMode, amount, paidAmount, dueAmount, notes, sourceType, bankId, } = req.body;
        const purchase = await prisma_1.prisma.purchase.findFirst({
            where: { id: purchaseId, userId, isDeleted: false },
        });
        if (!purchase) {
            res.status(404).json({ success: false, message: 'Purchase not found' });
            return;
        }
        if (purchase.approvalStatus === 'PENDING') {
            res.status(400).json({
                success: false,
                message: 'This purchase is awaiting approval. Approve it before recording a payment.',
            });
            return;
        }
        if (purchase.approvalStatus === 'REJECTED') {
            res.status(400).json({
                success: false,
                message: 'This purchase was rejected and cannot be paid.',
            });
            return;
        }
        let resolvedContactName = null;
        if (contactId) {
            const contact = await prisma_1.prisma.contact.findFirst({
                where: { id: contactId, userId, isDeleted: false },
                select: { id: true, firstName: true, lastName: true, organisation: true },
            });
            if (!contact) {
                res.status(404).json({ success: false, message: 'Contact not found' });
                return;
            }
            resolvedContactName = (0, contactIdentity_1.resolveDisplayName)(contact) || null;
        }
        const resolvedContactId = contactId ?? purchase.contactId ?? null;
        const resolvedSupplierId = resolvedContactId ? null : purchase.supplierId ?? null;
        const bodyRaw = req.body;
        const pmtCurrencyCode = typeof bodyRaw.currencyCode === 'string' && bodyRaw.currencyCode ? bodyRaw.currencyCode : undefined;
        const pmtExchangeRate = bodyRaw.exchangeRate != null ? toDecimal(bodyRaw.exchangeRate) : undefined;
        const attachment = req.file ? `uploads/${req.file.filename}` : null;
        if (!sourceType || !['BANK', 'PETTY_CASH'].includes(sourceType)) {
            res.status(400).json({
                success: false,
                message: 'Validation failed.',
                errors: {
                    sourceType: 'Invalid source type. Must be BANK or PETTY_CASH.',
                },
            });
            return;
        }
        const paidAmountNum = asNumber(paidAmount, 0);
        const isForeignPmt = !!pmtCurrencyCode && pmtCurrencyCode !== 'BASE';
        const registerRate = isForeignPmt
            ? (pmtExchangeRate ?? purchase.exchangeRate ?? new client_1.Prisma.Decimal(1))
            : null;
        const paidBaseAmount = (0, money_1.toBaseAmount)(paidAmountNum, registerRate);
        const purchaseTotalDec = new client_1.Prisma.Decimal(String(purchase.totalAmount ?? 0));
        if (sourceType === 'BANK') {
            if (!bankId) {
                res.status(400).json({
                    success: false,
                    message: 'Validation failed.',
                    errors: { bankId: 'Bank ID is required for BANK payments.' },
                });
                return;
            }
            if (!paymentMode) {
                res.status(400).json({
                    success: false,
                    message: 'Validation failed.',
                    errors: { paymentMode: 'Payment mode is required for BANK payments.' },
                });
                return;
            }
            const bank = await prisma_1.prisma.bankDetail.findFirst({ where: { id: bankId, userId } });
            if (!bank) {
                res.status(400).json({
                    success: false,
                    message: 'Validation failed.',
                    errors: { bankId: 'Bank not found.' },
                });
                return;
            }
            const currentBalance = Number(bank.currentBalance ?? 0);
            if (paidBaseAmount > currentBalance) {
                res.status(400).json({
                    success: false,
                    message: 'Validation failed.',
                    errors: {
                        bankId: `Insufficient balance, current balance is ${currentBalance}`,
                    },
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
                    errors: { sourceType: 'Petty cash not found.' },
                });
                return;
            }
            const currentBalance = Number(pettyCash.currentBalance ?? 0);
            if (paidBaseAmount > currentBalance) {
                res.status(400).json({
                    success: false,
                    message: 'Validation failed.',
                    errors: {
                        sourceType: `Insufficient balance, current balance is ${currentBalance}`,
                    },
                });
                return;
            }
        }
        const result = await (0, documentNumbering_1.withDocumentNumberRetry)('paymentId', () => prisma_1.prisma.$transaction(async (tx) => {
            const priorPaidAgg = await tx.supplierPayment.aggregate({
                where: { purchaseId: purchase.id, isVoided: false, isDeleted: false },
                _sum: { paidAmount: true },
            });
            const priorPaidDec = new client_1.Prisma.Decimal(String(priorPaidAgg._sum.paidAmount ?? 0));
            const remainingDueDec = purchaseTotalDec.minus(priorPaidDec);
            if (new client_1.Prisma.Decimal(paidAmountNum).greaterThan(remainingDueDec.plus(0.005))) {
                throw new OverpaymentError(`Payment amount ${paidAmountNum} exceeds the remaining due of ${remainingDueDec.toFixed(2)}.`);
            }
            const paymentId = await generateNextPaymentNumber(tx, userId);
            const savedPayment = await tx.supplierPayment.create({
                data: {
                    paymentId,
                    purchaseId: purchaseId,
                    contactId: resolvedContactId,
                    supplierId: resolvedSupplierId,
                    referenceNumber: referenceNumber ?? null,
                    paymentDate: safeDate(paymentDate) ?? new Date(),
                    paymentModeId: sourceType === 'BANK' ? paymentMode : null,
                    amount: asNumber(amount, 0),
                    paidAmount: paidAmountNum,
                    dueAmount: asNumber(dueAmount, 0),
                    notes: notes ?? null,
                    attachment,
                    createdBy: userId,
                    sourceType: sourceType,
                    bankId: sourceType === 'BANK' ? bankId : null,
                    movedBankBalance: true,
                    ...(pmtCurrencyCode ? { currencyCode: pmtCurrencyCode } : {}),
                    ...(registerRate != null ? { exchangeRate: registerRate } : {}),
                },
            });
            const ledgerSettings = await tx.companySettings.findFirst({ where: { userId } });
            const didPostPayment = (0, postingGate_1.shouldPost)(ledgerSettings, savedPayment.paymentDate ?? new Date());
            if (sourceType === 'BANK') {
                const bank = await tx.bankDetail.findFirst({
                    where: { id: bankId, userId },
                });
                if (!bank)
                    throw new Error('BANK_NOT_FOUND');
                const balanceBefore = Number(bank.currentBalance ?? 0);
                const balanceAfter = Number((balanceBefore - paidBaseAmount).toFixed(2));
                await tx.bankDetail.update({
                    where: { id: bank.id },
                    data: { currentBalance: toDecimal(balanceAfter) },
                });
                await tx.bankTransaction.create({
                    data: {
                        bankAccountId: bank.id,
                        transactionDate: new Date(),
                        type: 'TRANSFER_OUT',
                        amount: toDecimal(paidBaseAmount),
                        balanceBefore: toDecimal(balanceBefore),
                        balanceAfter: toDecimal(balanceAfter),
                        paymentModeId: paymentMode,
                        referenceNo: referenceNumber || null,
                        remarks: notes || `Supplier payment to ${resolvedContactName ?? contactId}`,
                        relatedType: 'SUPPLIER_PAYMENT',
                        relatedId: savedPayment.id,
                        ...(0, explainedBankFields_1.explainedBankFields)({
                            postedSourceType: 'SupplierPayment',
                            postedSourceId: savedPayment.id,
                            posted: didPostPayment,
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
                    throw new Error('PETTY_CASH_NOT_FOUND');
                const balanceBefore = Number(pettyCash.currentBalance ?? 0);
                const balanceAfter = Number((balanceBefore - paidBaseAmount).toFixed(2));
                await tx.pettyCash.update({
                    where: { id: pettyCash.id },
                    data: { currentBalance: toDecimal(balanceAfter) },
                });
                await tx.pettyCashTransaction.create({
                    data: {
                        pettyCashId: pettyCash.id,
                        transactionDate: new Date(),
                        transactionType: 'SPEND',
                        amount: toDecimal(paidBaseAmount),
                        balanceBefore: toDecimal(balanceBefore),
                        balanceAfter: toDecimal(balanceAfter),
                        remarks: notes || `Supplier payment to ${resolvedContactName ?? contactId}`,
                        relatedType: 'SUPPLIER_PAYMENT',
                        relatedId: savedPayment.id,
                    },
                });
            }
            const newPaidDec = priorPaidDec.plus(paidAmountNum);
            const newBalanceDec = purchaseTotalDec.minus(newPaidDec);
            const purchaseStatus = newBalanceDec.lessThanOrEqualTo(0.005)
                ? 'paid'
                : newPaidDec.greaterThan(0.005)
                    ? 'partially_paid'
                    : 'pending';
            await tx.purchase.update({
                where: { id: purchaseId },
                data: {
                    status: purchaseStatus,
                    paidAmount: newPaidDec,
                    balanceAmount: newBalanceDec.lessThan(0) ? new client_1.Prisma.Decimal(0) : newBalanceDec,
                },
            });
            {
                let paymentModeSlug = null;
                if (sourceType === 'BANK' && paymentMode) {
                    const pmDoc = await tx.paymentMode.findUnique({
                        where: { id: paymentMode },
                        select: { slug: true },
                    });
                    paymentModeSlug = pmDoc?.slug ?? null;
                }
                let documentRate;
                let paymentRate;
                if (pmtCurrencyCode) {
                    documentRate = purchase.exchangeRate ?? new client_1.Prisma.Decimal(1);
                    paymentRate = pmtExchangeRate ?? documentRate;
                }
                const bankGlAccountId = sourceType === 'BANK'
                    ? await (0, bankAccount_1.resolveBankGlAccountId)(tx, bankId)
                    : null;
                await (0, ledgerPosting_1.postSupplierPayment)(tx, {
                    userId,
                    purchaseId: purchaseId,
                    paymentId: savedPayment.id,
                    date: savedPayment.paymentDate ?? new Date(),
                    amount: String(paidAmountNum),
                    sourceType: sourceType ?? null,
                    paymentModeSlug,
                    bankGlAccountId,
                    ...(pmtCurrencyCode ? { currencyCode: pmtCurrencyCode, paymentRate, documentRate } : {}),
                });
            }
            return { savedPayment, purchaseStatus };
        }));
        const sp = result.savedPayment;
        res.status(201).json({
            success: true,
            message: 'Supplier payment created successfully',
            data: {
                payment: {
                    ...sp,
                    amount: Number(sp.amount),
                    paidAmount: Number(sp.paidAmount),
                    dueAmount: Number(sp.dueAmount),
                },
                updatedPurchaseStatus: result.purchaseStatus,
            },
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        if (handleOverpayment(res, err))
            return;
        if ((0, httpErrors_1.handleLedgerError)(res, err))
            return;
        if ((0, documentNumbering_1.handleNumberConflict)(res, err, 'paymentId'))
            return;
        console.error('Error creating supplier payment:', err);
        res.status(500).json({
            success: false,
            message: 'Error creating supplier payment',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function listSupplierPayments(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { page = '1', limit = '10', supplierId, contactId: contactIdFilter, sourceType, startDate, endDate, search = '', } = req.query;
        const pageN = Number(page);
        const limitN = Number(limit);
        const skip = (pageN - 1) * limitN;
        const where = {
            isDeleted: false,
            purchase: { userId },
        };
        if (contactIdFilter) {
            where.contactId = contactIdFilter;
        }
        else if (supplierId) {
            where.supplierId = supplierId;
        }
        if (sourceType && ['BANK', 'PETTY_CASH'].includes(sourceType)) {
            where.sourceType = sourceType;
        }
        if (startDate || endDate) {
            where.paymentDate = {};
            if (startDate)
                where.paymentDate.gte = new Date(startDate);
            if (endDate)
                where.paymentDate.lte = new Date(endDate);
        }
        if (search) {
            where.OR = [
                { referenceNumber: { contains: search } },
                { notes: { contains: search } },
                { paymentId: { contains: search } },
            ];
        }
        const [total, payments] = await Promise.all([
            prisma_1.prisma.supplierPayment.count({ where }),
            prisma_1.prisma.supplierPayment.findMany({
                where,
                include: {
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
                    supplier: {
                        select: {
                            id: true,
                            supplier_name: true,
                            supplier_email: true,
                            supplier_phone: true,
                            profileImage: true,
                        },
                    },
                    purchase: {
                        select: {
                            id: true,
                            purchaseId: true,
                            totalAmount: true,
                            purchaseDate: true,
                            currencyCode: true,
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
                            supplier: {
                                select: {
                                    id: true,
                                    supplier_name: true,
                                    supplier_email: true,
                                    supplier_phone: true,
                                    profileImage: true,
                                },
                            },
                        },
                    },
                    paymentMode: { select: { id: true, name: true } },
                    bank: {
                        select: {
                            id: true,
                            bankName: true,
                            accountNumber: true,
                            accountHoldername: true,
                        },
                    },
                },
                orderBy: { createdAt: 'desc' },
                skip,
                take: limitN,
            }),
        ]);
        const baseUrl = buildBaseUrl(req);
        const formattedPayments = payments.map((p) => {
            const directContact = p.contact ?? p.purchase?.contact ?? null;
            const directSupplier = p.supplier ?? p.purchase?.supplier ?? null;
            const supplier = directContact
                ? {
                    id: directContact.id,
                    name: (0, contactIdentity_1.resolveDisplayName)(directContact),
                    email: directContact.email || null,
                    phone: directContact.mobile || directContact.telephone || null,
                    profileImage: directContact.image
                        ? `${baseUrl}${directContact.image.replace(/\\/g, '/')}`
                        : '',
                }
                : directSupplier
                    ? {
                        id: directSupplier.id,
                        name: directSupplier.supplier_name || '',
                        email: directSupplier.supplier_email || null,
                        phone: directSupplier.supplier_phone || null,
                        profileImage: directSupplier.profileImage
                            ? `${baseUrl}${directSupplier.profileImage.replace(/\\/g, '/')}`
                            : '',
                    }
                    : null;
            const purchase = p.purchase
                ? {
                    id: p.purchase.id,
                    purchaseId: p.purchase.purchaseId,
                    totalAmount: p.purchase.totalAmount,
                    purchaseDate: formatDateShort(p.purchase.purchaseDate),
                    currencyCode: p.purchase.currencyCode ?? null,
                }
                : null;
            let attachmentUrl = null;
            if (p.attachment) {
                const cleanPath = p.attachment.replace(/\\/g, '/');
                attachmentUrl = cleanPath.startsWith('http')
                    ? cleanPath
                    : `${baseUrl}${cleanPath}`;
            }
            const bank = p.sourceType === 'BANK' && p.bank
                ? {
                    id: p.bank.id,
                    bankName: p.bank.bankName,
                    accountNumber: p.bank.accountNumber,
                    accountHolder: p.bank.accountHoldername,
                }
                : null;
            return {
                id: p.id,
                paymentId: p.paymentId,
                referenceNumber: p.referenceNumber,
                paymentDate: formatDateShort(p.paymentDate),
                sourceType: p.sourceType,
                amount: Number(p.amount),
                paidAmount: Number(p.paidAmount),
                dueAmount: Number(p.dueAmount),
                currencyCode: p.currencyCode ?? p.purchase?.currencyCode ?? null,
                notes: p.notes,
                attachment: attachmentUrl,
                supplier,
                purchase,
                bank,
                paymentMode: p.paymentMode ? p.paymentMode.name : null,
                createdAt: formatDateShort(p.createdAt),
                updatedAt: formatDateShort(p.updatedAt),
            };
        });
        res.status(200).json({
            success: true,
            message: 'Supplier payments retrieved successfully',
            data: {
                payments: formattedPayments,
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
        console.error('Error fetching supplier payments:', err);
        res.status(500).json({
            success: false,
            message: 'Error fetching supplier payments',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function updateSupplierPayment(req, res) {
    const errors = (0, express_validator_1.validationResult)(req);
    if (!errors.isEmpty()) {
        res.status(422).json({
            message: 'Validation failed',
            errors: errors.array(),
        });
        return;
    }
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const { purchaseId, contactId, referenceNumber, paymentDate, paymentMode, amount, paidAmount, dueAmount, notes, } = req.body;
        const existingPayment = await prisma_1.prisma.supplierPayment.findFirst({
            where: { id, isDeleted: false, purchase: { userId } },
        });
        if (!existingPayment) {
            res.status(404).json({
                success: false,
                message: 'Supplier payment not found',
            });
            return;
        }
        if (purchaseId && purchaseId !== existingPayment.purchaseId) {
            const targetPurchase = await prisma_1.prisma.purchase.findFirst({
                where: { id: purchaseId, userId, isDeleted: false },
            });
            if (!targetPurchase) {
                res.status(404).json({ success: false, message: 'Purchase not found' });
                return;
            }
        }
        if (contactId) {
            const contact = await prisma_1.prisma.contact.findFirst({
                where: { id: contactId, userId, isDeleted: false },
                select: { id: true },
            });
            if (!contact) {
                res.status(404).json({ success: false, message: 'Contact not found' });
                return;
            }
        }
        let attachment = existingPayment.attachment;
        if (req.file) {
            attachment = `uploads/${req.file.filename}`;
        }
        const newPaidAmount = asNumber(paidAmount, Number(existingPayment.paidAmount));
        const newDueAmount = asNumber(dueAmount, Number(existingPayment.dueAmount));
        const effectivePurchaseId = purchaseId ?? existingPayment.purchaseId;
        const txResult = await prisma_1.prisma.$transaction(async (tx) => {
            const effPurchase = await tx.purchase.findFirst({
                where: { id: effectivePurchaseId, userId, isDeleted: false },
                select: { totalAmount: true, contactId: true, supplierId: true },
            });
            const effTotalDec = new client_1.Prisma.Decimal(String(effPurchase?.totalAmount ?? 0));
            const resolvedContactId = contactId ?? existingPayment.contactId ?? effPurchase?.contactId ?? null;
            const resolvedSupplierId = resolvedContactId
                ? null
                : existingPayment.supplierId ?? effPurchase?.supplierId ?? null;
            const otherPaidAgg = await tx.supplierPayment.aggregate({
                where: { purchaseId: effectivePurchaseId, isVoided: false, isDeleted: false, id: { not: id } },
                _sum: { paidAmount: true },
            });
            const otherPaidDec = new client_1.Prisma.Decimal(String(otherPaidAgg._sum.paidAmount ?? 0));
            const remainingForThisDec = effTotalDec.minus(otherPaidDec);
            if (new client_1.Prisma.Decimal(newPaidAmount).greaterThan(remainingForThisDec.plus(0.005))) {
                throw new OverpaymentError(`Payment amount ${newPaidAmount} exceeds the remaining due of ${remainingForThisDec.toFixed(2)}.`);
            }
            const derivedPaidDec = otherPaidDec.plus(newPaidAmount);
            const derivedBalanceDec = effTotalDec.minus(derivedPaidDec);
            const derivedStatus = derivedBalanceDec.lessThanOrEqualTo(0.005)
                ? 'paid'
                : derivedPaidDec.greaterThan(0.005)
                    ? 'partially_paid'
                    : 'pending';
            const upd = await tx.supplierPayment.update({
                where: { id },
                data: {
                    purchaseId: purchaseId ?? existingPayment.purchaseId,
                    contactId: resolvedContactId,
                    supplierId: resolvedSupplierId,
                    referenceNumber: referenceNumber ?? existingPayment.referenceNumber,
                    paymentDate: safeDate(paymentDate) ?? existingPayment.paymentDate,
                    paymentModeId: paymentMode ?? existingPayment.paymentModeId,
                    amount: asNumber(amount, Number(existingPayment.amount)),
                    paidAmount: newPaidAmount,
                    dueAmount: newDueAmount,
                    notes: notes ?? existingPayment.notes,
                    attachment,
                },
            });
            await tx.purchase.update({
                where: { id: effectivePurchaseId },
                data: {
                    status: derivedStatus,
                    paidAmount: derivedPaidDec,
                    balanceAmount: derivedBalanceDec.lessThan(0) ? new client_1.Prisma.Decimal(0) : derivedBalanceDec,
                },
            });
            await (0, ledgerPosting_1.voidDocument)(tx, {
                userId,
                sourceType: 'SupplierPayment',
                sourceId: id,
                event: 'payment',
            });
            {
                let paymentModeSlug = null;
                const effectivePaymentModeId = paymentMode ?? existingPayment.paymentModeId;
                if (upd.sourceType === 'BANK' && effectivePaymentModeId) {
                    const pmDoc = await tx.paymentMode.findUnique({
                        where: { id: effectivePaymentModeId },
                        select: { slug: true },
                    });
                    paymentModeSlug = pmDoc?.slug ?? null;
                }
                const bankGlAccountId = upd.sourceType === 'BANK'
                    ? await (0, bankAccount_1.resolveBankGlAccountId)(tx, upd.bankId ?? null)
                    : null;
                await (0, ledgerPosting_1.postSupplierPayment)(tx, {
                    userId,
                    purchaseId: upd.purchaseId ?? existingPayment.purchaseId,
                    paymentId: upd.id,
                    date: upd.paymentDate ?? new Date(),
                    amount: String(newPaidAmount),
                    sourceType: upd.sourceType ?? null,
                    paymentModeSlug,
                    bankGlAccountId,
                });
            }
            return { payment: upd, derivedStatus };
        });
        const updatedPayment = txResult.payment;
        const derivedStatus = txResult.derivedStatus;
        const samePurchase = (purchaseId ?? existingPayment.purchaseId) === existingPayment.purchaseId;
        res.status(200).json({
            success: true,
            message: 'Supplier payment updated successfully',
            data: {
                payment: {
                    ...updatedPayment,
                    amount: Number(updatedPayment.amount),
                    paidAmount: Number(updatedPayment.paidAmount),
                    dueAmount: Number(updatedPayment.dueAmount),
                },
                ...(samePurchase && {
                    updatedPurchaseStatus: derivedStatus,
                }),
            },
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        if (handleOverpayment(res, err))
            return;
        if ((0, httpErrors_1.handleLedgerError)(res, err))
            return;
        console.error('Error updating supplier payment:', err);
        res.status(500).json({
            success: false,
            message: 'Error updating supplier payment',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function deleteSupplierPayment(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const existing = await prisma_1.prisma.supplierPayment.findFirst({
            where: { id, isDeleted: false, purchase: { userId } },
            select: { id: true, purchaseId: true },
        });
        if (!existing) {
            res.status(404).json({ message: 'Supplier payment not found' });
            return;
        }
        await prisma_1.prisma.$transaction(async (tx) => {
            const payment = await tx.supplierPayment.findFirst({
                where: { id, isDeleted: false, purchase: { userId } },
                include: { bank: true, purchase: true },
            });
            if (!payment)
                return;
            await (0, voidPaymentEffects_1.reverseSupplierPaymentEffects)(tx, {
                userId,
                payment,
                remarks: `Reversal of deleted supplier payment ${payment.id}`,
            });
            await tx.supplierPayment.delete({ where: { id } });
            try {
                const purchase = payment.purchase;
                const totalDec = new client_1.Prisma.Decimal(String(purchase?.totalAmount ?? 0));
                const paidAgg = await tx.supplierPayment.aggregate({
                    where: { purchaseId: payment.purchaseId, isVoided: false, isDeleted: false },
                    _sum: { paidAmount: true },
                });
                const paidDec = new client_1.Prisma.Decimal(String(paidAgg._sum.paidAmount ?? 0));
                const balanceDec = totalDec.minus(paidDec);
                const status = balanceDec.lessThanOrEqualTo(0.005)
                    ? 'paid'
                    : paidDec.greaterThan(0.005)
                        ? 'partially_paid'
                        : 'pending';
                await tx.purchase.update({
                    where: { id: payment.purchaseId },
                    data: {
                        status,
                        paidAmount: paidDec,
                        balanceAmount: balanceDec.lessThan(0) ? new client_1.Prisma.Decimal(0) : balanceDec,
                    },
                });
            }
            catch (e) {
                console.warn(`Purchase ${payment.purchaseId} not found, but payment was deleted`, e);
            }
        });
        res.status(200).json({
            success: true,
            message: 'Supplier payment deleted successfully and purchase status updated',
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        if ((0, httpErrors_1.handleLedgerError)(res, err))
            return;
        res.status(500).json({
            message: 'Error deleting supplier payment',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
const _scopeRef = tenantScope_1.tenantScope;
module.exports = {
    createSupplierPayment,
    listSupplierPayments,
    updateSupplierPayment,
    deleteSupplierPayment,
};
module.exports.createSupplierPayment = createSupplierPayment;
module.exports.listSupplierPayments = listSupplierPayments;
module.exports.updateSupplierPayment = updateSupplierPayment;
module.exports.deleteSupplierPayment = deleteSupplierPayment;
//# sourceMappingURL=supplierPaymentController.js.map