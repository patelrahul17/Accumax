"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const index_1 = require("../../../lib/ledger/packs/index");
const USER = 'u-void';
const pack = (0, index_1.getPack)('GB');
function matchWhere(row, where) {
    for (const [k, v] of Object.entries(where)) {
        if (v !== null && typeof v === 'object')
            continue;
        if (row[k] !== v)
            return false;
    }
    return true;
}
function buildFakePrisma() {
    const entries = [];
    let seq = 0;
    const nextId = (p) => `${p}-${++seq}`;
    const roleToId = {};
    for (const [role, code] of Object.entries(pack.roleMap))
        roleToId[role] = code;
    const banks = {};
    const bankTxns = {};
    const invoices = {};
    const payments = {};
    const paymentModes = {};
    const creditNotes = {};
    const journalEntry = {
        async findFirst(args) {
            const w = args.where ?? {};
            return entries.find((e) => {
                if ('id' in w && e.id !== w['id'])
                    return false;
                if ('userId' in w && e.userId !== w['userId'])
                    return false;
                if ('sourceType' in w && e.sourceType !== w['sourceType'])
                    return false;
                if ('sourceId' in w && e.sourceId !== w['sourceId'])
                    return false;
                if ('event' in w && e.event !== w['event'])
                    return false;
                if ('isDeleted' in w && e.isDeleted !== w['isDeleted'])
                    return false;
                return true;
            }) ?? null;
        },
        async create(args) {
            const d = args.data;
            const collision = entries.find((e) => e.userId === d.userId && e.sourceType === (d.sourceType ?? null)
                && e.sourceId === (d.sourceId ?? null) && e.event === (d.event ?? null));
            if (collision) {
                const err = new Error('Unique constraint failed');
                err.code = 'P2002';
                throw err;
            }
            const id = nextId('je');
            const entry = {
                id, userId: d.userId, entryDate: d.entryDate,
                sourceType: d.sourceType ?? null, sourceId: d.sourceId ?? null, event: d.event ?? null,
                isDeleted: false, reversedById: d.reversedById ?? null, reversals: [],
                lines: d.lines?.create ?? [],
            };
            if (d.reversedById) {
                const original = entries.find((e) => e.id === d.reversedById);
                if (original)
                    original.reversals.push({ id });
            }
            entries.push(entry);
            return { id };
        },
        async update(args) {
            const row = entries.find((e) => e.id === args.where.id);
            if (row)
                Object.assign(row, args.data);
            return { id: args.where.id };
        },
    };
    const ledgerAccountMapping = {
        async findMany() {
            return Object.entries(roleToId).map(([roleKey, accountId]) => ({ roleKey, accountId }));
        },
        async findFirst(args) {
            const w = args.where ?? {};
            const accountId = w.roleKey ? roleToId[w.roleKey] : undefined;
            return accountId ? { accountId } : null;
        },
    };
    const accountingPeriod = { async findFirst() { return null; } };
    const companySettings = {
        async findFirst() {
            return { ledgerInitialized: true, goLiveDate: new Date('2000-01-01') };
        },
    };
    const bankDetail = {
        async findUnique(args) { return banks[args.where.id] ?? null; },
        async update(args) {
            const row = banks[args.where.id];
            Object.assign(row, args.data);
            return row;
        },
    };
    const bankTransaction = {
        async create(args) {
            const id = nextId('btx');
            const row = { id, ...args.data };
            bankTxns[id] = row;
            return row;
        },
        async findFirst(args) {
            const w = args.where ?? {};
            return Object.values(bankTxns).find((r) => matchWhere(r, w)) ?? null;
        },
    };
    const invoice = {
        async findFirst(args) {
            const w = args.where ?? {};
            return Object.values(invoices).find((r) => matchWhere(r, w)) ?? null;
        },
        async findUnique(args) { return invoices[args.where.id] ?? null; },
        async update(args) {
            const row = invoices[args.where.id];
            Object.assign(row, args.data);
            return row;
        },
    };
    const invoicePayment = {
        async findFirst(args) {
            const w = args.where ?? {};
            const inc = args.include;
            const row = Object.values(payments).find((r) => {
                if (!matchWhere(r, w))
                    return false;
                const invW = w.invoice;
                if (invW) {
                    const inv = invoices[r.invoiceId];
                    if (!inv || !matchWhere(inv, invW))
                        return false;
                }
                return true;
            });
            if (!row)
                return null;
            const out = { ...row };
            if (inc?.invoice)
                out.invoice = invoices[row.invoiceId] ?? null;
            if (inc?.bank)
                out.bank = banks[row.bankId] ?? null;
            if (inc?.paymentMode)
                out.paymentMode = paymentModes[row.paymentModeId] ?? null;
            return out;
        },
        async update(args) {
            const row = payments[args.where.id];
            Object.assign(row, args.data);
            return row;
        },
        async aggregate(args) {
            const w = args.where ?? {};
            const sum = Object.values(payments)
                .filter((r) => matchWhere(r, w))
                .reduce((s, r) => s + Number(r.amount), 0);
            return { _sum: { amount: sum } };
        },
    };
    const paymentMode = {
        async findUnique(args) { return paymentModes[args.where.id] ?? null; },
    };
    const creditNote = {
        async findMany(args) {
            const w = args.where ?? {};
            return Object.values(creditNotes)
                .filter((r) => matchWhere(r, w))
                .map((r) => ({ invoiceId: r.invoiceId, totalAmount: r.totalAmount }));
        },
    };
    const client = {
        journalEntry, ledgerAccountMapping, accountingPeriod, companySettings,
        bankDetail, bankTransaction, invoice, invoicePayment, paymentMode, creditNote,
    };
    client.$transaction = async (fn) => fn(client);
    return {
        prisma: client,
        state: { entries, banks, bankTxns, invoices, payments, paymentModes, creditNotes },
        nextId,
    };
}
const { fake } = vitest_1.vi.hoisted(() => ({ fake: { current: null } }));
vitest_1.vi.mock('../../../lib/prisma', () => ({
    get prisma() { return fake.current.prisma; },
}));
const invoicePaymentController_1 = require("./invoicePaymentController");
const postingEngine_1 = require("../../../lib/ledger/postingEngine");
function fakeRes() {
    const res = {
        statusCode: 0,
        body: undefined,
        status(code) { this.statusCode = code; return this; },
        json(payload) { this.body = payload; return this; },
    };
    return res;
}
function fakeReq(paymentId, userId, reason) {
    return {
        params: { paymentId },
        body: reason != null ? { reason } : {},
        user: userId ?? undefined,
    };
}
function perAccountNet(entries, sourceType, sourceId) {
    const acc = {};
    for (const e of entries) {
        if (e.sourceType !== sourceType || e.sourceId !== sourceId || e.isDeleted)
            continue;
        for (const l of e.lines) {
            acc[l.accountId] = (acc[l.accountId] ?? 0) + (Number(l.debit) - Number(l.credit));
        }
    }
    return acc;
}
function maxAbs(net) {
    return Object.values(net).reduce((m, v) => Math.max(m, Math.abs(v)), 0);
}
async function seed(opts) {
    const built = buildFakePrisma();
    fake.current = built;
    const { state } = built;
    state.paymentModes['pm-bank'] = { id: 'pm-bank', slug: 'bank-transfer', name: 'Bank Transfer' };
    state.banks['bank-1'] = { id: 'bank-1', userId: USER, currencyCode: 'GBP', currentBalance: '1000' };
    state.invoices['inv-1'] = {
        id: 'inv-1', userId: USER, isDeleted: false,
        TotalAmount: String(opts.total), status: 'UNPAID', invoiceNumber: 'INV-001',
    };
    const tx = built.prisma;
    const ids = [];
    for (let i = 0; i < opts.payments.length; i++) {
        const amount = opts.payments[i];
        const pid = `pay-${i + 1}`;
        ids.push(pid);
        state.payments[pid] = {
            id: pid, invoiceId: 'inv-1', amount: String(amount),
            paymentModeId: 'pm-bank', bankId: 'bank-1',
            movedBankBalance: true,
            received_on: new Date('2026-06-01'), notes: '', received_by: USER,
            isVoided: false, voidedById: null, voidedAt: null, voidReason: null,
        };
        await (0, postingEngine_1.post)(tx, {
            userId: USER, sourceType: 'InvoicePayment', sourceId: pid, event: 'payment',
            date: new Date('2026-06-01'), currencyCode: 'BASE',
            instructions: [
                { roleKey: 'BANK', side: 'debit', amount: String(amount) },
                { roleKey: 'AR', side: 'credit', amount: String(amount) },
            ],
        });
        const bal = Number(state.banks['bank-1'].currentBalance);
        state.banks['bank-1'].currentBalance = String(bal + amount);
        const btxId = `btx-seed-${i + 1}`;
        state.bankTxns[btxId] = {
            id: btxId, bankAccountId: 'bank-1', type: 'TRANSFER_IN',
            amount: String(amount), relatedType: 'INVOICE_PAYMENT', relatedId: pid,
            isDeleted: false,
        };
        const paid = Object.values(state.payments)
            .filter((p) => !p.isVoided)
            .reduce((s, p) => s + Number(p.amount), 0);
        state.invoices['inv-1'].status = paid >= opts.total ? 'PAID' : paid > 0 ? 'PARTIALLY_PAID' : 'UNPAID';
    }
    return { built, ids };
}
(0, vitest_1.describe)('voidInvoicePayment', () => {
    (0, vitest_1.it)('reverses the GL for the EXACT (InvoicePayment, paymentId, payment) triple, nets to 0', async () => {
        const { built, ids } = await seed({ total: 200, payments: [100, 100] });
        const { state } = built;
        (0, vitest_1.expect)(maxAbs(perAccountNet(state.entries, 'InvoicePayment', ids[0]))).toBeGreaterThan(50);
        const res = fakeRes();
        await (0, invoicePaymentController_1.voidInvoicePayment)(fakeReq(ids[0], USER, 'mistake'), res);
        (0, vitest_1.expect)(res.statusCode).toBe(200);
        const forward = state.entries.find((e) => e.sourceType === 'InvoicePayment' && e.sourceId === ids[0] && e.event === 'payment');
        (0, vitest_1.expect)(forward).toBeTruthy();
        const reversal = state.entries.find((e) => e.sourceType === 'InvoicePayment' && e.sourceId === ids[0]
            && e.event === 'payment.reversal' && e.reversedById === forward.id);
        (0, vitest_1.expect)(reversal).toBeTruthy();
        (0, vitest_1.expect)(maxAbs(perAccountNet(state.entries, 'InvoicePayment', ids[0]))).toBeCloseTo(0, 4);
        const otherReversal = state.entries.find((e) => e.sourceType === 'InvoicePayment' && e.sourceId === ids[1] && e.event === 'payment.reversal');
        (0, vitest_1.expect)(otherReversal).toBeFalsy();
        (0, vitest_1.expect)(maxAbs(perAccountNet(state.entries, 'InvoicePayment', ids[1]))).toBeGreaterThan(50);
    });
    (0, vitest_1.it)('marks the payment isVoided + voidReason and stamps voidedById/voidedAt', async () => {
        const { built, ids } = await seed({ total: 200, payments: [100, 100] });
        const { state } = built;
        const res = fakeRes();
        await (0, invoicePaymentController_1.voidInvoicePayment)(fakeReq(ids[0], USER, 'duplicate entry'), res);
        const p = state.payments[ids[0]];
        (0, vitest_1.expect)(p.isVoided).toBe(true);
        (0, vitest_1.expect)(p.voidReason).toBe('duplicate entry');
        (0, vitest_1.expect)(p.voidedById).toBe(USER);
        (0, vitest_1.expect)(p.voidedAt).toBeInstanceOf(Date);
    });
    (0, vitest_1.it)('recomputes invoice status: two payments = total → PAID; void one → PARTIALLY_PAID, remaining > 0', async () => {
        const { built, ids } = await seed({ total: 200, payments: [100, 100] });
        const { state } = built;
        (0, vitest_1.expect)(state.invoices['inv-1'].status).toBe('PAID');
        const res = fakeRes();
        await (0, invoicePaymentController_1.voidInvoicePayment)(fakeReq(ids[0], USER, 'test void'), res);
        (0, vitest_1.expect)(res.statusCode).toBe(200);
        const body = res.body;
        (0, vitest_1.expect)(body.success).toBe(true);
        (0, vitest_1.expect)(body.data.status).toBe('PARTIALLY_PAID');
        (0, vitest_1.expect)(body.data.paid).toBeCloseTo(100, 4);
        (0, vitest_1.expect)(body.data.remaining).toBeCloseTo(100, 4);
        (0, vitest_1.expect)(state.invoices['inv-1'].status).toBe('PARTIALLY_PAID');
    });
    (0, vitest_1.it)('decrements bank currentBalance by the payment amount and creates a reversing BankTransaction', async () => {
        const { built, ids } = await seed({ total: 200, payments: [100, 100] });
        const { state } = built;
        const balBefore = Number(state.banks['bank-1'].currentBalance);
        const res = fakeRes();
        await (0, invoicePaymentController_1.voidInvoicePayment)(fakeReq(ids[0], USER, 'test void'), res);
        (0, vitest_1.expect)(Number(state.banks['bank-1'].currentBalance)).toBeCloseTo(balBefore - 100, 4);
        const revTxn = Object.values(state.bankTxns).find((t) => t.relatedType === 'INVOICE_PAYMENT' && t.relatedId === ids[0] && t.type === 'TRANSFER_OUT');
        (0, vitest_1.expect)(revTxn).toBeTruthy();
        (0, vitest_1.expect)(Number(revTxn.amount)).toBeCloseTo(100, 4);
        (0, vitest_1.expect)(revTxn.type).toBe('TRANSFER_OUT');
        (0, vitest_1.expect)(Number(revTxn.balanceBefore)).toBeCloseTo(balBefore, 4);
        (0, vitest_1.expect)(Number(revTxn.balanceAfter)).toBeCloseTo(balBefore - 100, 4);
    });
    (0, vitest_1.it)('finding 2: void a payment on a CREDIT-NOTED invoice nets the CN into status/remaining (not UNPAID/full)', async () => {
        const { built, ids } = await seed({ total: 200, payments: [100] });
        const { state } = built;
        state.creditNotes['cn-1'] = {
            id: 'cn-1', userId: USER, isDeleted: false, invoiceId: 'inv-1',
            totalAmount: '100', status: 'ISSUED',
        };
        const res = fakeRes();
        await (0, invoicePaymentController_1.voidInvoicePayment)(fakeReq(ids[0], USER, 'test void'), res);
        (0, vitest_1.expect)(res.statusCode).toBe(200);
        const body = res.body;
        (0, vitest_1.expect)(body.data.status).toBe('PARTIALLY_PAID');
        (0, vitest_1.expect)(body.data.remaining).toBeCloseTo(100, 4);
        (0, vitest_1.expect)(body.data.paid).toBeCloseTo(0, 4);
        (0, vitest_1.expect)(state.invoices['inv-1'].status).toBe('PARTIALLY_PAID');
    });
    (0, vitest_1.it)('404s when the payment is not owned by the user', async () => {
        const { ids } = await seed({ total: 200, payments: [100, 100] });
        const res = fakeRes();
        await (0, invoicePaymentController_1.voidInvoicePayment)(fakeReq(ids[0], 'someone-else', 'x'), res);
        (0, vitest_1.expect)(res.statusCode).toBe(404);
    });
    (0, vitest_1.it)('400s when the payment is already voided', async () => {
        const { built, ids } = await seed({ total: 200, payments: [100, 100] });
        built.state.payments[ids[0]].isVoided = true;
        const res = fakeRes();
        await (0, invoicePaymentController_1.voidInvoicePayment)(fakeReq(ids[0], USER, 'x'), res);
        (0, vitest_1.expect)(res.statusCode).toBe(400);
    });
    (0, vitest_1.it)('uses WITHDRAWAL for a cash-mode payment reversal', async () => {
        const built = buildFakePrisma();
        fake.current = built;
        const { state } = built;
        state.paymentModes['pm-cash'] = { id: 'pm-cash', slug: 'cash', name: 'Cash' };
        state.banks['bank-1'] = { id: 'bank-1', userId: USER, currencyCode: 'GBP', currentBalance: '500' };
        state.invoices['inv-1'] = {
            id: 'inv-1', userId: USER, isDeleted: false,
            TotalAmount: '100', status: 'PAID', invoiceNumber: 'INV-002',
        };
        state.payments['pay-c'] = {
            id: 'pay-c', invoiceId: 'inv-1', amount: '100',
            paymentModeId: 'pm-cash', bankId: 'bank-1',
            movedBankBalance: true,
            received_on: new Date('2026-06-01'), notes: '', received_by: USER,
            isVoided: false, voidedById: null, voidedAt: null, voidReason: null,
        };
        state.bankTxns['btx-cash'] = {
            id: 'btx-cash', bankAccountId: 'bank-1', type: 'DEPOSIT',
            amount: '100', relatedType: 'INVOICE_PAYMENT', relatedId: 'pay-c',
            isDeleted: false,
        };
        await (0, postingEngine_1.post)(built.prisma, {
            userId: USER, sourceType: 'InvoicePayment', sourceId: 'pay-c', event: 'payment',
            date: new Date('2026-06-01'), currencyCode: 'BASE',
            instructions: [
                { roleKey: 'CASH', side: 'debit', amount: '100' },
                { roleKey: 'AR', side: 'credit', amount: '100' },
            ],
        });
        const res = fakeRes();
        await (0, invoicePaymentController_1.voidInvoicePayment)(fakeReq('pay-c', USER, 'cash void'), res);
        (0, vitest_1.expect)(res.statusCode).toBe(200);
        const revTxn = Object.values(state.bankTxns).find((t) => t.relatedId === 'pay-c' && t.type === 'WITHDRAWAL');
        (0, vitest_1.expect)(revTxn.type).toBe('WITHDRAWAL');
    });
    (0, vitest_1.it)('finding 1 refix: void of an EXPLAIN-flow receipt does NOT move the register (relabeled imported line present)', async () => {
        const built = buildFakePrisma();
        fake.current = built;
        const { state } = built;
        state.paymentModes['pm-bank'] = { id: 'pm-bank', slug: 'bank-transfer', name: 'Bank Transfer' };
        state.banks['bank-1'] = { id: 'bank-1', userId: USER, currencyCode: 'GBP', currentBalance: '1000' };
        state.invoices['inv-1'] = {
            id: 'inv-1', userId: USER, isDeleted: false,
            TotalAmount: '100', status: 'PAID', invoiceNumber: 'INV-EXPLAIN',
        };
        state.payments['pay-x'] = {
            id: 'pay-x', invoiceId: 'inv-1', amount: '100',
            paymentModeId: 'pm-bank', bankId: 'bank-1',
            movedBankBalance: false,
            received_on: new Date('2026-06-01'), notes: '', received_by: USER,
            isVoided: false, voidedById: null, voidedAt: null, voidReason: null,
        };
        state.bankTxns['btx-imported'] = {
            id: 'btx-imported', bankAccountId: 'bank-1', type: 'DEPOSIT',
            amount: '100', relatedType: 'INVOICE_PAYMENT', relatedId: 'pay-x',
            postedSourceType: 'InvoicePayment', postedSourceId: 'pay-x',
            explainStatus: 'EXPLAINED', isReconciled: true, isDeleted: false,
        };
        await (0, postingEngine_1.post)(built.prisma, {
            userId: USER, sourceType: 'InvoicePayment', sourceId: 'pay-x', event: 'payment',
            date: new Date('2026-06-01'), currencyCode: 'BASE',
            instructions: [
                { roleKey: 'BANK', side: 'debit', amount: '100' },
                { roleKey: 'AR', side: 'credit', amount: '100' },
            ],
        });
        const res = fakeRes();
        await (0, invoicePaymentController_1.voidInvoicePayment)(fakeReq('pay-x', USER, 'explain void'), res);
        (0, vitest_1.expect)(res.statusCode).toBe(200);
        (0, vitest_1.expect)(Number(state.banks['bank-1'].currentBalance)).toBeCloseTo(1000, 4);
        const reversing = Object.values(state.bankTxns).find((t) => t.relatedId === 'pay-x' && (t.type === 'TRANSFER_OUT' || t.type === 'WITHDRAWAL'));
        (0, vitest_1.expect)(reversing).toBeUndefined();
        (0, vitest_1.expect)(maxAbs(perAccountNet(state.entries, 'InvoicePayment', 'pay-x'))).toBeCloseTo(0, 4);
        (0, vitest_1.expect)(state.payments['pay-x'].isVoided).toBe(true);
    });
});
//# sourceMappingURL=voidInvoicePayment.spec.js.map