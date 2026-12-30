"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.autoMatch = autoMatch;
const reconciliationMatcher_1 = require("../reconciliationMatcher");
const explanationHints_1 = require("./explanationHints");
const INBOUND_TYPES = new Set(['DEPOSIT', 'RECEIPT', 'TRANSFER_IN']);
const MATCH_THRESHOLD = 50;
const PARTY_BONUS = 20;
const HINT_BASE_SCORE = MATCH_THRESHOLD;
function isInbound(bankTxnType) {
    return INBOUND_TYPES.has(String(bankTxnType).toUpperCase());
}
function rawPayee(bankTxn) {
    return (bankTxn.remarks ?? '') || (bankTxn.referenceNo ?? '') || '';
}
function partyNameOf(doc) {
    const customer = doc.customer;
    const supplier = doc.supplier;
    const contact = doc.contact;
    if (customer?.name)
        return customer.name;
    if (supplier?.name)
        return supplier.name;
    if (contact) {
        if (contact.organisation)
            return contact.organisation;
        const full = [contact.firstName, contact.lastName].filter(Boolean).join(' ').trim();
        if (full)
            return full;
    }
    return null;
}
function partyMatches(payeeKey, partyName) {
    if (!payeeKey || !partyName)
        return false;
    const partyKey = (0, explanationHints_1.normalisePayeeKey)(partyName);
    if (!partyKey)
        return false;
    return payeeKey.includes(partyKey) || partyKey.includes(payeeKey);
}
async function autoMatch(tx, bankTxn, userId) {
    const amount = Number(bankTxn.amount);
    const date = bankTxn.transactionDate instanceof Date ? bankTxn.transactionDate : new Date();
    const reference = String(bankTxn.referenceNo ?? '');
    const payeeKey = (0, explanationHints_1.normalisePayeeKey)(rawPayee(bankTxn));
    const inbound = isInbound(bankTxn.type);
    const hint = await (0, explanationHints_1.lookupHint)(tx, userId, rawPayee(bankTxn));
    const candidates = [];
    if (inbound) {
        const invoices = (await tx.invoice.findMany({
            where: {
                userId,
                isDeleted: false,
                status: { in: ['UNPAID', 'PARTIALLY_PAID', 'SENT', 'OVERDUE'] },
            },
            include: { customer: true, contact: true },
        }));
        for (const inv of invoices) {
            const proposal = scoreDoc({
                doc: inv,
                amount: Number(inv.TotalAmount),
                docDate: inv.invoiceDate ?? date,
                docReference: String(inv.referenceNo ?? ''),
                txnAmount: amount,
                txnDate: date,
                txnReference: reference,
                payeeKey,
                hintBacks: false,
                transactionTypeKey: 'invoice_receipt',
                relatedType: 'INVOICE',
                relatedId: String(inv.id),
                docNo: inv.invoiceNumber ?? null,
                labelPrefix: 'Invoice',
            });
            if (proposal)
                candidates.push(proposal);
        }
    }
    else {
        const purchases = (await tx.purchase.findMany({
            where: {
                userId,
                isDeleted: false,
                status: { in: ['pending', 'partially_paid', 'new'] },
            },
            include: { supplier: true, contact: true },
        }));
        for (const pur of purchases) {
            const balance = pur.balanceAmount != null ? Number(pur.balanceAmount) : Number(pur.totalAmount);
            const proposal = scoreDoc({
                doc: pur,
                amount: balance,
                docDate: pur.purchaseDate ?? date,
                docReference: String(pur.referenceNo ?? ''),
                txnAmount: amount,
                txnDate: date,
                txnReference: reference,
                payeeKey,
                hintBacks: false,
                transactionTypeKey: 'bill_payment',
                relatedType: 'PURCHASE',
                relatedId: String(pur.id),
                docNo: pur.purchaseId ?? null,
                labelPrefix: 'Bill',
            });
            if (proposal)
                candidates.push(proposal);
        }
    }
    if (hint) {
        const hintProposal = {
            transactionTypeKey: hint.transactionTypeKey,
            categoryId: hint.categoryId,
            payToUserId: hint.payToUserId,
            score: HINT_BASE_SCORE,
            confidence: 'AUTO',
            autoPostEligible: true,
            label: hintLabel(hint.transactionTypeKey),
        };
        candidates.push(hintProposal);
        for (const c of candidates) {
            if (c.relatedId && c.transactionTypeKey === hint.transactionTypeKey) {
                c.confidence = 'AUTO';
                if (c.exactAmount === true)
                    c.autoPostEligible = true;
                c.score += PARTY_BONUS;
            }
        }
    }
    candidates.sort((a, b) => b.score - a.score);
    const best = candidates.length > 0 && candidates[0].score >= MATCH_THRESHOLD ? candidates[0] : undefined;
    return { candidates, best };
}
function scoreDoc(p) {
    const candidate = {
        id: p.relatedId,
        kind: p.transactionTypeKey === 'invoice_receipt' ? 'INVOICE_PAYMENT' : 'SUPPLIER_PAYMENT',
        amount: p.amount,
        date: p.docDate,
        reference: p.docReference,
        parentLabel: p.docNo ?? '',
    };
    const scored = (0, reconciliationMatcher_1.matchBankTransaction)({
        txnAmount: p.txnAmount,
        txnDate: p.txnDate,
        txnReference: p.txnReference,
        candidates: [candidate],
    });
    if (scored.length === 0)
        return null;
    const base = scored[0];
    const exactAmount = base.reasons.includes('exact amount');
    const referenceMatch = base.reasons.includes('reference match');
    const partyName = partyNameOf(p.doc);
    const party = partyMatches(p.payeeKey, partyName);
    let score = base.score;
    if (party)
        score += PARTY_BONUS;
    const confidence = exactAmount && (party || referenceMatch || p.hintBacks) ? 'AUTO' : 'SUGGEST';
    const autoPostEligible = confidence === 'AUTO' && exactAmount && party;
    const label = p.docNo
        ? `${p.labelPrefix} ${p.docNo}${partyName ? ` — ${partyName}` : ''}`
        : `${p.labelPrefix}${partyName ? ` — ${partyName}` : ''}`;
    return {
        transactionTypeKey: p.transactionTypeKey,
        relatedType: p.relatedType,
        relatedId: p.relatedId,
        partyName: partyName ?? undefined,
        score,
        confidence,
        autoPostEligible,
        exactAmount,
        label,
    };
}
function hintLabel(transactionTypeKey) {
    switch (transactionTypeKey) {
        case 'payment':
            return 'Payment (learned category)';
        case 'invoice_receipt':
            return 'Invoice receipt (learned)';
        case 'bill_payment':
            return 'Bill payment (learned)';
        default:
            return `${transactionTypeKey} (learned)`;
    }
}
module.exports = { autoMatch };
module.exports.autoMatch = autoMatch;
//# sourceMappingURL=autoMatch.js.map