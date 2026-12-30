"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.tallyCheck = tallyCheck;
const client_1 = require("@prisma/client");
const prisma_1 = require("../lib/prisma");
const tenantScope_1 = require("../lib/tenantScope");
const statements_1 = require("../lib/ledger/statements");
const asOf_1 = require("../lib/reports/asOf");
async function loadAccountBalances(userId, asOf) {
    const accounts = await prisma_1.prisma.account.findMany({
        where: { userId, isDeleted: false },
        include: {
            journalLines: {
                where: {
                    journalEntry: { userId, isDeleted: false, entryDate: { lte: asOf } },
                },
                select: { baseDebit: true, baseCredit: true },
            },
            roleMappings: { select: { roleKey: true } },
        },
        orderBy: { code: 'asc' },
    });
    return accounts.map((a) => {
        const debit = a.journalLines.reduce((s, l) => s.plus(l.baseDebit), new client_1.Prisma.Decimal(0));
        const credit = a.journalLines.reduce((s, l) => s.plus(l.baseCredit), new client_1.Prisma.Decimal(0));
        return {
            id: a.id,
            code: a.code,
            name: a.name,
            accountType: a.accountType,
            parentId: a.parentId ?? null,
            debit: debit.toString(),
            credit: credit.toString(),
            role: a.roleMappings[0]?.roleKey ?? null,
        };
    });
}
function glNet(a) {
    const d = Number(a.debit);
    const c = Number(a.credit);
    if (a.accountType === 'ASSET' || a.accountType === 'EXPENSE')
        return d - c;
    return c - d;
}
function sumByRole(accounts, role) {
    return accounts
        .filter((a) => a.role === role)
        .reduce((s, a) => s + glNet(a), 0);
}
function sumBankCashWithChildren(accounts) {
    const roots = new Set(accounts.filter((a) => a.role === 'BANK' || a.role === 'CASH').map((a) => a.id));
    if (roots.size === 0)
        return 0;
    const byId = new Map(accounts.map((a) => [a.id, a]));
    const inScope = (a) => {
        let cur = a;
        const seen = new Set();
        while (cur && !seen.has(cur.id)) {
            if (roots.has(cur.id))
                return true;
            seen.add(cur.id);
            cur = cur.parentId ? byId.get(cur.parentId) : undefined;
        }
        return false;
    };
    return accounts.filter(inScope).reduce((s, a) => s + glNet(a), 0);
}
const TALLY_TOLERANCE = 0.01;
function tied(diff) {
    return Math.abs(diff) < TALLY_TOLERANCE;
}
async function openInvoicesTotal(userId, asOf) {
    const invoices = await prisma_1.prisma.invoice.findMany({
        where: {
            userId,
            isDeleted: false,
            invoiceType: 'INVOICE',
            invoiceDate: { lte: asOf },
            status: { notIn: ['DRAFT', 'CANCELLED'] },
        },
        select: {
            TotalAmount: true,
            payments: {
                where: { isVoided: false, received_on: { lte: asOf } },
                select: { amount: true },
            },
        },
    });
    let total = new client_1.Prisma.Decimal(0);
    for (const inv of invoices) {
        const gross = new client_1.Prisma.Decimal(inv.TotalAmount?.toString() ?? '0');
        const paid = inv.payments.reduce((s, p) => s.plus(new client_1.Prisma.Decimal(p.amount?.toString() ?? '0')), new client_1.Prisma.Decimal(0));
        const outstanding = gross.minus(paid);
        if (outstanding.greaterThan(0))
            total = total.plus(outstanding);
    }
    return Number(total.toFixed(4));
}
async function openCreditNotesAr(userId, asOf) {
    const creditNotes = await prisma_1.prisma.creditNote.findMany({
        where: {
            userId,
            isDeleted: false,
            status: { not: 'CANCELLED' },
            creditNoteDate: { lte: asOf },
        },
        select: {
            id: true,
            totalAmount: true,
        },
    });
    if (creditNotes.length === 0)
        return 0;
    const refundedIds = new Set();
    const refundJEs = await prisma_1.prisma.journalEntry.findMany({
        where: {
            userId,
            isDeleted: false,
            sourceType: 'CreditNote',
            sourceId: { in: creditNotes.map((cn) => cn.id) },
            event: 'refund',
            entryDate: { lte: asOf },
        },
        select: { sourceId: true },
    });
    for (const je of refundJEs) {
        if (je.sourceId)
            refundedIds.add(je.sourceId);
    }
    let total = new client_1.Prisma.Decimal(0);
    for (const cn of creditNotes) {
        if (!refundedIds.has(cn.id)) {
            total = total.plus(new client_1.Prisma.Decimal(cn.totalAmount?.toString() ?? '0'));
        }
    }
    return Number(total.toFixed(4));
}
async function openBillsTotal(userId, asOf) {
    const purchases = await prisma_1.prisma.purchase.findMany({
        where: {
            userId,
            isDeleted: false,
            status: { not: 'cancelled' },
            purchaseDate: { lte: asOf },
        },
        select: {
            balanceAmount: true,
            supplierPayments: {
                where: { isVoided: false, paymentDate: { gt: asOf } },
                select: { amount: true },
            },
        },
    });
    let total = new client_1.Prisma.Decimal(0);
    for (const p of purchases) {
        const laterPaid = p.supplierPayments.reduce((s, sp) => s.plus(new client_1.Prisma.Decimal(sp.amount?.toString() ?? '0')), new client_1.Prisma.Decimal(0));
        const outstanding = new client_1.Prisma.Decimal(p.balanceAmount?.toString() ?? '0').plus(laterPaid);
        if (outstanding.greaterThan(0))
            total = total.plus(outstanding);
    }
    return Number(total.toFixed(4));
}
const MONEY_OUT_TYPES = new Set(['WITHDRAWAL', 'PAYMENT', 'TRANSFER_OUT']);
async function bankRows(userId, accounts, asOf) {
    const banks = await prisma_1.prisma.bankDetail.findMany({
        where: { userId, isDeleted: false },
        select: {
            id: true,
            bankName: true,
            accountId: true,
            currentBalance: true,
            openingBalance: true,
            bankTransactions: {
                where: {
                    isDeleted: false,
                    explainStatus: 'EXPLAINED',
                    transactionDate: { lte: asOf },
                },
                select: { type: true, amount: true },
            },
        },
    });
    const totalGlBank = sumBankCashWithChildren(accounts);
    const accountById = new Map(accounts.map((a) => [a.id, a]));
    const unlinkedBanks = banks.filter((b) => !b.accountId);
    const singleUnlinkedBank = unlinkedBanks.length === 1;
    const rows = banks.map((b) => {
        const currentBal = Number(new client_1.Prisma.Decimal(b.currentBalance?.toString() ?? '0').toFixed(4));
        let explainedDec = new client_1.Prisma.Decimal(b.openingBalance?.toString() ?? '0');
        for (const tx of b.bankTransactions) {
            const amt = new client_1.Prisma.Decimal(tx.amount?.toString() ?? '0');
            explainedDec = MONEY_OUT_TYPES.has(tx.type)
                ? explainedDec.minus(amt)
                : explainedDec.plus(amt);
        }
        const explainedNet = Number(explainedDec.toFixed(4));
        const currentVsExplained = currentBal - explainedNet;
        const cveTied = tied(currentVsExplained);
        const ownAccount = b.accountId ? accountById.get(b.accountId) ?? null : null;
        const ledgerBalance = ownAccount ? glNet(ownAccount) : null;
        let glMatchAvailable;
        let glBal;
        if (ledgerBalance !== null) {
            glMatchAvailable = true;
            glBal = ledgerBalance;
        }
        else if (singleUnlinkedBank && unlinkedBanks[0]?.id === b.id) {
            glMatchAvailable = true;
            glBal = totalGlBank;
        }
        else {
            glMatchAvailable = false;
            glBal = 0;
        }
        const glVsCurrent = glMatchAvailable ? glBal - currentBal : null;
        const glVsExplained = glMatchAvailable ? glBal - explainedNet : null;
        return {
            bankAccountId: b.id,
            name: b.bankName,
            accountId: b.accountId ?? null,
            glMatchAvailable,
            glBalance: glBal,
            ledgerBalance,
            currentBalance: currentBal,
            sumExplained: explainedNet,
            currentVsExplainedTied: cveTied,
            glVsCurrentTied: glVsCurrent !== null ? tied(glVsCurrent) : null,
            glVsExplainedTied: glVsExplained !== null ? tied(glVsExplained) : null,
            glVsExplainedDiff: glVsExplained !== null ? Number(glVsExplained.toFixed(4)) : null,
            tied: glMatchAvailable
                ? (tied(glVsCurrent) && tied(glVsExplained))
                : null,
        };
    });
    const currentTotal = rows.reduce((s, r) => s + r.currentBalance, 0);
    const explainedTotal = rows.reduce((s, r) => s + r.sumExplained, 0);
    const glVsCurrentDiff = Number((totalGlBank - currentTotal).toFixed(4));
    const glVsExplainedDiff = Number((totalGlBank - explainedTotal).toFixed(4));
    const aggregate = {
        glTotal: totalGlBank,
        currentTotal,
        explainedTotal,
        glVsCurrentDiff,
        glVsExplainedDiff,
        glVsCurrentTied: tied(glVsCurrentDiff),
        glVsExplainedTied: tied(glVsExplainedDiff),
        perBankGlAvailable: rows.length > 0 && rows.every((r) => r.glMatchAvailable),
    };
    return { rows, aggregate };
}
async function tallyCheck(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const asOf = (0, asOf_1.parseAsOf)(req.query.asOf);
        const accounts = await loadAccountBalances(userId, asOf);
        const tb = (0, statements_1.trialBalanceFrom)(accounts);
        const arGl = sumByRole(accounts, 'AR');
        const arOpenInvoices = await openInvoicesTotal(userId, asOf);
        const arOpenCreditNotes = await openCreditNotesAr(userId, asOf);
        const arSubledger = Number((arOpenInvoices - arOpenCreditNotes).toFixed(4));
        const arDiff = Number((arGl - arSubledger).toFixed(4));
        const apGl = sumByRole(accounts, 'AP');
        const apSubledger = await openBillsTotal(userId, asOf);
        const apDiff = Number((apGl - apSubledger).toFixed(4));
        const { rows: bankRowsData, aggregate: bankAggregate } = await bankRows(userId, accounts, asOf);
        const arTied = tied(arDiff);
        const apTied = tied(apDiff);
        const allCurrentVsExplainedTied = bankRowsData.every((b) => b.currentVsExplainedTied);
        const bankGlFullyMatched = bankRowsData.every((b) => b.glMatchAvailable);
        const overallTied = tb.balanced &&
            arTied &&
            apTied &&
            allCurrentVsExplainedTied &&
            bankAggregate.glVsCurrentTied;
        res.json({
            success: true,
            data: {
                asOf: asOf.toISOString(),
                trialBalance: {
                    totalDebit: tb.totals.debit,
                    totalCredit: tb.totals.credit,
                    balanced: tb.balanced,
                },
                ar: {
                    glControl: arGl,
                    subledgerOpenInvoices: arOpenInvoices,
                    subledgerOpenCreditNotes: arOpenCreditNotes,
                    subledgerNet: arSubledger,
                    diff: arDiff,
                    tied: arTied,
                },
                ap: {
                    glControl: apGl,
                    subledgerOpenBills: apSubledger,
                    diff: apDiff,
                    tied: apTied,
                },
                bank: bankRowsData,
                bankAggregate,
                bankGlFullyMatched,
                overallTied,
            },
        });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('tallyCheck error:', err);
        res.status(500).json({ success: false, message: 'Failed to compute tally check' });
    }
}
const handlers = { tallyCheck };
module.exports = handlers;
module.exports.default = handlers;
//# sourceMappingURL=reconciliationController.js.map