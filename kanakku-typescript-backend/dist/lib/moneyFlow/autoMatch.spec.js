"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
vitest_1.vi.mock('./explanationHints', async (importOriginal) => {
    const actual = await importOriginal();
    return {
        ...actual,
        lookupHint: vitest_1.vi.fn().mockResolvedValue(null),
    };
});
const autoMatch_1 = require("./autoMatch");
const explanationHints_1 = require("./explanationHints");
const lookupHintMock = explanationHints_1.lookupHint;
const USER_ID = 'user-1';
const TXN_DATE = new Date('2026-06-20T00:00:00.000Z');
function makeTx(opts) {
    return {
        invoice: {
            findMany: vitest_1.vi.fn().mockResolvedValue(opts?.invoices ?? []),
        },
        purchase: {
            findMany: vitest_1.vi.fn().mockResolvedValue(opts?.purchases ?? []),
        },
        expense: {
            findMany: vitest_1.vi.fn().mockResolvedValue(opts?.expenses ?? []),
        },
    };
}
function inboundBankTxn(over) {
    return {
        id: 'btx-1',
        type: 'DEPOSIT',
        amount: 100,
        transactionDate: TXN_DATE,
        referenceNo: '',
        remarks: '',
        ...over,
    };
}
function outboundBankTxn(over) {
    return {
        id: 'btx-2',
        type: 'WITHDRAWAL',
        amount: 100,
        transactionDate: TXN_DATE,
        referenceNo: '',
        remarks: '',
        ...over,
    };
}
(0, vitest_1.beforeEach)(() => {
    lookupHintMock.mockReset();
    lookupHintMock.mockResolvedValue(null);
});
(0, vitest_1.describe)('autoMatch — learning store (hint)', () => {
    (0, vitest_1.it)('yields a proposal carrying the hint type + category when a hint exists', async () => {
        lookupHintMock.mockResolvedValue({
            transactionTypeKey: 'payment',
            categoryId: 'cat-rent',
            payToUserId: null,
        });
        const tx = makeTx();
        const bankTxn = outboundBankTxn({ remarks: 'ACME LANDLORD LTD' });
        const { candidates, best } = await (0, autoMatch_1.autoMatch)(tx, bankTxn, USER_ID);
        (0, vitest_1.expect)(lookupHintMock).toHaveBeenCalledWith(tx, USER_ID, 'ACME LANDLORD LTD');
        const hintProposal = candidates.find((c) => c.categoryId === 'cat-rent');
        (0, vitest_1.expect)(hintProposal).toBeDefined();
        (0, vitest_1.expect)(hintProposal.transactionTypeKey).toBe('payment');
        (0, vitest_1.expect)(hintProposal.categoryId).toBe('cat-rent');
        (0, vitest_1.expect)(best?.categoryId).toBe('cat-rent');
    });
});
(0, vitest_1.describe)('autoMatch — inbound open invoice', () => {
    (0, vitest_1.it)('proposes invoice_receipt AUTO for an exact-amount, party-matching open invoice', async () => {
        const tx = makeTx({
            invoices: [
                {
                    id: 'inv-1',
                    invoiceNumber: 'INV-000123',
                    TotalAmount: 100,
                    status: 'UNPAID',
                    invoiceDate: TXN_DATE,
                    referenceNo: '',
                    customer: { name: 'Acme Corp' },
                    contact: null,
                },
            ],
        });
        const bankTxn = inboundBankTxn({ amount: 100, remarks: 'ACME CORP' });
        const { candidates, best } = await (0, autoMatch_1.autoMatch)(tx, bankTxn, USER_ID);
        const proposal = candidates.find((c) => c.transactionTypeKey === 'invoice_receipt');
        (0, vitest_1.expect)(proposal).toBeDefined();
        (0, vitest_1.expect)(proposal.relatedType).toBe('INVOICE');
        (0, vitest_1.expect)(proposal.relatedId).toBe('inv-1');
        (0, vitest_1.expect)(proposal.partyName).toBe('Acme Corp');
        (0, vitest_1.expect)(proposal.confidence).toBe('AUTO');
        (0, vitest_1.expect)(best?.relatedId).toBe('inv-1');
        (0, vitest_1.expect)(tx.invoice.findMany).toHaveBeenCalled();
    });
    (0, vitest_1.it)('does not query bills/expenses for an inbound txn', async () => {
        const tx = makeTx();
        await (0, autoMatch_1.autoMatch)(tx, inboundBankTxn(), USER_ID);
        (0, vitest_1.expect)(tx.invoice.findMany).toHaveBeenCalled();
        (0, vitest_1.expect)(tx.purchase.findMany).not.toHaveBeenCalled();
        (0, vitest_1.expect)(tx.expense.findMany).not.toHaveBeenCalled();
    });
});
(0, vitest_1.describe)('autoMatch — outbound open bill', () => {
    (0, vitest_1.it)('proposes bill_payment for an exact-amount, party-matching open purchase', async () => {
        const tx = makeTx({
            purchases: [
                {
                    id: 'pur-1',
                    purchaseId: 'PUR-000045',
                    totalAmount: 250,
                    balanceAmount: 250,
                    status: 'pending',
                    purchaseDate: TXN_DATE,
                    referenceNo: '',
                    supplier: { name: 'TechSource' },
                    contact: null,
                },
            ],
        });
        const bankTxn = outboundBankTxn({ amount: 250, remarks: 'TECHSOURCE' });
        const { candidates, best } = await (0, autoMatch_1.autoMatch)(tx, bankTxn, USER_ID);
        const proposal = candidates.find((c) => c.transactionTypeKey === 'bill_payment');
        (0, vitest_1.expect)(proposal).toBeDefined();
        (0, vitest_1.expect)(proposal.relatedType).toBe('PURCHASE');
        (0, vitest_1.expect)(proposal.relatedId).toBe('pur-1');
        (0, vitest_1.expect)(proposal.partyName).toBe('TechSource');
        (0, vitest_1.expect)(proposal.confidence).toBe('AUTO');
        (0, vitest_1.expect)(best?.relatedId).toBe('pur-1');
        (0, vitest_1.expect)(tx.invoice.findMany).not.toHaveBeenCalled();
    });
});
(0, vitest_1.describe)('autoMatch — outbound hint, no doc', () => {
    (0, vitest_1.it)('proposes payment with the learned category when no doc matches', async () => {
        lookupHintMock.mockResolvedValue({
            transactionTypeKey: 'payment',
            categoryId: 'cat-utilities',
            payToUserId: null,
        });
        const tx = makeTx();
        const bankTxn = outboundBankTxn({ amount: 75, remarks: 'BRITISH GAS' });
        const { candidates, best } = await (0, autoMatch_1.autoMatch)(tx, bankTxn, USER_ID);
        const proposal = candidates.find((c) => c.transactionTypeKey === 'payment');
        (0, vitest_1.expect)(proposal).toBeDefined();
        (0, vitest_1.expect)(proposal.categoryId).toBe('cat-utilities');
        (0, vitest_1.expect)(proposal.relatedId).toBeUndefined();
        (0, vitest_1.expect)(best?.categoryId).toBe('cat-utilities');
    });
});
(0, vitest_1.describe)('autoMatch — confidence + best', () => {
    (0, vitest_1.it)('exact amount + party -> AUTO', async () => {
        const tx = makeTx({
            invoices: [
                {
                    id: 'inv-a',
                    invoiceNumber: 'INV-1',
                    TotalAmount: 100,
                    status: 'UNPAID',
                    invoiceDate: TXN_DATE,
                    referenceNo: '',
                    customer: { name: 'Acme Corp' },
                    contact: null,
                },
            ],
        });
        const { best } = await (0, autoMatch_1.autoMatch)(tx, inboundBankTxn({ amount: 100, remarks: 'ACME CORP' }), USER_ID);
        (0, vitest_1.expect)(best?.confidence).toBe('AUTO');
    });
    (0, vitest_1.it)('amount match but no party/reference and no hint -> SUGGEST', async () => {
        const tx = makeTx({
            invoices: [
                {
                    id: 'inv-b',
                    invoiceNumber: 'INV-2',
                    TotalAmount: 100,
                    status: 'UNPAID',
                    invoiceDate: TXN_DATE,
                    referenceNo: '',
                    customer: { name: 'Globex Ltd' },
                    contact: null,
                },
            ],
        });
        const { candidates, best } = await (0, autoMatch_1.autoMatch)(tx, inboundBankTxn({ amount: 100, remarks: 'UNKNOWN PAYER' }), USER_ID);
        const proposal = candidates.find((c) => c.relatedId === 'inv-b');
        (0, vitest_1.expect)(proposal?.confidence).toBe('SUGGEST');
        (0, vitest_1.expect)(best?.relatedId).toBe('inv-b');
    });
    (0, vitest_1.it)('autoPostEligible=true for a hint-backed proposal (no doc)', async () => {
        lookupHintMock.mockResolvedValue({
            transactionTypeKey: 'payment',
            categoryId: 'cat-utilities',
            payToUserId: null,
        });
        const tx = makeTx();
        const { best } = await (0, autoMatch_1.autoMatch)(tx, outboundBankTxn({ amount: 75, remarks: 'BRITISH GAS' }), USER_ID);
        (0, vitest_1.expect)(best?.confidence).toBe('AUTO');
        (0, vitest_1.expect)(best?.autoPostEligible).toBe(true);
    });
    (0, vitest_1.it)('autoPostEligible=true for an exact-amount + party document match', async () => {
        const tx = makeTx({
            invoices: [
                {
                    id: 'inv-e',
                    invoiceNumber: 'INV-9',
                    TotalAmount: 100,
                    status: 'UNPAID',
                    invoiceDate: TXN_DATE,
                    referenceNo: '',
                    customer: { name: 'Acme Corp' },
                    contact: null,
                },
            ],
        });
        const { best } = await (0, autoMatch_1.autoMatch)(tx, inboundBankTxn({ amount: 100, remarks: 'ACME CORP' }), USER_ID);
        (0, vitest_1.expect)(best?.confidence).toBe('AUTO');
        (0, vitest_1.expect)(best?.autoPostEligible).toBe(true);
    });
    (0, vitest_1.it)('autoPostEligible=false for AUTO by exact-amount + reference only (no party, no hint)', async () => {
        const tx = makeTx({
            invoices: [
                {
                    id: 'inv-f',
                    invoiceNumber: 'INV-10',
                    TotalAmount: 100,
                    status: 'UNPAID',
                    invoiceDate: TXN_DATE,
                    referenceNo: 'REF-XYZ',
                    customer: { name: 'Globex Ltd' },
                    contact: null,
                },
            ],
        });
        const { best } = await (0, autoMatch_1.autoMatch)(tx, inboundBankTxn({ amount: 100, referenceNo: 'REF-XYZ', remarks: 'UNKNOWN PAYER' }), USER_ID);
        (0, vitest_1.expect)(best?.relatedId).toBe('inv-f');
        (0, vitest_1.expect)(best?.confidence).toBe('AUTO');
        (0, vitest_1.expect)(best?.autoPostEligible).toBe(false);
    });
    (0, vitest_1.it)('autoPostEligible=false for a SUGGEST (amount-only) match', async () => {
        const tx = makeTx({
            invoices: [
                {
                    id: 'inv-g',
                    invoiceNumber: 'INV-11',
                    TotalAmount: 100,
                    status: 'UNPAID',
                    invoiceDate: TXN_DATE,
                    referenceNo: '',
                    customer: { name: 'Globex Ltd' },
                    contact: null,
                },
            ],
        });
        const { best } = await (0, autoMatch_1.autoMatch)(tx, inboundBankTxn({ amount: 100, remarks: 'UNKNOWN PAYER' }), USER_ID);
        (0, vitest_1.expect)(best?.confidence).toBe('SUGGEST');
        (0, vitest_1.expect)(best?.autoPostEligible).toBe(false);
    });
    (0, vitest_1.it)('autoPostEligible=true when a hint reinforces an EXACT-amount document candidate', async () => {
        lookupHintMock.mockResolvedValue({
            transactionTypeKey: 'bill_payment',
            categoryId: null,
            payToUserId: null,
        });
        const tx = makeTx({
            purchases: [
                {
                    id: 'pur-h',
                    purchaseId: 'PUR-1',
                    totalAmount: 250,
                    balanceAmount: 250,
                    status: 'pending',
                    purchaseDate: TXN_DATE,
                    referenceNo: '',
                    supplier: { name: 'TechSource' },
                    contact: null,
                },
            ],
        });
        const { best } = await (0, autoMatch_1.autoMatch)(tx, outboundBankTxn({ amount: 250, remarks: 'CARD PAYMENT 4823' }), USER_ID);
        (0, vitest_1.expect)(best?.relatedId).toBe('pur-h');
        (0, vitest_1.expect)(best?.confidence).toBe('AUTO');
        (0, vitest_1.expect)(best?.autoPostEligible).toBe(true);
    });
    (0, vitest_1.it)('hint reinforcing a NON-exact-amount doc -> AUTO but NOT auto-post eligible (queued)', async () => {
        lookupHintMock.mockResolvedValue({
            transactionTypeKey: 'bill_payment',
            categoryId: null,
            payToUserId: null,
        });
        const tx = makeTx({
            purchases: [
                {
                    id: 'pur-ne',
                    purchaseId: 'PUR-2',
                    totalAmount: 1000,
                    balanceAmount: 1000,
                    status: 'pending',
                    purchaseDate: TXN_DATE,
                    referenceNo: '',
                    supplier: { name: 'TechSource' },
                    contact: null,
                },
            ],
        });
        const { best } = await (0, autoMatch_1.autoMatch)(tx, outboundBankTxn({ amount: 1005, remarks: 'CARD PAYMENT 9999' }), USER_ID);
        (0, vitest_1.expect)(best?.relatedId).toBe('pur-ne');
        (0, vitest_1.expect)(best?.confidence).toBe('AUTO');
        (0, vitest_1.expect)(best?.exactAmount).toBe(false);
        (0, vitest_1.expect)(best?.autoPostEligible).toBe(false);
    });
    (0, vitest_1.it)('no candidates and no hint -> no best', async () => {
        const tx = makeTx();
        const { candidates, best } = await (0, autoMatch_1.autoMatch)(tx, inboundBankTxn({ amount: 999, remarks: 'NOBODY' }), USER_ID);
        (0, vitest_1.expect)(candidates).toHaveLength(0);
        (0, vitest_1.expect)(best).toBeUndefined();
    });
    (0, vitest_1.it)('amount far off (below threshold) -> not best even with party match', async () => {
        const tx = makeTx({
            invoices: [
                {
                    id: 'inv-c',
                    invoiceNumber: 'INV-3',
                    TotalAmount: 5000,
                    status: 'UNPAID',
                    invoiceDate: new Date('2026-01-01T00:00:00.000Z'),
                    referenceNo: '',
                    customer: { name: 'Acme Corp' },
                    contact: null,
                },
            ],
        });
        const { best } = await (0, autoMatch_1.autoMatch)(tx, inboundBankTxn({ amount: 100, remarks: 'ACME CORP' }), USER_ID);
        (0, vitest_1.expect)(best).toBeUndefined();
    });
});
//# sourceMappingURL=autoMatch.spec.js.map