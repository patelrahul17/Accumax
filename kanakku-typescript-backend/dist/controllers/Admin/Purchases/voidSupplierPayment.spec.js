"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const index_1 = require("../../../lib/ledger/packs/index");
const USER = 'u-void-sp';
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
    const pettyCashes = {};
    const pettyCashTxns = {};
    const purchases = {};
    const payments = {};
    const paymentModes = {};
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
    const purchase = {
        async findFirst(args) {
            const w = args.where ?? {};
            return Object.values(purchases).find((r) => matchWhere(r, w)) ?? null;
        },
        async findUnique(args) { return purchases[args.where.id] ?? null; },
        async update(args) {
            const row = purchases[args.where.id];
            Object.assign(row, args.data);
            return row;
        },
    };
    const supplierPayment = {
        async findFirst(args) {
            const w = args.where ?? {};
            const inc = args.include;
            const row = Object.values(payments).find((r) => {
                if (!matchWhere(r, w))
                    return false;
                const purW = w.purchase;
                if (purW) {
                    const pur = purchases[r.purchaseId];
                    if (!pur || !matchWhere(pur, purW))
                        return false;
                }
                return true;
            });
            if (!row)
                return null;
            const out = { ...row };
            if (inc?.purchase)
                out.purchase = purchases[row.purchaseId] ?? null;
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
                .reduce((s, r) => s + Number(r.paidAmount), 0);
            return { _sum: { paidAmount: sum } };
        },
    };
    const paymentMode = {
        async findUnique(args) { return paymentModes[args.where.id] ?? null; },
    };
    const pettyCash = {
        async findFirst(args) {
            const w = args.where ?? {};
            return Object.values(pettyCashes).find((r) => matchWhere(r, w)) ?? null;
        },
        async update(args) {
            const row = pettyCashes[args.where.id];
            Object.assign(row, args.data);
            return row;
        },
    };
    const pettyCashTransaction = {
        async create(args) {
            const id = nextId('pctx');
            const row = { id, ...args.data };
            pettyCashTxns[id] = row;
            return row;
        },
        async findFirst(args) {
            const w = args.where ?? {};
            return Object.values(pettyCashTxns).find((r) => matchWhere(r, w)) ?? null;
        },
    };
    const client = {
        journalEntry, ledgerAccountMapping, accountingPeriod, companySettings,
        bankDetail, bankTransaction, pettyCash, pettyCashTransaction,
        purchase, supplierPayment, paymentMode,
    };
    client.$transaction = async (fn) => fn(client);
    return {
        prisma: client,
        state: { entries, banks, bankTxns, pettyCashes, pettyCashTxns, purchases, payments, paymentModes },
        nextId,
    };
}
const { fake } = vitest_1.vi.hoisted(() => ({ fake: { current: null } }));
vitest_1.vi.mock('../../../lib/prisma', () => ({
    get prisma() { return fake.current.prisma; },
}));
const supplierPaymentReadController_1 = require("./supplierPaymentReadController");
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
    const sourceType = opts.sourceType ?? 'BANK';
    state.paymentModes['pm-bank'] = { id: 'pm-bank', slug: 'bank-transfer', name: 'Bank Transfer' };
    state.banks['bank-1'] = { id: 'bank-1', userId: USER, currencyCode: 'GBP', currentBalance: '2000' };
    state.pettyCashes['pc-1'] = { id: 'pc-1', userId: USER, isDeleted: false, currentBalance: '1000' };
    state.purchases['pur-1'] = {
        id: 'pur-1', userId: USER, isDeleted: false,
        totalAmount: String(opts.total), status: 'pending', purchaseId: 'PUR-000001',
    };
    const tx = built.prisma;
    const ids = [];
    for (let i = 0; i < opts.payments.length; i++) {
        const amount = opts.payments[i];
        const pid = `spay-${i + 1}`;
        ids.push(pid);
        if (sourceType === 'PETTY_CASH') {
            state.payments[pid] = {
                id: pid, purchaseId: 'pur-1', paidAmount: String(amount),
                paymentModeId: null, bankId: null,
                sourceType: 'PETTY_CASH',
                movedBankBalance: true,
                paymentDate: new Date('2026-06-01'), notes: '', createdBy: USER,
                isVoided: false, voidedById: null, voidedAt: null, voidReason: null,
            };
            const pcBal = Number(state.pettyCashes['pc-1'].currentBalance);
            state.pettyCashes['pc-1'].currentBalance = String(pcBal - amount);
            const pctxId = `pctx-seed-${i + 1}`;
            state.pettyCashTxns[pctxId] = {
                id: pctxId, pettyCashId: 'pc-1', transactionType: 'EXPENSE',
                amount: String(amount), relatedType: 'SUPPLIER_PAYMENT', relatedId: pid,
                isDeleted: false,
            };
        }
        else {
            state.payments[pid] = {
                id: pid, purchaseId: 'pur-1', paidAmount: String(amount),
                paymentModeId: 'pm-bank', bankId: 'bank-1',
                sourceType: 'BANK',
                movedBankBalance: true,
                paymentDate: new Date('2026-06-01'), notes: '', createdBy: USER,
                isVoided: false, voidedById: null, voidedAt: null, voidReason: null,
            };
            const bal = Number(state.banks['bank-1'].currentBalance);
            state.banks['bank-1'].currentBalance = String(bal - amount);
            const btxId = `btx-seed-${i + 1}`;
            state.bankTxns[btxId] = {
                id: btxId, bankAccountId: 'bank-1', type: 'TRANSFER_OUT',
                amount: String(amount), relatedType: 'SUPPLIER_PAYMENT', relatedId: pid,
                isDeleted: false,
            };
        }
        await (0, postingEngine_1.post)(tx, {
            userId: USER, sourceType: 'SupplierPayment', sourceId: pid, event: 'payment',
            date: new Date('2026-06-01'), currencyCode: 'BASE',
            instructions: [
                { roleKey: 'AP', side: 'debit', amount: String(amount) },
                { roleKey: 'BANK', side: 'credit', amount: String(amount) },
            ],
        });
        const paid = Object.values(state.payments)
            .filter((p) => !p.isVoided)
            .reduce((s, p) => s + Number(p.paidAmount), 0);
        state.purchases['pur-1'].status = paid >= opts.total ? 'paid' : paid > 0 ? 'partially_paid' : 'pending';
    }
    return { built, ids };
}
(0, vitest_1.describe)('voidSupplierPayment', () => {
    (0, vitest_1.it)('reverses the GL for the EXACT (SupplierPayment, paymentId, payment) triple, nets to 0', async () => {
        const { built, ids } = await seed({ total: 200, payments: [100, 100] });
        const { state } = built;
        (0, vitest_1.expect)(maxAbs(perAccountNet(state.entries, 'SupplierPayment', ids[0]))).toBeGreaterThan(50);
        const res = fakeRes();
        await (0, supplierPaymentReadController_1.voidSupplierPayment)(fakeReq(ids[0], USER, 'mistake'), res);
        (0, vitest_1.expect)(res.statusCode).toBe(200);
        const forward = state.entries.find((e) => e.sourceType === 'SupplierPayment' && e.sourceId === ids[0] && e.event === 'payment');
        (0, vitest_1.expect)(forward).toBeTruthy();
        const reversal = state.entries.find((e) => e.sourceType === 'SupplierPayment' && e.sourceId === ids[0]
            && e.event === 'payment.reversal' && e.reversedById === forward.id);
        (0, vitest_1.expect)(reversal).toBeTruthy();
        (0, vitest_1.expect)(maxAbs(perAccountNet(state.entries, 'SupplierPayment', ids[0]))).toBeCloseTo(0, 4);
        const otherReversal = state.entries.find((e) => e.sourceType === 'SupplierPayment' && e.sourceId === ids[1] && e.event === 'payment.reversal');
        (0, vitest_1.expect)(otherReversal).toBeFalsy();
        (0, vitest_1.expect)(maxAbs(perAccountNet(state.entries, 'SupplierPayment', ids[1]))).toBeGreaterThan(50);
    });
    (0, vitest_1.it)('marks the payment isVoided + voidReason and stamps voidedById/voidedAt', async () => {
        const { built, ids } = await seed({ total: 200, payments: [100, 100] });
        const { state } = built;
        const res = fakeRes();
        await (0, supplierPaymentReadController_1.voidSupplierPayment)(fakeReq(ids[0], USER, 'duplicate entry'), res);
        const p = state.payments[ids[0]];
        (0, vitest_1.expect)(p.isVoided).toBe(true);
        (0, vitest_1.expect)(p.voidReason).toBe('duplicate entry');
        (0, vitest_1.expect)(p.voidedById).toBe(USER);
        (0, vitest_1.expect)(p.voidedAt).toBeInstanceOf(Date);
    });
    (0, vitest_1.it)('recomputes purchase status: two payments = total → paid; void one → partially_paid, remaining > 0', async () => {
        const { built, ids } = await seed({ total: 200, payments: [100, 100] });
        const { state } = built;
        (0, vitest_1.expect)(state.purchases['pur-1'].status).toBe('paid');
        const res = fakeRes();
        await (0, supplierPaymentReadController_1.voidSupplierPayment)(fakeReq(ids[0], USER, 'test void'), res);
        (0, vitest_1.expect)(res.statusCode).toBe(200);
        const body = res.body;
        (0, vitest_1.expect)(body.success).toBe(true);
        (0, vitest_1.expect)(body.data.status).toBe('partially_paid');
        (0, vitest_1.expect)(body.data.paid).toBeCloseTo(100, 4);
        (0, vitest_1.expect)(body.data.remaining).toBeCloseTo(100, 4);
        (0, vitest_1.expect)(state.purchases['pur-1'].status).toBe('partially_paid');
    });
    (0, vitest_1.it)('increments bank currentBalance by the payment amount and creates a reversing BankTransaction', async () => {
        const { built, ids } = await seed({ total: 200, payments: [100, 100] });
        const { state } = built;
        const balBefore = Number(state.banks['bank-1'].currentBalance);
        const res = fakeRes();
        await (0, supplierPaymentReadController_1.voidSupplierPayment)(fakeReq(ids[0], USER, 'test void'), res);
        (0, vitest_1.expect)(Number(state.banks['bank-1'].currentBalance)).toBeCloseTo(balBefore + 100, 4);
        const revTxn = Object.values(state.bankTxns).find((t) => t.relatedType === 'SUPPLIER_PAYMENT' && t.relatedId === ids[0] && t.type === 'TRANSFER_IN');
        (0, vitest_1.expect)(revTxn).toBeTruthy();
        (0, vitest_1.expect)(Number(revTxn.amount)).toBeCloseTo(100, 4);
        (0, vitest_1.expect)(revTxn.type).toBe('TRANSFER_IN');
        (0, vitest_1.expect)(Number(revTxn.balanceBefore)).toBeCloseTo(balBefore, 4);
        (0, vitest_1.expect)(Number(revTxn.balanceAfter)).toBeCloseTo(balBefore + 100, 4);
    });
    (0, vitest_1.it)('404s when the payment is not owned by the user', async () => {
        const { ids } = await seed({ total: 200, payments: [100, 100] });
        const res = fakeRes();
        await (0, supplierPaymentReadController_1.voidSupplierPayment)(fakeReq(ids[0], 'someone-else', 'x'), res);
        (0, vitest_1.expect)(res.statusCode).toBe(404);
    });
    (0, vitest_1.it)('400s when the payment is already voided', async () => {
        const { built, ids } = await seed({ total: 200, payments: [100, 100] });
        built.state.payments[ids[0]].isVoided = true;
        const res = fakeRes();
        await (0, supplierPaymentReadController_1.voidSupplierPayment)(fakeReq(ids[0], USER, 'x'), res);
        (0, vitest_1.expect)(res.statusCode).toBe(400);
    });
    (0, vitest_1.it)('uses TRANSFER_IN for a bank-transfer mode payment reversal (opposite of TRANSFER_OUT)', async () => {
        const { built, ids } = await seed({ total: 100, payments: [100] });
        const { state } = built;
        const res = fakeRes();
        await (0, supplierPaymentReadController_1.voidSupplierPayment)(fakeReq(ids[0], USER, 'bank void'), res);
        (0, vitest_1.expect)(res.statusCode).toBe(200);
        const revTxn = Object.values(state.bankTxns).find((t) => t.relatedId === ids[0] && t.type === 'TRANSFER_IN');
        (0, vitest_1.expect)(revTxn.type).toBe('TRANSFER_IN');
    });
    (0, vitest_1.it)('PETTY_CASH void: restores petty cash currentBalance and writes a reversing RETURN pettyCashTransaction', async () => {
        const { built, ids } = await seed({ total: 150, payments: [150], sourceType: 'PETTY_CASH' });
        const { state } = built;
        const balBefore = Number(state.pettyCashes['pc-1'].currentBalance);
        (0, vitest_1.expect)(balBefore).toBeCloseTo(850, 4);
        const res = fakeRes();
        await (0, supplierPaymentReadController_1.voidSupplierPayment)(fakeReq(ids[0], USER, 'petty cash void'), res);
        (0, vitest_1.expect)(res.statusCode).toBe(200);
        (0, vitest_1.expect)(Number(state.pettyCashes['pc-1'].currentBalance)).toBeCloseTo(1000, 4);
        const revTxn = Object.values(state.pettyCashTxns).find((t) => t.relatedType === 'SUPPLIER_PAYMENT' && t.relatedId === ids[0] && t.transactionType === 'RETURN');
        (0, vitest_1.expect)(revTxn).toBeTruthy();
        (0, vitest_1.expect)(revTxn.transactionType).toBe('RETURN');
        (0, vitest_1.expect)(Number(revTxn.amount)).toBeCloseTo(150, 4);
        (0, vitest_1.expect)(Number(revTxn.balanceBefore)).toBeCloseTo(850, 4);
        (0, vitest_1.expect)(Number(revTxn.balanceAfter)).toBeCloseTo(1000, 4);
        (0, vitest_1.expect)(revTxn.pettyCashId).toBe('pc-1');
        (0, vitest_1.expect)(maxAbs(perAccountNet(state.entries, 'SupplierPayment', ids[0]))).toBeCloseTo(0, 4);
        (0, vitest_1.expect)(Object.keys(state.bankTxns).length).toBe(0);
        (0, vitest_1.expect)(Number(state.banks['bank-1'].currentBalance)).toBeCloseTo(2000, 4);
    });
    (0, vitest_1.it)('pending recompute: voiding the sole payment of a fully-paid purchase reverts status to pending', async () => {
        const { built, ids } = await seed({ total: 200, payments: [200] });
        const { state } = built;
        (0, vitest_1.expect)(state.purchases['pur-1'].status).toBe('paid');
        const res = fakeRes();
        await (0, supplierPaymentReadController_1.voidSupplierPayment)(fakeReq(ids[0], USER, 'sole payment void'), res);
        (0, vitest_1.expect)(res.statusCode).toBe(200);
        (0, vitest_1.expect)(state.purchases['pur-1'].status).toBe('pending');
        const body = res.body;
        (0, vitest_1.expect)(body.data.status).toBe('pending');
        (0, vitest_1.expect)(body.data.paid).toBeCloseTo(0, 4);
        (0, vitest_1.expect)(body.data.remaining).toBeCloseTo(200, 4);
    });
    (0, vitest_1.it)('finding 1 refix: void of an EXPLAIN-flow bill payment does NOT move the register (relabeled imported line present)', async () => {
        const built = buildFakePrisma();
        fake.current = built;
        const { state } = built;
        state.paymentModes['pm-bank'] = { id: 'pm-bank', slug: 'bank-transfer', name: 'Bank Transfer' };
        state.banks['bank-1'] = { id: 'bank-1', userId: USER, currencyCode: 'GBP', currentBalance: '2000' };
        state.purchases['pur-1'] = {
            id: 'pur-1', userId: USER, isDeleted: false,
            totalAmount: '100', status: 'paid', purchaseId: 'PUR-EXPLAIN',
        };
        state.payments['spay-x'] = {
            id: 'spay-x', purchaseId: 'pur-1', paidAmount: '100',
            paymentModeId: 'pm-bank', bankId: 'bank-1', sourceType: 'BANK',
            movedBankBalance: false,
            paymentDate: new Date('2026-06-01'), notes: '', createdBy: USER,
            isVoided: false, isDeleted: false, voidedById: null, voidedAt: null, voidReason: null,
        };
        state.bankTxns['btx-imported'] = {
            id: 'btx-imported', bankAccountId: 'bank-1', type: 'WITHDRAWAL',
            amount: '100', relatedType: 'SUPPLIER_PAYMENT', relatedId: 'spay-x',
            postedSourceType: 'SupplierPayment', postedSourceId: 'spay-x',
            explainStatus: 'EXPLAINED', isReconciled: true, isDeleted: false,
        };
        await (0, postingEngine_1.post)(built.prisma, {
            userId: USER, sourceType: 'SupplierPayment', sourceId: 'spay-x', event: 'payment',
            date: new Date('2026-06-01'), currencyCode: 'BASE',
            instructions: [
                { roleKey: 'AP', side: 'debit', amount: '100' },
                { roleKey: 'BANK', side: 'credit', amount: '100' },
            ],
        });
        const res = fakeRes();
        await (0, supplierPaymentReadController_1.voidSupplierPayment)(fakeReq('spay-x', USER, 'explain void'), res);
        (0, vitest_1.expect)(res.statusCode).toBe(200);
        (0, vitest_1.expect)(Number(state.banks['bank-1'].currentBalance)).toBeCloseTo(2000, 4);
        const reversing = Object.values(state.bankTxns).find((t) => t.relatedId === 'spay-x' && t.type === 'TRANSFER_IN');
        (0, vitest_1.expect)(reversing).toBeUndefined();
        (0, vitest_1.expect)(maxAbs(perAccountNet(state.entries, 'SupplierPayment', 'spay-x'))).toBeCloseTo(0, 4);
        (0, vitest_1.expect)(state.payments['spay-x'].isVoided).toBe(true);
    });
});
//# sourceMappingURL=voidSupplierPayment.spec.js.map