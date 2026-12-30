"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const index_1 = require("../ledger/packs/index");
const types_1 = require("./types");
const USER = 'u-explain';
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
function buildFakePrisma(opts) {
    const entries = [];
    let seq = 0;
    const nextId = (p) => `${p}-${++seq}`;
    const roleToId = {};
    for (const [role, code] of Object.entries(pack.roleMap))
        roleToId[role] = code;
    const accounts = {};
    const banks = {};
    const bankTxns = {};
    const categories = {};
    const taxRates = {};
    const expenses = {};
    const fixedAssets = {};
    const paymentModes = {};
    const invoices = {};
    const invoicePayments = {};
    const purchases = {};
    const supplierPayments = {};
    const creditNotes = {};
    const journalEntry = {
        async findFirst(args) {
            const w = args.where ?? {};
            const inc = args.include;
            const found = entries.find((e) => {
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
            void inc;
            return found;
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
            return { ledgerInitialized: true, goLiveDate: opts?.goLiveDate ?? new Date('2000-01-01') };
        },
    };
    const bankDetail = {
        async findUnique(args) { return banks[args.where.id] ?? null; },
    };
    const bankTransaction = {
        async findUnique(args) { return bankTxns[args.where.id] ?? null; },
        async findFirst(args) {
            const w = args.where ?? {};
            return Object.values(bankTxns).find((r) => matchWhere(r, w)) ?? null;
        },
        async update(args) {
            const row = bankTxns[args.where.id];
            Object.assign(row, args.data);
            return row;
        },
    };
    const transactionCategory = {
        async findFirst(args) {
            const w = args.where ?? {};
            return Object.values(categories).find((r) => matchWhere(r, w)) ?? null;
        },
        async findUnique(args) { return categories[args.where.id] ?? null; },
    };
    const taxRate = {
        async findUnique(args) { return taxRates[args.where.id] ?? null; },
        async findFirst(args) {
            const w = args.where ?? {};
            return Object.values(taxRates).find((r) => matchWhere(r, w)) ?? null;
        },
    };
    const expense = {
        async create(args) {
            const id = nextId('exp');
            const row = { id, isDeleted: false, ...args.data };
            expenses[id] = row;
            return row;
        },
        async update(args) {
            const row = expenses[args.where.id];
            Object.assign(row, args.data);
            return row;
        },
        async findUnique(args) { return expenses[args.where.id] ?? null; },
    };
    const account = {
        async findFirst(args) {
            const { userId, code, isDeleted } = args.where;
            return Object.values(accounts).find((a) => a.userId === userId && a.code === code && (a.isDeleted ?? false) === isDeleted) ?? null;
        },
    };
    const paymentMode = {
        async findUnique(args) { return paymentModes[args.where.id] ?? null; },
    };
    const invoice = {
        async findFirst(args) {
            const w = args.where;
            return Object.values(invoices).find((r) => {
                if (w['id'] !== undefined && r['id'] !== w['id'])
                    return false;
                if (w['userId'] !== undefined && r['userId'] !== w['userId'])
                    return false;
                if (w['isDeleted'] !== undefined && r['isDeleted'] !== w['isDeleted'])
                    return false;
                return true;
            }) ?? null;
        },
        async update(args) {
            const row = invoices[args.where.id];
            if (row)
                Object.assign(row, args.data);
            return row ?? null;
        },
    };
    const invoicePayment = {
        async findUnique(args) { return invoicePayments[args.where.id] ?? null; },
        async aggregate(args) {
            const sum = Object.values(invoicePayments)
                .filter((r) => r['invoiceId'] === args.where.invoiceId && r['isVoided'] === args.where.isVoided)
                .reduce((acc, r) => acc + Number(r['amount']), 0);
            return { _sum: { amount: sum } };
        },
        async create(args) {
            const id = nextId('ip');
            const row = { id, isVoided: false, ...args.data };
            invoicePayments[id] = row;
            return { id };
        },
        async update(args) {
            const row = invoicePayments[args.where.id];
            if (row)
                Object.assign(row, args.data);
            return row ?? null;
        },
    };
    const fixedAsset = {
        async findFirst(args) {
            const w = args.where ?? {};
            return Object.values(fixedAssets).find((r) => matchWhere(r, w)) ?? null;
        },
        async findUnique(args) { return fixedAssets[args.where.id] ?? null; },
        async create(args) {
            const id = nextId('fa');
            const row = { id, ...args.data };
            fixedAssets[id] = row;
            return { id };
        },
        async update(args) {
            const row = fixedAssets[args.where.id];
            if (row)
                Object.assign(row, args.data);
            return row;
        },
    };
    const purchase = {
        async findFirst(args) {
            const w = args.where ?? {};
            return Object.values(purchases).find((r) => matchWhere(r, w)) ?? null;
        },
        async update(args) {
            const row = purchases[args.where.id];
            if (row)
                Object.assign(row, args.data);
            return row ?? null;
        },
    };
    const supplierPayment = {
        async findUnique(args) { return supplierPayments[args.where.id] ?? null; },
        async findFirst(args) {
            void args;
            const withPaymentId = Object.values(supplierPayments)
                .filter((r) => r['paymentId'] != null)
                .sort((a, b) => String(b['createdAt'] ?? '').localeCompare(String(a['createdAt'] ?? '')));
            if (withPaymentId.length === 0)
                return null;
            return { paymentId: withPaymentId[0]['paymentId'] };
        },
        async aggregate(args) {
            const sum = Object.values(supplierPayments)
                .filter((r) => r['purchaseId'] === args.where.purchaseId && r['isVoided'] === args.where.isVoided && (r['isDeleted'] ?? false) === args.where.isDeleted)
                .reduce((acc, r) => acc + Number(r['amount']), 0);
            return { _sum: { amount: sum } };
        },
        async create(args) {
            const id = nextId('sp');
            const row = { id, isVoided: false, isDeleted: false, createdAt: new Date().toISOString(), ...args.data };
            supplierPayments[id] = row;
            return { id };
        },
        async update(args) {
            const row = supplierPayments[args.where.id];
            if (row)
                Object.assign(row, args.data);
            return row ?? null;
        },
    };
    const creditNote = {
        async findFirst(args) {
            const w = args.where ?? {};
            return Object.values(creditNotes).find((r) => matchWhere(r, w)) ?? null;
        },
        async findMany(args) {
            const w = args.where ?? {};
            return Object.values(creditNotes).filter((r) => matchWhere(r, w));
        },
        async update(args) {
            const row = creditNotes[args.where.id];
            if (row)
                Object.assign(row, args.data);
            return row ?? null;
        },
    };
    const client = {
        journalEntry, ledgerAccountMapping, accountingPeriod, companySettings,
        bankDetail, bankTransaction, transactionCategory, taxRate, expense, paymentMode, fixedAsset,
        invoice, invoicePayment, account, purchase, supplierPayment, creditNote,
    };
    client.$transaction = async (fn) => fn(client);
    return {
        prisma: client,
        state: { entries, banks, bankTxns, categories, taxRates, expenses, fixedAssets, paymentModes, invoices, invoicePayments, accounts, purchases, supplierPayments, creditNotes },
    };
}
const { fake } = vitest_1.vi.hoisted(() => ({ fake: { current: null } }));
vitest_1.vi.mock('../prisma', () => ({
    get prisma() { return fake.current.prisma; },
}));
const explainPosting_1 = require("./explainPosting");
function seed(opts) {
    const built = buildFakePrisma(opts);
    fake.current = built;
    const { state } = built;
    state.banks['bank-1'] = { id: 'bank-1', userId: USER, currencyCode: 'GBP', currentBalance: '1000' };
    const expenseAccountId = pack.roleMap.PURCHASES;
    state.categories['cat-pay'] = {
        id: 'cat-pay', userId: USER, code: 'OFFICE_COSTS', name: 'Office Costs',
        group: 'ADMIN_EXPENSES', appliesTo: 'MONEY_OUT', accountId: expenseAccountId,
        defaultTaxRateId: null, taxApplicable: true, isSystem: true, status: true, isDeleted: false,
    };
    state.categories['cat-equity'] = {
        id: 'cat-equity', userId: USER, code: 'OWNERS_EQUITY', name: "Owner's Equity",
        group: 'EQUITY', appliesTo: 'MONEY_IN', accountId: pack.roleMap.RETAINED_EARNINGS,
        defaultTaxRateId: null, taxApplicable: false, isSystem: true, status: true, isDeleted: false,
    };
    state.bankTxns['btx-1'] = {
        id: 'btx-1', bankAccountId: 'bank-1', type: 'WITHDRAWAL',
        amount: '120', transactionDate: new Date('2026-06-01'),
        explainStatus: 'UNEXPLAINED', relatedType: 'MANUAL', relatedId: null,
        isReconciled: false, postedSourceType: null, postedSourceId: null,
        categoryId: null, transactionTypeKey: null, taxTreatment: null, taxAmount: null,
        autoPosted: true,
    };
    state.paymentModes['pm-bank'] = { id: 'pm-bank', slug: 'bank_transfer' };
    state.bankTxns['btx-in'] = {
        id: 'btx-in', bankAccountId: 'bank-1', type: 'DEPOSIT',
        amount: '500', transactionDate: new Date('2026-06-02'),
        explainStatus: 'UNEXPLAINED', relatedType: 'MANUAL', relatedId: null,
        isReconciled: false, postedSourceType: null, postedSourceId: null,
        categoryId: null, transactionTypeKey: null, taxTreatment: null, taxAmount: null,
        paymentModeId: 'pm-bank',
    };
    state.invoices['inv-1'] = {
        id: 'inv-1', userId: USER, TotalAmount: '500', status: 'UNPAID', isDeleted: false, exchangeRate: null,
    };
    state.fixedAssets['fa-1'] = {
        id: 'fa-1', userId: USER, name: 'Old server',
        cost: '1000', accumulatedDepreciation: '600', status: 'active', isDeleted: false,
    };
    const fixedAssetAccountId = pack.roleMap.FIXED_ASSET ?? pack.roleMap.PURCHASES;
    state.categories['cat-asset'] = {
        id: 'cat-asset', userId: USER, code: 'FIXED_ASSETS', name: 'Fixed Assets',
        group: 'FIXED_ASSETS', appliesTo: 'MONEY_OUT', accountId: fixedAssetAccountId,
        defaultTaxRateId: null, taxApplicable: false, isSystem: true, status: true, isDeleted: false,
    };
    state.bankTxns['btx-asset'] = {
        id: 'btx-asset', bankAccountId: 'bank-1', type: 'WITHDRAWAL',
        amount: '1200', transactionDate: new Date('2026-06-05'),
        explainStatus: 'UNEXPLAINED', relatedType: 'MANUAL', relatedId: null,
        isReconciled: false, postedSourceType: null, postedSourceId: null,
        categoryId: null, transactionTypeKey: null, taxTreatment: null, taxAmount: null,
        createdAssetId: null,
        remarks: 'New server purchase',
    };
    state.purchases['bill-1'] = {
        id: 'bill-1', userId: USER, totalAmount: '500', paidAmount: '0', balanceAmount: '500',
        status: 'pending', supplierId: null, vendorId: null, billTo: null, isDeleted: false,
    };
    state.bankTxns['btx-bill'] = {
        id: 'btx-bill', bankAccountId: 'bank-1', type: 'WITHDRAWAL',
        amount: '200', transactionDate: new Date('2026-06-10'),
        explainStatus: 'UNEXPLAINED', relatedType: 'MANUAL', relatedId: null,
        isReconciled: false, postedSourceType: null, postedSourceId: null,
        categoryId: null, transactionTypeKey: null, taxTreatment: null, taxAmount: null,
        paymentModeId: 'pm-bank',
    };
    state.creditNotes['cn-1'] = {
        id: 'cn-1', userId: USER, totalAmount: '150', status: 'PENDING', isDeleted: false,
    };
    state.accounts['acct-9200'] = { id: 'acct-9200', userId: USER, code: '9200', accountType: 'LIABILITY' };
    state.accounts['acct-9210'] = { id: 'acct-9210', userId: USER, code: '9210', accountType: 'EQUITY' };
    state.accounts['acct-9220'] = { id: 'acct-9220', userId: USER, code: '9220', accountType: 'EQUITY' };
    state.accounts['acct-9230'] = { id: 'acct-9230', userId: USER, code: '9230', accountType: 'EXPENSE' };
    return built;
}
function netForSource(entries, sourceType, sourceId) {
    return entries
        .filter((e) => e.sourceType === sourceType && e.sourceId === sourceId && !e.isDeleted)
        .reduce((s, e) => {
        const d = e.lines.reduce((a, l) => a + Number(l.debit), 0);
        const c = e.lines.reduce((a, l) => a + Number(l.credit), 0);
        return s + (d - c);
    }, 0);
}
(0, vitest_1.describe)('explainAndPost — payment (generic_category)', () => {
    (0, vitest_1.it)('creates a balanced Expense posting and marks the bank txn EXPLAINED', async () => {
        const { state } = seed();
        const out = await (0, explainPosting_1.explainAndPost)({
            bankTxnId: 'btx-1', userId: USER, transactionTypeKey: 'payment',
            categoryId: 'cat-pay', explainedDescription: 'Stationery',
        });
        (0, vitest_1.expect)(out.bankTxnId).toBe('btx-1');
        (0, vitest_1.expect)(out.expenseId).toBeTruthy();
        const je = state.entries.find((e) => e.sourceType === 'Expense' && e.event === 'recorded');
        (0, vitest_1.expect)(je).toBeTruthy();
        const debits = je.lines.reduce((s, l) => s + Number(l.debit), 0);
        const credits = je.lines.reduce((s, l) => s + Number(l.credit), 0);
        (0, vitest_1.expect)(debits).toBeCloseTo(credits, 4);
        (0, vitest_1.expect)(debits).toBeCloseTo(120, 4);
        const btx = state.bankTxns['btx-1'];
        (0, vitest_1.expect)(btx.explainStatus).toBe('EXPLAINED');
        (0, vitest_1.expect)(btx.postedSourceType).toBe('Expense');
        (0, vitest_1.expect)(btx.postedSourceId).toBe(out.expenseId);
        (0, vitest_1.expect)(btx.isReconciled).toBe(true);
        (0, vitest_1.expect)(btx.categoryId).toBe('cat-pay');
    });
    (0, vitest_1.it)('A2: BANK leg posts to the bank sub-account when BankDetail.accountId is set', async () => {
        const { state } = seed();
        state.banks['bank-1'].accountId = 'bank-sub-acct';
        await (0, explainPosting_1.explainAndPost)({
            bankTxnId: 'btx-1', userId: USER, transactionTypeKey: 'payment',
            categoryId: 'cat-pay', explainedDescription: 'Stationery',
        });
        const je = state.entries.find((e) => e.sourceType === 'Expense' && e.event === 'recorded');
        (0, vitest_1.expect)(je).toBeTruthy();
        const debits = je.lines.reduce((s, l) => s + Number(l.debit), 0);
        const credits = je.lines.reduce((s, l) => s + Number(l.credit), 0);
        (0, vitest_1.expect)(debits).toBeCloseTo(credits, 4);
        const bankRoleId = pack.roleMap.BANK;
        const bankLeg = je.lines.find((l) => Number(l.credit) > 0);
        (0, vitest_1.expect)(bankLeg.accountId).toBe('bank-sub-acct');
        (0, vitest_1.expect)(bankLeg.accountId).not.toBe(bankRoleId);
    });
    (0, vitest_1.it)('A2: null BankDetail.accountId falls back to the shared BANK role (no regression)', async () => {
        const { state } = seed();
        await (0, explainPosting_1.explainAndPost)({
            bankTxnId: 'btx-1', userId: USER, transactionTypeKey: 'payment',
            categoryId: 'cat-pay', explainedDescription: 'Stationery',
        });
        const je = state.entries.find((e) => e.sourceType === 'Expense' && e.event === 'recorded');
        const bankLeg = je.lines.find((l) => Number(l.credit) > 0);
        (0, vitest_1.expect)(bankLeg.accountId).toBe(pack.roleMap.BANK);
    });
    (0, vitest_1.it)('unexplain reverses the posting and resets status to UNEXPLAINED', async () => {
        const { state } = seed();
        const out = await (0, explainPosting_1.explainAndPost)({
            bankTxnId: 'btx-1', userId: USER, transactionTypeKey: 'payment', categoryId: 'cat-pay',
        });
        await (0, explainPosting_1.unexplain)({ bankTxnId: 'btx-1', userId: USER });
        const fwd = state.entries.find((e) => e.sourceType === 'Expense' && e.event.startsWith('recorded') && e.reversedById === null);
        (0, vitest_1.expect)(fwd).toBeTruthy();
        (0, vitest_1.expect)(fwd.isDeleted).toBe(true);
        const liveExp = state.entries.filter((e) => e.sourceType === 'Expense' && !e.isDeleted);
        (0, vitest_1.expect)(liveExp.length).toBe(0);
        (0, vitest_1.expect)(netForSource(state.entries, 'Expense', out.expenseId)).toBeCloseTo(0, 4);
        (0, vitest_1.expect)(state.expenses[out.expenseId].isDeleted).toBe(true);
        const btx = state.bankTxns['btx-1'];
        (0, vitest_1.expect)(btx.explainStatus).toBe('UNEXPLAINED');
        (0, vitest_1.expect)(btx.postedSourceType).toBeNull();
        (0, vitest_1.expect)(btx.postedSourceId).toBeNull();
        (0, vitest_1.expect)(btx.categoryId).toBeNull();
        (0, vitest_1.expect)(btx.isReconciled).toBe(false);
        (0, vitest_1.expect)(btx.autoPosted).toBe(false);
    });
});
(0, vitest_1.describe)('explainAndPost — onPosted hook (approve path: atomic hint capture)', () => {
    (0, vitest_1.it)('runs onPosted inside the same transaction, after the EXPLAINED stamp', async () => {
        const { state } = seed();
        let sawStatus;
        let sawResult;
        const out = await (0, explainPosting_1.explainAndPost)({
            bankTxnId: 'btx-1', userId: USER, transactionTypeKey: 'payment', categoryId: 'cat-pay',
            onPosted: async (tx, result) => {
                sawStatus = state.bankTxns['btx-1'].explainStatus;
                sawResult = result;
                await tx
                    .bankTransaction.update({ where: { id: 'btx-1' }, data: { reconciliationNote: 'hook-ran' } });
            },
        });
        (0, vitest_1.expect)(sawStatus).toBe('EXPLAINED');
        (0, vitest_1.expect)(sawResult?.bankTxnId).toBe('btx-1');
        (0, vitest_1.expect)(sawResult?.expenseId).toBe(out.expenseId);
        (0, vitest_1.expect)(state.bankTxns['btx-1'].reconciliationNote).toBe('hook-ran');
    });
    (0, vitest_1.it)('propagates an onPosted throw so the real $transaction aborts (atomicity)', async () => {
        seed();
        await (0, vitest_1.expect)((0, explainPosting_1.explainAndPost)({
            bankTxnId: 'btx-1', userId: USER, transactionTypeKey: 'payment', categoryId: 'cat-pay',
            onPosted: async () => {
                throw new Error('hint failed');
            },
        })).rejects.toThrow('hint failed');
    });
});
(0, vitest_1.describe)('explainAndPost — validation', () => {
    (0, vitest_1.it)('throws 400 for an unknown transaction type', async () => {
        seed();
        await (0, vitest_1.expect)((0, explainPosting_1.explainAndPost)({ bankTxnId: 'btx-1', userId: USER, transactionTypeKey: 'nope' })).rejects.toThrow();
    });
    (0, vitest_1.it)('throws 404 for a bank txn not owned by the user', async () => {
        seed();
        await (0, vitest_1.expect)((0, explainPosting_1.explainAndPost)({ bankTxnId: 'btx-1', userId: 'someone-else', transactionTypeKey: 'payment', categoryId: 'cat-pay' })).rejects.toThrow();
    });
    (0, vitest_1.it)('throws 400 when a required category is missing', async () => {
        seed();
        await (0, vitest_1.expect)((0, explainPosting_1.explainAndPost)({ bankTxnId: 'btx-1', userId: USER, transactionTypeKey: 'payment' })).rejects.toThrow();
    });
});
(0, vitest_1.describe)('explainAndPost — double-post guard (A2)', () => {
    (0, vitest_1.it)('refuses to re-explain a payment-born txn (relatedType != MANUAL) and posts no second Expense/JE', async () => {
        const { state } = seed();
        state.bankTxns['btx-1'].relatedType = 'INVOICE_PAYMENT';
        state.bankTxns['btx-1'].relatedId = 'ip-existing';
        state.bankTxns['btx-1'].explainStatus = 'EXPLAINED';
        const entriesBefore = state.entries.length;
        const expensesBefore = Object.keys(state.expenses).length;
        await (0, vitest_1.expect)((0, explainPosting_1.explainAndPost)({
            bankTxnId: 'btx-1', userId: USER, transactionTypeKey: 'payment', categoryId: 'cat-pay',
        })).rejects.toMatchObject({ status: 409 });
        (0, vitest_1.expect)(state.entries.length).toBe(entriesBefore);
        (0, vitest_1.expect)(Object.keys(state.expenses).length).toBe(expensesBefore);
        (0, vitest_1.expect)(state.bankTxns['btx-1'].relatedType).toBe('INVOICE_PAYMENT');
        (0, vitest_1.expect)(state.bankTxns['btx-1'].postedSourceType).toBeNull();
    });
    (0, vitest_1.it)('idempotently flips a legacy payment-born UNEXPLAINED txn to EXPLAINED before refusing', async () => {
        const { state } = seed();
        state.bankTxns['btx-1'].relatedType = 'SUPPLIER_PAYMENT';
        state.bankTxns['btx-1'].relatedId = 'sp-existing';
        state.bankTxns['btx-1'].explainStatus = 'UNEXPLAINED';
        await (0, vitest_1.expect)((0, explainPosting_1.explainAndPost)({
            bankTxnId: 'btx-1', userId: USER, transactionTypeKey: 'payment', categoryId: 'cat-pay',
        })).rejects.toMatchObject({ status: 409 });
        (0, vitest_1.expect)(state.bankTxns['btx-1'].explainStatus).toBe('EXPLAINED');
        (0, vitest_1.expect)(state.bankTxns['btx-1'].isReconciled).toBe(false);
    });
});
(0, vitest_1.describe)('explainAndPost — BankTxnExplain round-trip (owner_funds)', () => {
    (0, vitest_1.it)('explains to a balanced JE (BankTxnExplain/explained) and unexplain reverses it to zero', async () => {
        const { state } = seed();
        await (0, explainPosting_1.explainAndPost)({
            bankTxnId: 'btx-in', userId: USER, transactionTypeKey: 'owner_loan_in',
            categoryId: 'cat-equity',
        });
        const je = state.entries.find((e) => e.sourceType === 'BankTxnExplain' && e.sourceId === 'btx-in' && e.event === 'explained');
        (0, vitest_1.expect)(je).toBeTruthy();
        const debits = je.lines.reduce((s, l) => s + Number(l.debit), 0);
        const credits = je.lines.reduce((s, l) => s + Number(l.credit), 0);
        (0, vitest_1.expect)(debits).toBeCloseTo(credits, 4);
        (0, vitest_1.expect)(debits).toBeCloseTo(500, 4);
        await (0, explainPosting_1.unexplain)({ bankTxnId: 'btx-in', userId: USER });
        (0, vitest_1.expect)(je.isDeleted).toBe(true);
        (0, vitest_1.expect)(je.event).toContain('voided');
        const liveJe = state.entries.find((e) => e.sourceType === 'BankTxnExplain' && e.sourceId === 'btx-in' && e.event === 'explained' && !e.isDeleted);
        (0, vitest_1.expect)(liveJe).toBeFalsy();
        (0, vitest_1.expect)(netForSource(state.entries, 'BankTxnExplain', 'btx-in')).toBeCloseTo(0, 4);
        const btx = state.bankTxns['btx-in'];
        (0, vitest_1.expect)(btx.explainStatus).toBe('UNEXPLAINED');
        (0, vitest_1.expect)(btx.postedSourceType).toBeNull();
        (0, vitest_1.expect)(btx.postedSourceId).toBeNull();
    });
    (0, vitest_1.it)('re-explain after unexplain posts a FRESH live forward JE (no-op bug guard)', async () => {
        const { state } = seed();
        await (0, explainPosting_1.explainAndPost)({
            bankTxnId: 'btx-in', userId: USER, transactionTypeKey: 'owner_loan_in',
            categoryId: 'cat-equity',
        });
        await (0, explainPosting_1.unexplain)({ bankTxnId: 'btx-in', userId: USER });
        (0, vitest_1.expect)(netForSource(state.entries, 'BankTxnExplain', 'btx-in')).toBeCloseTo(0, 4);
        await (0, explainPosting_1.explainAndPost)({
            bankTxnId: 'btx-in', userId: USER, transactionTypeKey: 'owner_loan_in',
            categoryId: 'cat-equity',
        });
        const liveFwd = state.entries.filter((e) => e.sourceType === 'BankTxnExplain' && e.sourceId === 'btx-in' && e.event === 'explained' && !e.isDeleted);
        (0, vitest_1.expect)(liveFwd.length).toBe(1);
        const debits = liveFwd[0].lines.reduce((s, l) => s + Number(l.debit), 0);
        const credits = liveFwd[0].lines.reduce((s, l) => s + Number(l.credit), 0);
        (0, vitest_1.expect)(debits).toBeCloseTo(500, 4);
        (0, vitest_1.expect)(credits).toBeCloseTo(500, 4);
        const voided = state.entries.filter((e) => e.sourceType === 'BankTxnExplain' && e.sourceId === 'btx-in' && e.isDeleted);
        (0, vitest_1.expect)(voided.length).toBe(1);
        (0, vitest_1.expect)(state.bankTxns['btx-in'].explainStatus).toBe('EXPLAINED');
    });
});
(0, vitest_1.describe)('explainAndPost — invoice_link round-trip (guards Critical 1)', () => {
    (0, vitest_1.it)('posts an InvoicePayment (event payment) and unexplain reverses the SAME event to zero', async () => {
        const { state } = seed();
        await (0, explainPosting_1.explainAndPost)({
            bankTxnId: 'btx-in', userId: USER, transactionTypeKey: 'invoice_receipt',
            invoiceId: 'inv-1',
        });
        const payments = Object.values(state.invoicePayments);
        (0, vitest_1.expect)(payments.length).toBe(1);
        const invoicePaymentId = payments[0].id;
        const je = state.entries.find((e) => e.sourceType === 'InvoicePayment' && e.sourceId === invoicePaymentId && e.event === 'payment');
        (0, vitest_1.expect)(je).toBeTruthy();
        (0, vitest_1.expect)(state.bankTxns['btx-in'].postedSourceType).toBe('InvoicePayment');
        (0, vitest_1.expect)(state.bankTxns['btx-in'].postedSourceId).toBe(invoicePaymentId);
        await (0, explainPosting_1.unexplain)({ bankTxnId: 'btx-in', userId: USER });
        (0, vitest_1.expect)(je.isDeleted).toBe(true);
        const liveInv = state.entries.find((e) => e.sourceType === 'InvoicePayment' && e.sourceId === invoicePaymentId && e.event === 'payment' && !e.isDeleted);
        (0, vitest_1.expect)(liveInv).toBeFalsy();
        (0, vitest_1.expect)(netForSource(state.entries, 'InvoicePayment', invoicePaymentId)).toBeCloseTo(0, 4);
        (0, vitest_1.expect)(state.invoicePayments[invoicePaymentId].isVoided).toBe(true);
        (0, vitest_1.expect)(state.invoices['inv-1'].status).toBe('UNPAID');
        (0, vitest_1.expect)(state.bankTxns['btx-in'].explainStatus).toBe('UNEXPLAINED');
    });
    (0, vitest_1.it)('re-explain after unexplain posts a FRESH live InvoicePayment JE (no-op bug guard)', async () => {
        const { state } = seed();
        await (0, explainPosting_1.explainAndPost)({
            bankTxnId: 'btx-in', userId: USER, transactionTypeKey: 'invoice_receipt', invoiceId: 'inv-1',
        });
        const firstPayments = Object.values(state.invoicePayments);
        const firstPaymentId = firstPayments[0].id;
        await (0, explainPosting_1.unexplain)({ bankTxnId: 'btx-in', userId: USER });
        (0, vitest_1.expect)(netForSource(state.entries, 'InvoicePayment', firstPaymentId)).toBeCloseTo(0, 4);
        (0, vitest_1.expect)(state.invoices['inv-1'].status).toBe('UNPAID');
        await (0, explainPosting_1.explainAndPost)({
            bankTxnId: 'btx-in', userId: USER, transactionTypeKey: 'invoice_receipt', invoiceId: 'inv-1',
        });
        const allPayments = Object.values(state.invoicePayments);
        (0, vitest_1.expect)(allPayments.length).toBe(2);
        const secondPayment = allPayments.find((p) => p.id !== firstPaymentId);
        const secondPaymentId = secondPayment.id;
        (0, vitest_1.expect)(secondPayment.isVoided).toBe(false);
        const liveFwd = state.entries.filter((e) => e.sourceType === 'InvoicePayment' && e.sourceId === secondPaymentId && e.event === 'payment' && !e.isDeleted);
        (0, vitest_1.expect)(liveFwd.length).toBe(1);
        const debits = liveFwd[0].lines.reduce((s, l) => s + Number(l.debit), 0);
        (0, vitest_1.expect)(debits).toBeCloseTo(500, 4);
        (0, vitest_1.expect)(state.bankTxns['btx-in'].explainStatus).toBe('EXPLAINED');
        (0, vitest_1.expect)(state.invoices['inv-1'].status).toBe('PAID');
    });
});
(0, vitest_1.describe)('explainAndPost — invoice_receipt AR sub-ledger tie (GAP 1 fix)', () => {
    (0, vitest_1.it)('creates an InvoicePayment row and marks invoice PAID on full-amount explain', async () => {
        const { state } = seed();
        await (0, explainPosting_1.explainAndPost)({
            bankTxnId: 'btx-in', userId: USER, transactionTypeKey: 'invoice_receipt',
            invoiceId: 'inv-1',
        });
        const payments = Object.values(state.invoicePayments);
        (0, vitest_1.expect)(payments.length).toBe(1);
        (0, vitest_1.expect)(Number(payments[0].amount)).toBeCloseTo(500, 4);
        (0, vitest_1.expect)(payments[0].isVoided).toBe(false);
        (0, vitest_1.expect)(state.invoices['inv-1'].status).toBe('PAID');
        const invoicePaymentId = payments[0].id;
        const je = state.entries.find((e) => e.sourceType === 'InvoicePayment' && e.sourceId === invoicePaymentId && e.event === 'payment');
        (0, vitest_1.expect)(je).toBeTruthy();
        const debits = je.lines.reduce((s, l) => s + Number(l.debit), 0);
        const credits = je.lines.reduce((s, l) => s + Number(l.credit), 0);
        (0, vitest_1.expect)(debits).toBeCloseTo(credits, 4);
        (0, vitest_1.expect)(debits).toBeCloseTo(500, 4);
        const arAccountId = pack.roleMap.AR;
        const arCredit = je.lines.filter((l) => l.accountId === arAccountId).reduce((s, l) => s + Number(l.credit), 0);
        (0, vitest_1.expect)(arCredit).toBeCloseTo(500, 4);
        (0, vitest_1.expect)(state.bankTxns['btx-in'].postedSourceId).toBe(invoicePaymentId);
        (0, vitest_1.expect)(state.bankTxns['btx-in'].postedSourceType).toBe('InvoicePayment');
    });
    (0, vitest_1.it)('finding 1 refix: explain-flow receipt leaves movedBankBalance FALSE, relabels the imported line, and never moves currentBalance', async () => {
        const { state } = seed();
        const balBefore = state.banks['bank-1'].currentBalance;
        await (0, explainPosting_1.explainAndPost)({
            bankTxnId: 'btx-in', userId: USER, transactionTypeKey: 'invoice_receipt',
            invoiceId: 'inv-1',
        });
        const payment = Object.values(state.invoicePayments)[0];
        const paymentId = payment.id;
        (0, vitest_1.expect)(payment.movedBankBalance ?? false).toBe(false);
        (0, vitest_1.expect)(state.bankTxns['btx-in'].relatedType).toBe('INVOICE_PAYMENT');
        (0, vitest_1.expect)(state.bankTxns['btx-in'].relatedId).toBe(paymentId);
        (0, vitest_1.expect)(state.bankTxns['btx-in'].postedSourceType).toBe('InvoicePayment');
        (0, vitest_1.expect)(state.banks['bank-1'].currentBalance).toBe(balBefore);
    });
    (0, vitest_1.it)('marks invoice PARTIALLY_PAID when explain amount < total', async () => {
        const { state } = seed();
        state.bankTxns['btx-partial'] = {
            id: 'btx-partial', bankAccountId: 'bank-1', type: 'DEPOSIT',
            amount: '200', transactionDate: new Date('2026-06-01'),
            explainStatus: 'UNEXPLAINED', relatedType: 'MANUAL', relatedId: null,
            isReconciled: false, postedSourceType: null, postedSourceId: null,
            categoryId: null, transactionTypeKey: null, taxTreatment: null, taxAmount: null,
            paymentModeId: 'pm-bank',
        };
        await (0, explainPosting_1.explainAndPost)({
            bankTxnId: 'btx-partial', userId: USER, transactionTypeKey: 'invoice_receipt',
            invoiceId: 'inv-1',
        });
        (0, vitest_1.expect)(state.invoices['inv-1'].status).toBe('PARTIALLY_PAID');
        const payments = Object.values(state.invoicePayments);
        (0, vitest_1.expect)(payments.length).toBe(1);
        (0, vitest_1.expect)(Number(payments[0].amount)).toBeCloseTo(200, 4);
    });
    (0, vitest_1.it)('rejects overpayment with a clear error', async () => {
        const { state } = seed();
        state.bankTxns['btx-over'] = {
            id: 'btx-over', bankAccountId: 'bank-1', type: 'DEPOSIT',
            amount: '600', transactionDate: new Date('2026-06-01'),
            explainStatus: 'UNEXPLAINED', relatedType: 'MANUAL', relatedId: null,
            isReconciled: false, postedSourceType: null, postedSourceId: null,
            categoryId: null, transactionTypeKey: null, taxTreatment: null, taxAmount: null,
            paymentModeId: 'pm-bank',
        };
        await (0, vitest_1.expect)((0, explainPosting_1.explainAndPost)({
            bankTxnId: 'btx-over', userId: USER, transactionTypeKey: 'invoice_receipt',
            invoiceId: 'inv-1',
        })).rejects.toMatchObject({ status: 400, message: vitest_1.expect.stringContaining('exceeds') });
        (0, vitest_1.expect)(Object.values(state.invoicePayments).length).toBe(0);
        (0, vitest_1.expect)(state.invoices['inv-1'].status).toBe('UNPAID');
    });
    (0, vitest_1.it)('unexplain voids the InvoicePayment and resets invoice status to UNPAID', async () => {
        const { state } = seed();
        await (0, explainPosting_1.explainAndPost)({
            bankTxnId: 'btx-in', userId: USER, transactionTypeKey: 'invoice_receipt',
            invoiceId: 'inv-1',
        });
        const payments = Object.values(state.invoicePayments);
        (0, vitest_1.expect)(payments.length).toBe(1);
        const invoicePaymentId = payments[0].id;
        (0, vitest_1.expect)(state.invoices['inv-1'].status).toBe('PAID');
        await (0, explainPosting_1.unexplain)({ bankTxnId: 'btx-in', userId: USER });
        (0, vitest_1.expect)(state.invoicePayments[invoicePaymentId].isVoided).toBe(true);
        (0, vitest_1.expect)(state.invoices['inv-1'].status).toBe('UNPAID');
        (0, vitest_1.expect)(netForSource(state.entries, 'InvoicePayment', invoicePaymentId)).toBeCloseTo(0, 4);
        const btx = state.bankTxns['btx-in'];
        (0, vitest_1.expect)(btx.explainStatus).toBe('UNEXPLAINED');
        (0, vitest_1.expect)(btx.postedSourceType).toBeNull();
        (0, vitest_1.expect)(btx.postedSourceId).toBeNull();
    });
});
(0, vitest_1.describe)('explainAndPost — bill_link round-trip (guards Critical 1)', () => {
    (0, vitest_1.it)('posts a SupplierPayment (event payment) keyed to SP id, and unexplain reverses the SAME event to zero', async () => {
        const { state } = seed();
        await (0, explainPosting_1.explainAndPost)({
            bankTxnId: 'btx-bill', userId: USER, transactionTypeKey: 'bill_payment',
            billId: 'bill-1',
        });
        const sp = Object.values(state.supplierPayments).find((s) => s['purchaseId'] === 'bill-1');
        (0, vitest_1.expect)(sp).toBeTruthy();
        const supplierPaymentId = sp.id;
        const je = state.entries.find((e) => e.sourceType === 'SupplierPayment' && e.sourceId === supplierPaymentId && e.event === 'payment');
        (0, vitest_1.expect)(je).toBeTruthy();
        (0, vitest_1.expect)(state.bankTxns['btx-bill'].postedSourceType).toBe('SupplierPayment');
        (0, vitest_1.expect)(state.bankTxns['btx-bill'].postedSourceId).toBe(supplierPaymentId);
        await (0, explainPosting_1.unexplain)({ bankTxnId: 'btx-bill', userId: USER });
        (0, vitest_1.expect)(je.isDeleted).toBe(true);
        const liveSup = state.entries.find((e) => e.sourceType === 'SupplierPayment' && e.sourceId === supplierPaymentId && e.event === 'payment' && !e.isDeleted);
        (0, vitest_1.expect)(liveSup).toBeFalsy();
        (0, vitest_1.expect)(netForSource(state.entries, 'SupplierPayment', supplierPaymentId)).toBeCloseTo(0, 4);
        (0, vitest_1.expect)(sp['isVoided']).toBe(true);
        (0, vitest_1.expect)(state.bankTxns['btx-bill'].explainStatus).toBe('UNEXPLAINED');
    });
    (0, vitest_1.it)('finding 1 refix: explain-flow bill payment leaves movedBankBalance FALSE, relabels the imported line, and never moves currentBalance', async () => {
        const { state } = seed();
        const balBefore = state.banks['bank-1'].currentBalance;
        await (0, explainPosting_1.explainAndPost)({
            bankTxnId: 'btx-bill', userId: USER, transactionTypeKey: 'bill_payment',
            billId: 'bill-1',
        });
        const sp = Object.values(state.supplierPayments).find((s) => s['purchaseId'] === 'bill-1');
        (0, vitest_1.expect)(sp['sourceType']).toBe('BANK');
        (0, vitest_1.expect)(sp['movedBankBalance'] ?? false).toBe(false);
        (0, vitest_1.expect)(state.bankTxns['btx-bill'].relatedType).toBe('SUPPLIER_PAYMENT');
        (0, vitest_1.expect)(state.bankTxns['btx-bill'].relatedId).toBe(sp['id']);
        (0, vitest_1.expect)(state.bankTxns['btx-bill'].postedSourceType).toBe('SupplierPayment');
        (0, vitest_1.expect)(state.banks['bank-1'].currentBalance).toBe(balBefore);
    });
});
(0, vitest_1.describe)('resolveTax — explicit unknown taxRateId', () => {
    (0, vitest_1.it)('throws 400 instead of silently posting zero tax', async () => {
        seed();
        await (0, vitest_1.expect)((0, explainPosting_1.explainAndPost)({
            bankTxnId: 'btx-1', userId: USER, transactionTypeKey: 'payment',
            categoryId: 'cat-pay', taxTreatment: 'no-such-rate',
        })).rejects.toThrow(/Tax rate not found/);
    });
});
(0, vitest_1.describe)('explainAndPost — hp_payment (generic_category, MONEY_OUT)', () => {
    (0, vitest_1.it)('creates a balanced Expense posting via generic_category and marks the bank txn EXPLAINED', async () => {
        const { state } = seed();
        const out = await (0, explainPosting_1.explainAndPost)({
            bankTxnId: 'btx-1', userId: USER, transactionTypeKey: 'hp_payment',
            categoryId: 'cat-pay', explainedDescription: 'HP agreement quarterly payment',
        });
        (0, vitest_1.expect)(out.bankTxnId).toBe('btx-1');
        (0, vitest_1.expect)(out.expenseId).toBeTruthy();
        const je = state.entries.find((e) => e.sourceType === 'Expense' && e.event === 'recorded');
        (0, vitest_1.expect)(je).toBeTruthy();
        const debits = je.lines.reduce((s, l) => s + Number(l.debit), 0);
        const credits = je.lines.reduce((s, l) => s + Number(l.credit), 0);
        (0, vitest_1.expect)(debits).toBeCloseTo(credits, 4);
        (0, vitest_1.expect)(debits).toBeCloseTo(120, 4);
        const btx = state.bankTxns['btx-1'];
        (0, vitest_1.expect)(btx.explainStatus).toBe('EXPLAINED');
        (0, vitest_1.expect)(btx.transactionTypeKey).toBe('hp_payment');
        (0, vitest_1.expect)(btx.postedSourceType).toBe('Expense');
        (0, vitest_1.expect)(btx.isReconciled).toBe(true);
    });
    (0, vitest_1.it)('unexplain reverses the hp_payment posting to zero', async () => {
        const { state } = seed();
        const out = await (0, explainPosting_1.explainAndPost)({
            bankTxnId: 'btx-1', userId: USER, transactionTypeKey: 'hp_payment', categoryId: 'cat-pay',
        });
        await (0, explainPosting_1.unexplain)({ bankTxnId: 'btx-1', userId: USER });
        const fwd = state.entries.find((e) => e.sourceType === 'Expense' && e.reversedById === null);
        (0, vitest_1.expect)(fwd).toBeTruthy();
        (0, vitest_1.expect)(fwd.isDeleted).toBe(true);
        (0, vitest_1.expect)(netForSource(state.entries, 'Expense', out.expenseId)).toBeCloseTo(0, 4);
        (0, vitest_1.expect)(state.bankTxns['btx-1'].explainStatus).toBe('UNEXPLAINED');
    });
});
(0, vitest_1.describe)('explainAndPost — capital_asset_disposal (asset_disposal, MONEY_IN)', () => {
    (0, vitest_1.it)('posts a balanced disposal entry and marks the asset disposed', async () => {
        const { state } = seed();
        await (0, explainPosting_1.explainAndPost)({
            bankTxnId: 'btx-in', userId: USER, transactionTypeKey: 'capital_asset_disposal',
            assetId: 'fa-1',
        });
        const je = state.entries.find((e) => e.sourceType === 'FixedAssetDisposal' && e.sourceId === 'fa-1' && e.event === 'disposal');
        (0, vitest_1.expect)(je).toBeTruthy();
        const debits = je.lines.reduce((s, l) => s + Number(l.debit), 0);
        const credits = je.lines.reduce((s, l) => s + Number(l.credit), 0);
        (0, vitest_1.expect)(debits).toBeCloseTo(credits, 4);
        (0, vitest_1.expect)(debits).toBeCloseTo(1100, 4);
        (0, vitest_1.expect)(credits).toBeCloseTo(1100, 4);
        (0, vitest_1.expect)(state.fixedAssets['fa-1'].status).toBe('disposed');
        (0, vitest_1.expect)(String(state.fixedAssets['fa-1'].disposalProceeds)).toBe('500');
        const btx = state.bankTxns['btx-in'];
        (0, vitest_1.expect)(btx.explainStatus).toBe('EXPLAINED');
        (0, vitest_1.expect)(btx.transactionTypeKey).toBe('capital_asset_disposal');
        (0, vitest_1.expect)(btx.postedSourceType).toBe('FixedAssetDisposal');
        (0, vitest_1.expect)(btx.postedSourceId).toBe('fa-1');
        (0, vitest_1.expect)(btx.isReconciled).toBe(true);
    });
    (0, vitest_1.it)('unexplain reverses the disposal to zero and reactivates the asset', async () => {
        const { state } = seed();
        await (0, explainPosting_1.explainAndPost)({
            bankTxnId: 'btx-in', userId: USER, transactionTypeKey: 'capital_asset_disposal',
            assetId: 'fa-1',
        });
        const je = state.entries.find((e) => e.sourceType === 'FixedAssetDisposal' && e.sourceId === 'fa-1' && e.event === 'disposal');
        (0, vitest_1.expect)(je).toBeTruthy();
        await (0, explainPosting_1.unexplain)({ bankTxnId: 'btx-in', userId: USER });
        (0, vitest_1.expect)(je.isDeleted).toBe(true);
        (0, vitest_1.expect)(netForSource(state.entries, 'FixedAssetDisposal', 'fa-1')).toBeCloseTo(0, 4);
        (0, vitest_1.expect)(state.fixedAssets['fa-1'].status).toBe('active');
        (0, vitest_1.expect)(state.fixedAssets['fa-1'].disposalDate == null).toBe(true);
        (0, vitest_1.expect)(state.fixedAssets['fa-1'].disposalProceeds == null).toBe(true);
        const btx = state.bankTxns['btx-in'];
        (0, vitest_1.expect)(btx.explainStatus).toBe('UNEXPLAINED');
        (0, vitest_1.expect)(btx.postedSourceType).toBeNull();
        (0, vitest_1.expect)(btx.postedSourceId).toBeNull();
    });
    (0, vitest_1.it)('throws when assetId is missing (no silent income fallback)', async () => {
        seed();
        await (0, vitest_1.expect)((0, explainPosting_1.explainAndPost)({ bankTxnId: 'btx-in', userId: USER, transactionTypeKey: 'capital_asset_disposal' })).rejects.toThrow();
    });
    (0, vitest_1.it)('rejects disposing an already-disposed asset', async () => {
        const { state } = seed();
        state.fixedAssets['fa-1'].status = 'disposed';
        await (0, vitest_1.expect)((0, explainPosting_1.explainAndPost)({ bankTxnId: 'btx-in', userId: USER, transactionTypeKey: 'capital_asset_disposal', assetId: 'fa-1' })).rejects.toThrow();
    });
    (0, vitest_1.it)('unexplain restores fully_depreciated status for a written-down asset', async () => {
        const { state } = seed();
        state.fixedAssets['fa-fd'] = {
            id: 'fa-fd', userId: USER, name: 'Written-down rig',
            cost: '1000', accumulatedDepreciation: '1000', salvageValue: '0',
            status: 'fully_depreciated', isDeleted: false,
        };
        await (0, explainPosting_1.explainAndPost)({
            bankTxnId: 'btx-in', userId: USER, transactionTypeKey: 'capital_asset_disposal',
            assetId: 'fa-fd',
        });
        (0, vitest_1.expect)(state.fixedAssets['fa-fd'].status).toBe('disposed');
        await (0, explainPosting_1.unexplain)({ bankTxnId: 'btx-in', userId: USER });
        (0, vitest_1.expect)(state.fixedAssets['fa-fd'].status).toBe('fully_depreciated');
        (0, vitest_1.expect)(state.fixedAssets['fa-fd'].disposalDate == null).toBe(true);
        (0, vitest_1.expect)(state.fixedAssets['fa-fd'].disposalProceeds == null).toBe(true);
    });
});
(0, vitest_1.describe)('explainAndPost — post-gate date-floor and reconciliation defence', () => {
    (0, vitest_1.it)('posts a JE and sets isReconciled=true when txn is at midnight on the go-live day (daytime goLiveDate)', async () => {
        const goLive = new Date('2026-06-23T09:59:48Z');
        const { state } = seed({ goLiveDate: goLive });
        state.bankTxns['btx-1'].transactionDate = new Date('2026-06-23T00:00:00Z');
        await (0, explainPosting_1.explainAndPost)({
            bankTxnId: 'btx-1', userId: USER, transactionTypeKey: 'payment',
            categoryId: 'cat-pay', explainedDescription: 'Same-day go-live txn',
        });
        const je = state.entries.find((e) => e.sourceType === 'Expense' && e.event === 'recorded');
        (0, vitest_1.expect)(je).toBeTruthy();
        const btx = state.bankTxns['btx-1'];
        (0, vitest_1.expect)(btx.explainStatus).toBe('EXPLAINED');
        (0, vitest_1.expect)(btx.isReconciled).toBe(true);
        (0, vitest_1.expect)(btx.postedSourceType).toBe('Expense');
        (0, vitest_1.expect)(btx.postedSourceId).toBeTruthy();
    });
    (0, vitest_1.it)('does NOT post a JE and leaves isReconciled=false for a pre-go-live txn', async () => {
        const goLive = new Date('2026-06-23T09:59:48Z');
        const { state } = seed({ goLiveDate: goLive });
        state.bankTxns['btx-1'].transactionDate = new Date('2026-06-22T00:00:00Z');
        await (0, explainPosting_1.explainAndPost)({
            bankTxnId: 'btx-1', userId: USER, transactionTypeKey: 'payment',
            categoryId: 'cat-pay', explainedDescription: 'Pre-go-live txn',
        });
        const je = state.entries.find((e) => e.sourceType === 'Expense' && e.event === 'recorded');
        (0, vitest_1.expect)(je).toBeFalsy();
        const btx = state.bankTxns['btx-1'];
        (0, vitest_1.expect)(btx.explainStatus).toBe('EXPLAINED');
        (0, vitest_1.expect)(btx.isReconciled).toBe(false);
        (0, vitest_1.expect)(btx.postedSourceType).toBeNull();
        (0, vitest_1.expect)(btx.postedSourceId).toBeNull();
    });
});
(0, vitest_1.describe)('explainAndPost — pre-go-live invoice_receipt linkage retention', () => {
    (0, vitest_1.it)('pre-go-live invoice_receipt: creates InvoicePayment + linkage with NO JE, and unexplain still reverses it', async () => {
        const { state } = seed({ goLiveDate: new Date('2026-07-01T00:00:00Z') });
        await (0, explainPosting_1.explainAndPost)({
            bankTxnId: 'btx-in', userId: USER, transactionTypeKey: 'invoice_receipt',
            invoiceId: 'inv-1',
        });
        const payments = Object.values(state.invoicePayments);
        (0, vitest_1.expect)(payments.length).toBe(1);
        const invoicePaymentId = payments[0].id;
        (0, vitest_1.expect)(state.invoices['inv-1'].status).toBe('PAID');
        const je = state.entries.find((e) => e.sourceType === 'InvoicePayment' && e.sourceId === invoicePaymentId && e.event === 'payment');
        (0, vitest_1.expect)(je).toBeFalsy();
        const btx = state.bankTxns['btx-in'];
        (0, vitest_1.expect)(btx.explainStatus).toBe('EXPLAINED');
        (0, vitest_1.expect)(btx.isReconciled).toBe(false);
        (0, vitest_1.expect)(btx.postedSourceType).toBe('InvoicePayment');
        (0, vitest_1.expect)(btx.postedSourceId).toBe(invoicePaymentId);
        await (0, explainPosting_1.unexplain)({ bankTxnId: 'btx-in', userId: USER });
        (0, vitest_1.expect)(state.invoicePayments[invoicePaymentId].isVoided).toBe(true);
        (0, vitest_1.expect)(state.invoices['inv-1'].status).toBe('UNPAID');
        (0, vitest_1.expect)(state.bankTxns['btx-in'].postedSourceType).toBeNull();
        (0, vitest_1.expect)(state.bankTxns['btx-in'].postedSourceId).toBeNull();
    });
});
(0, vitest_1.describe)('explainAndPost — user payment reason routing (GAP 2)', () => {
    (0, vitest_1.it)('money_paid_to_user: dividend routes to 9220 EQUITY (Dr 9220 / Cr BANK), balanced', async () => {
        const { state } = seed();
        await (0, explainPosting_1.explainAndPost)({
            bankTxnId: 'btx-1', userId: USER, transactionTypeKey: 'money_paid_to_user',
            payToUserId: 'user-x', reason: 'dividend',
        });
        const je = state.entries.find((e) => e.sourceType === 'BankTxnExplain' && e.sourceId === 'btx-1' && e.event === 'explained');
        (0, vitest_1.expect)(je).toBeTruthy();
        const debits = je.lines.reduce((s, l) => s + Number(l.debit), 0);
        const credits = je.lines.reduce((s, l) => s + Number(l.credit), 0);
        (0, vitest_1.expect)(debits).toBeCloseTo(credits, 4);
        (0, vitest_1.expect)(debits).toBeCloseTo(120, 4);
        const debitLine = je.lines.find((l) => Number(l.debit) > 0);
        (0, vitest_1.expect)(debitLine?.accountId).toBe('acct-9220');
        (0, vitest_1.expect)(state.bankTxns['btx-1'].userPaymentReason).toBe('dividend');
        (0, vitest_1.expect)(state.bankTxns['btx-1'].explainStatus).toBe('EXPLAINED');
    });
    (0, vitest_1.it)('money_paid_to_user: net_salary routes to 9230 EXPENSE (Dr 9230 / Cr BANK)', async () => {
        const { state } = seed();
        await (0, explainPosting_1.explainAndPost)({
            bankTxnId: 'btx-1', userId: USER, transactionTypeKey: 'money_paid_to_user',
            payToUserId: 'user-x', reason: 'net_salary',
        });
        const je = state.entries.find((e) => e.sourceType === 'BankTxnExplain' && e.sourceId === 'btx-1' && e.event === 'explained');
        (0, vitest_1.expect)(je).toBeTruthy();
        const debitLine = je.lines.find((l) => Number(l.debit) > 0);
        (0, vitest_1.expect)(debitLine?.accountId).toBe('acct-9230');
        (0, vitest_1.expect)(state.bankTxns['btx-1'].userPaymentReason).toBe('net_salary');
    });
    (0, vitest_1.it)('money_paid_to_user: director_loan_repayment routes to 9200 LIABILITY', async () => {
        const { state } = seed();
        await (0, explainPosting_1.explainAndPost)({
            bankTxnId: 'btx-1', userId: USER, transactionTypeKey: 'money_paid_to_user',
            payToUserId: 'user-x', reason: 'director_loan_repayment',
        });
        const je = state.entries.find((e) => e.sourceType === 'BankTxnExplain' && e.sourceId === 'btx-1' && e.event === 'explained');
        (0, vitest_1.expect)(je).toBeTruthy();
        const debitLine = je.lines.find((l) => Number(l.debit) > 0);
        (0, vitest_1.expect)(debitLine?.accountId).toBe('acct-9200');
        (0, vitest_1.expect)(state.bankTxns['btx-1'].userPaymentReason).toBe('director_loan_repayment');
    });
    (0, vitest_1.it)('money_received_from_user: director_loan routes to 9200 LIABILITY (Dr BANK / Cr 9200)', async () => {
        const { state } = seed();
        await (0, explainPosting_1.explainAndPost)({
            bankTxnId: 'btx-in', userId: USER, transactionTypeKey: 'money_received_from_user',
            payToUserId: 'user-x', reason: 'director_loan',
        });
        const je = state.entries.find((e) => e.sourceType === 'BankTxnExplain' && e.sourceId === 'btx-in' && e.event === 'explained');
        (0, vitest_1.expect)(je).toBeTruthy();
        const debits = je.lines.reduce((s, l) => s + Number(l.debit), 0);
        const credits = je.lines.reduce((s, l) => s + Number(l.credit), 0);
        (0, vitest_1.expect)(debits).toBeCloseTo(credits, 4);
        (0, vitest_1.expect)(debits).toBeCloseTo(500, 4);
        const creditLine = je.lines.find((l) => Number(l.credit) > 0);
        (0, vitest_1.expect)(creditLine?.accountId).toBe('acct-9200');
        (0, vitest_1.expect)(state.bankTxns['btx-in'].userPaymentReason).toBe('director_loan');
    });
    (0, vitest_1.it)('money_received_from_user: share_capital_introduced routes to 9210 EQUITY', async () => {
        const { state } = seed();
        await (0, explainPosting_1.explainAndPost)({
            bankTxnId: 'btx-in', userId: USER, transactionTypeKey: 'money_received_from_user',
            payToUserId: 'user-x', reason: 'share_capital_introduced',
        });
        const je = state.entries.find((e) => e.sourceType === 'BankTxnExplain' && e.sourceId === 'btx-in' && e.event === 'explained');
        (0, vitest_1.expect)(je).toBeTruthy();
        const creditLine = je.lines.find((l) => Number(l.credit) > 0);
        (0, vitest_1.expect)(creditLine?.accountId).toBe('acct-9210');
        (0, vitest_1.expect)(state.bankTxns['btx-in'].userPaymentReason).toBe('share_capital_introduced');
    });
    (0, vitest_1.it)('money_paid_to_user: missing payToUserId throws 400', async () => {
        seed();
        await (0, vitest_1.expect)((0, explainPosting_1.explainAndPost)({
            bankTxnId: 'btx-1', userId: USER, transactionTypeKey: 'money_paid_to_user',
            reason: 'dividend',
        })).rejects.toMatchObject({ status: 400 });
    });
    (0, vitest_1.it)('money_paid_to_user: missing reason throws 400', async () => {
        seed();
        await (0, vitest_1.expect)((0, explainPosting_1.explainAndPost)({
            bankTxnId: 'btx-1', userId: USER, transactionTypeKey: 'money_paid_to_user',
            payToUserId: 'user-x',
        })).rejects.toMatchObject({ status: 400 });
    });
    (0, vitest_1.it)('money_paid_to_user: invalid reason throws 400', async () => {
        seed();
        await (0, vitest_1.expect)((0, explainPosting_1.explainAndPost)({
            bankTxnId: 'btx-1', userId: USER, transactionTypeKey: 'money_paid_to_user',
            payToUserId: 'user-x', reason: 'not_a_valid_reason',
        })).rejects.toMatchObject({ status: 400, message: vitest_1.expect.stringContaining('Invalid reason') });
    });
    (0, vitest_1.it)('money_paid_to_user unexplain reverses dividend to zero and clears userPaymentReason', async () => {
        const { state } = seed();
        await (0, explainPosting_1.explainAndPost)({
            bankTxnId: 'btx-1', userId: USER, transactionTypeKey: 'money_paid_to_user',
            payToUserId: 'user-x', reason: 'dividend',
        });
        (0, vitest_1.expect)(state.bankTxns['btx-1'].userPaymentReason).toBe('dividend');
        await (0, explainPosting_1.unexplain)({ bankTxnId: 'btx-1', userId: USER });
        const je = state.entries.find((e) => e.sourceType === 'BankTxnExplain' && e.sourceId === 'btx-1');
        (0, vitest_1.expect)(je.isDeleted).toBe(true);
        (0, vitest_1.expect)(netForSource(state.entries, 'BankTxnExplain', 'btx-1')).toBeCloseTo(0, 4);
        (0, vitest_1.expect)(state.bankTxns['btx-1'].explainStatus).toBe('UNEXPLAINED');
        (0, vitest_1.expect)(state.bankTxns['btx-1'].userPaymentReason).toBeNull();
    });
    (0, vitest_1.it)('money_paid_to_user: a SOFT-DELETED target account is NOT resolved (throws 400)', async () => {
        const { state } = seed();
        state.accounts['acct-9220'].isDeleted = true;
        await (0, vitest_1.expect)((0, explainPosting_1.explainAndPost)({
            bankTxnId: 'btx-1', userId: USER, transactionTypeKey: 'money_paid_to_user',
            payToUserId: 'user-x', reason: 'dividend',
        })).rejects.toMatchObject({ status: 400 });
        const je = state.entries.find((e) => e.sourceType === 'BankTxnExplain' && e.sourceId === 'btx-1' && !e.isDeleted);
        (0, vitest_1.expect)(je).toBeFalsy();
    });
    (0, vitest_1.it)('USER_PAYMENT_REASONS locks the full reason→accountCode mapping (snapshot)', () => {
        (0, vitest_1.expect)(types_1.USER_PAYMENT_REASONS.money_received_from_user).toHaveLength(3);
        (0, vitest_1.expect)(types_1.USER_PAYMENT_REASONS.money_paid_to_user).toHaveLength(6);
        const inMap = Object.fromEntries(types_1.USER_PAYMENT_REASONS.money_received_from_user.map((r) => [r.key, r.accountCode]));
        (0, vitest_1.expect)(inMap).toEqual({
            director_loan: '9200',
            unpaid_shares: '9210',
            share_capital_introduced: '9210',
        });
        const outMap = Object.fromEntries(types_1.USER_PAYMENT_REASONS.money_paid_to_user.map((r) => [r.key, r.accountCode]));
        (0, vitest_1.expect)(outMap).toEqual({
            director_loan_repayment: '9200',
            net_salary: '9230',
            dividend: '9220',
            benefit_in_kind: '9230',
            expense_payment: '9250',
            payroll_settlement: '9260',
        });
    });
});
(0, vitest_1.describe)('explainAndPost — bill_payment ties to bill (GAP 3)', () => {
    (0, vitest_1.it)('creates SupplierPayment, updates purchase paidAmount/status, posts balanced Dr AP / Cr Bank', async () => {
        const { state } = seed();
        const out = await (0, explainPosting_1.explainAndPost)({
            bankTxnId: 'btx-bill', userId: USER, transactionTypeKey: 'bill_payment',
            billId: 'bill-1',
        });
        (0, vitest_1.expect)(out.bankTxnId).toBe('btx-bill');
        const sp = Object.values(state.supplierPayments).find((s) => s['purchaseId'] === 'bill-1');
        (0, vitest_1.expect)(sp).toBeTruthy();
        (0, vitest_1.expect)(Number(sp['amount'])).toBeCloseTo(200, 4);
        (0, vitest_1.expect)(sp['isVoided']).toBe(false);
        const supplierPaymentId = sp.id;
        const je = state.entries.find((e) => e.sourceType === 'SupplierPayment' && e.sourceId === supplierPaymentId && e.event === 'payment');
        (0, vitest_1.expect)(je).toBeTruthy();
        const debits = je.lines.reduce((s, l) => s + Number(l.debit), 0);
        const credits = je.lines.reduce((s, l) => s + Number(l.credit), 0);
        (0, vitest_1.expect)(debits).toBeCloseTo(credits, 4);
        (0, vitest_1.expect)(debits).toBeCloseTo(200, 4);
        const apRole = pack.roleMap.AP;
        const apLines = je.lines.filter((l) => l.accountId === apRole);
        const apDebit = apLines.reduce((s, l) => s + Number(l.debit), 0);
        (0, vitest_1.expect)(apDebit).toBeCloseTo(200, 4);
        const purchase = state.purchases['bill-1'];
        (0, vitest_1.expect)(Number(purchase['paidAmount'])).toBeCloseTo(200, 4);
        (0, vitest_1.expect)(Number(purchase['balanceAmount'])).toBeCloseTo(300, 4);
        (0, vitest_1.expect)(purchase['status']).toBe('partially_paid');
        const btx = state.bankTxns['btx-bill'];
        (0, vitest_1.expect)(btx.explainStatus).toBe('EXPLAINED');
        (0, vitest_1.expect)(btx.postedSourceType).toBe('SupplierPayment');
        (0, vitest_1.expect)(btx.postedSourceId).toBe(supplierPaymentId);
        (0, vitest_1.expect)(btx.isReconciled).toBe(true);
    });
    (0, vitest_1.it)('rejects overpayment (amount > remaining balance)', async () => {
        const { state } = seed();
        state.supplierPayments['sp-existing'] = {
            id: 'sp-existing', purchaseId: 'bill-1', amount: '400',
            isVoided: false, isDeleted: false,
        };
        state.purchases['bill-1'].paidAmount = '400';
        state.purchases['bill-1'].balanceAmount = '100';
        await (0, vitest_1.expect)((0, explainPosting_1.explainAndPost)({
            bankTxnId: 'btx-bill', userId: USER, transactionTypeKey: 'bill_payment',
            billId: 'bill-1',
        })).rejects.toThrow(/exceeds.*balance/i);
    });
    (0, vitest_1.it)('unexplain voids SupplierPayment + GL + reverts purchase status', async () => {
        const { state } = seed();
        await (0, explainPosting_1.explainAndPost)({
            bankTxnId: 'btx-bill', userId: USER, transactionTypeKey: 'bill_payment',
            billId: 'bill-1',
        });
        const sp = Object.values(state.supplierPayments).find((s) => s['purchaseId'] === 'bill-1');
        (0, vitest_1.expect)(sp).toBeTruthy();
        const supplierPaymentId = sp.id;
        await (0, explainPosting_1.unexplain)({ bankTxnId: 'btx-bill', userId: USER });
        const je = state.entries.find((e) => e.sourceType === 'SupplierPayment' && e.sourceId === supplierPaymentId && e.isDeleted);
        (0, vitest_1.expect)(je).toBeTruthy();
        (0, vitest_1.expect)(je.isDeleted).toBe(true);
        (0, vitest_1.expect)(netForSource(state.entries, 'SupplierPayment', supplierPaymentId)).toBeCloseTo(0, 4);
        (0, vitest_1.expect)(sp['isVoided']).toBe(true);
        (0, vitest_1.expect)(sp['voidReason']).toBe('Unexplained from bank transaction');
        const purchase = state.purchases['bill-1'];
        (0, vitest_1.expect)(Number(purchase['paidAmount'])).toBeCloseTo(0, 4);
        (0, vitest_1.expect)(purchase['status']).toBe('pending');
        const btx = state.bankTxns['btx-bill'];
        (0, vitest_1.expect)(btx.explainStatus).toBe('UNEXPLAINED');
        (0, vitest_1.expect)(btx.postedSourceType).toBeNull();
        (0, vitest_1.expect)(btx.postedSourceId).toBeNull();
    });
    (0, vitest_1.it)('legacy purchase (supplierId=null, vendorId set): SupplierPayment.supplierId resolves to null — no FK violation', async () => {
        const { state } = seed();
        state.purchases['bill-legacy'] = {
            id: 'bill-legacy', userId: USER, totalAmount: '300', paidAmount: '0', balanceAmount: '300',
            status: 'pending',
            supplierId: null,
            vendorId: 'user-v1',
            billTo: null,
            isDeleted: false,
        };
        state.bankTxns['btx-legacy'] = {
            id: 'btx-legacy', bankAccountId: 'bank-1', type: 'WITHDRAWAL',
            amount: '100', transactionDate: new Date('2026-06-12'),
            explainStatus: 'UNEXPLAINED', relatedType: 'MANUAL', relatedId: null,
            isReconciled: false, postedSourceType: null, postedSourceId: null,
            categoryId: null, transactionTypeKey: null, taxTreatment: null, taxAmount: null,
            paymentModeId: 'pm-bank',
        };
        const out = await (0, explainPosting_1.explainAndPost)({
            bankTxnId: 'btx-legacy', userId: USER, transactionTypeKey: 'bill_payment',
            billId: 'bill-legacy',
        });
        (0, vitest_1.expect)(out.bankTxnId).toBe('btx-legacy');
        const sp = Object.values(state.supplierPayments).find((s) => s['purchaseId'] === 'bill-legacy');
        (0, vitest_1.expect)(sp).toBeTruthy();
        (0, vitest_1.expect)(sp['supplierId']).toBeNull();
        (0, vitest_1.expect)(typeof sp['paymentId']).toBe('string');
        (0, vitest_1.expect)(sp['paymentId'].startsWith('PAY-')).toBe(true);
        (0, vitest_1.expect)(Number(state.purchases['bill-legacy']['paidAmount'])).toBeCloseTo(100, 4);
        (0, vitest_1.expect)(state.purchases['bill-legacy']['status']).toBe('partially_paid');
        (0, vitest_1.expect)(state.bankTxns['btx-legacy'].explainStatus).toBe('EXPLAINED');
    });
    (0, vitest_1.it)('pre-go-live: creates SupplierPayment + retains linkage but posts NO JE; unexplain still voids SP + recomputes', async () => {
        const { state } = seed({ goLiveDate: new Date('2099-01-01') });
        await (0, explainPosting_1.explainAndPost)({
            bankTxnId: 'btx-bill', userId: USER, transactionTypeKey: 'bill_payment',
            billId: 'bill-1',
        });
        const sp = Object.values(state.supplierPayments).find((s) => s['purchaseId'] === 'bill-1');
        (0, vitest_1.expect)(sp).toBeTruthy();
        (0, vitest_1.expect)(Number(sp['amount'])).toBeCloseTo(200, 4);
        const spId = sp.id;
        const je = state.entries.find((e) => e.sourceType === 'SupplierPayment' && e.sourceId === spId && e.event === 'payment');
        (0, vitest_1.expect)(je).toBeFalsy();
        const btx = state.bankTxns['btx-bill'];
        (0, vitest_1.expect)(btx.explainStatus).toBe('EXPLAINED');
        (0, vitest_1.expect)(btx.postedSourceType).toBe('SupplierPayment');
        (0, vitest_1.expect)(btx.postedSourceId).toBe(spId);
        (0, vitest_1.expect)(btx.isReconciled).toBe(false);
        (0, vitest_1.expect)(Number(state.purchases['bill-1']['paidAmount'])).toBeCloseTo(200, 4);
        (0, vitest_1.expect)(state.purchases['bill-1']['status']).toBe('partially_paid');
        await (0, explainPosting_1.unexplain)({ bankTxnId: 'btx-bill', userId: USER });
        (0, vitest_1.expect)(sp['isVoided']).toBe(true);
        (0, vitest_1.expect)(Number(state.purchases['bill-1']['paidAmount'])).toBeCloseTo(0, 4);
        (0, vitest_1.expect)(state.purchases['bill-1']['status']).toBe('pending');
        const btx2 = state.bankTxns['btx-bill'];
        (0, vitest_1.expect)(btx2.explainStatus).toBe('UNEXPLAINED');
        (0, vitest_1.expect)(btx2.postedSourceType).toBeNull();
        (0, vitest_1.expect)(btx2.postedSourceId).toBeNull();
    });
});
(0, vitest_1.describe)('explainAndPost — credit_note_refund routes to AR not expense (GAP 3)', () => {
    (0, vitest_1.it)('posts Dr AR / Cr Bank (NOT an expense account), balanced', async () => {
        const { state } = seed();
        state.bankTxns['btx-cnr'] = {
            id: 'btx-cnr', bankAccountId: 'bank-1', type: 'WITHDRAWAL',
            amount: '150', transactionDate: new Date('2026-06-15'),
            explainStatus: 'UNEXPLAINED', relatedType: 'MANUAL', relatedId: null,
            isReconciled: false, postedSourceType: null, postedSourceId: null,
            categoryId: null, transactionTypeKey: null, taxTreatment: null, taxAmount: null,
        };
        await (0, explainPosting_1.explainAndPost)({
            bankTxnId: 'btx-cnr', userId: USER, transactionTypeKey: 'credit_note_refund',
            creditNoteId: 'cn-1',
        });
        const je = state.entries.find((e) => e.sourceType === 'CreditNote' && e.sourceId === 'cn-1' && e.event === 'refund');
        (0, vitest_1.expect)(je).toBeTruthy();
        const debits = je.lines.reduce((s, l) => s + Number(l.debit), 0);
        const credits = je.lines.reduce((s, l) => s + Number(l.credit), 0);
        (0, vitest_1.expect)(debits).toBeCloseTo(credits, 4);
        (0, vitest_1.expect)(debits).toBeCloseTo(150, 4);
        const arAccountId = pack.roleMap.AR;
        const arLines = je.lines.filter((l) => l.accountId === arAccountId);
        (0, vitest_1.expect)(arLines.length).toBeGreaterThan(0);
        const arDebit = arLines.reduce((s, l) => s + Number(l.debit), 0);
        (0, vitest_1.expect)(arDebit).toBeCloseTo(150, 4);
        (0, vitest_1.expect)(Object.keys(state.expenses).length).toBe(0);
        const btx = state.bankTxns['btx-cnr'];
        (0, vitest_1.expect)(btx.explainStatus).toBe('EXPLAINED');
        (0, vitest_1.expect)(btx.postedSourceType).toBe('CreditNote');
        (0, vitest_1.expect)(btx.postedSourceId).toBe('cn-1');
    });
    (0, vitest_1.it)('unexplain reverses the credit_note_refund posting', async () => {
        const { state } = seed();
        state.bankTxns['btx-cnr'] = {
            id: 'btx-cnr', bankAccountId: 'bank-1', type: 'WITHDRAWAL',
            amount: '150', transactionDate: new Date('2026-06-15'),
            explainStatus: 'UNEXPLAINED', relatedType: 'MANUAL', relatedId: null,
            isReconciled: false, postedSourceType: null, postedSourceId: null,
            categoryId: null, transactionTypeKey: null, taxTreatment: null, taxAmount: null,
        };
        await (0, explainPosting_1.explainAndPost)({
            bankTxnId: 'btx-cnr', userId: USER, transactionTypeKey: 'credit_note_refund',
            creditNoteId: 'cn-1',
        });
        await (0, explainPosting_1.unexplain)({ bankTxnId: 'btx-cnr', userId: USER });
        (0, vitest_1.expect)(netForSource(state.entries, 'CreditNote', 'cn-1')).toBeCloseTo(0, 4);
        const btx = state.bankTxns['btx-cnr'];
        (0, vitest_1.expect)(btx.explainStatus).toBe('UNEXPLAINED');
        (0, vitest_1.expect)(btx.postedSourceType).toBeNull();
    });
});
(0, vitest_1.describe)('explainAndPost — capital_asset creates FixedAsset register row (GAP 4)', () => {
    (0, vitest_1.it)('posts balanced GL (Dr asset-account / Cr Bank) AND creates FixedAsset with correct cost/life/method', async () => {
        const { state } = seed();
        await (0, explainPosting_1.explainAndPost)({
            bankTxnId: 'btx-asset', userId: USER, transactionTypeKey: 'capital_asset',
            categoryId: 'cat-asset',
            depreciationMethod: 'STRAIGHT_LINE',
            assetLifeMonths: 60,
            explainedDescription: 'New server',
        });
        const je = state.entries.find((e) => e.sourceType === 'BankTxnExplain' && e.sourceId === 'btx-asset' && e.event === 'explained');
        (0, vitest_1.expect)(je).toBeTruthy();
        const debits = je.lines.reduce((s, l) => s + Number(l.debit), 0);
        const credits = je.lines.reduce((s, l) => s + Number(l.credit), 0);
        (0, vitest_1.expect)(debits).toBeCloseTo(credits, 4);
        (0, vitest_1.expect)(debits).toBeCloseTo(1200, 4);
        const allAssets = Object.values(state.fixedAssets).filter((a) => a['userId'] === USER && a['status'] === 'active' && !a['isDeleted']);
        const newAssets = allAssets.filter((a) => Number(a['cost']) === 1200);
        (0, vitest_1.expect)(newAssets.length).toBe(1);
        const fa = newAssets[0];
        (0, vitest_1.expect)(Number(fa['cost'])).toBeCloseTo(1200, 4);
        (0, vitest_1.expect)(fa['usefulLifeMonths']).toBe(60);
        (0, vitest_1.expect)(fa['method']).toBe('STRAIGHT_LINE');
        (0, vitest_1.expect)(fa['acquisitionDate']).toEqual(new Date('2026-06-05'));
        (0, vitest_1.expect)(fa['status']).toBe('active');
        (0, vitest_1.expect)(fa['name']).toBe('New server');
        const btx = state.bankTxns['btx-asset'];
        (0, vitest_1.expect)(btx.explainStatus).toBe('EXPLAINED');
        (0, vitest_1.expect)(btx.transactionTypeKey).toBe('capital_asset');
        (0, vitest_1.expect)(btx.isReconciled).toBe(true);
        (0, vitest_1.expect)(btx.createdAssetId).toBe(fa['id']);
    });
    (0, vitest_1.it)('with VAT: cost = net (ex-VAT), not gross', async () => {
        const { state } = seed();
        state.taxRates['tr-vat'] = { id: 'tr-vat', name: 'VAT 20%', taxKind: 'INCLUSIVE', rate: '20' };
        state.categories['cat-asset'].taxApplicable = true;
        state.categories['cat-asset'].defaultTaxRateId = 'tr-vat';
        await (0, explainPosting_1.explainAndPost)({
            bankTxnId: 'btx-asset', userId: USER, transactionTypeKey: 'capital_asset',
            categoryId: 'cat-asset',
            depreciationMethod: 'REDUCING_BALANCE',
            assetLifeMonths: 36,
            explainedDescription: 'Taxed server',
        });
        const btx = state.bankTxns['btx-asset'];
        (0, vitest_1.expect)(Number(btx.taxAmount)).toBeCloseTo(200, 2);
        const je = state.entries.find((e) => e.sourceType === 'BankTxnExplain' && e.sourceId === 'btx-asset' && e.event === 'explained');
        (0, vitest_1.expect)(je).toBeTruthy();
        const debits = je.lines.reduce((s, l) => s + Number(l.debit), 0);
        const credits = je.lines.reduce((s, l) => s + Number(l.credit), 0);
        (0, vitest_1.expect)(debits).toBeCloseTo(credits, 4);
        (0, vitest_1.expect)(debits).toBeCloseTo(1200, 2);
        const btx2 = state.bankTxns['btx-asset'];
        const createdId = btx2.createdAssetId;
        (0, vitest_1.expect)(createdId).toBeTruthy();
        const fa = state.fixedAssets[createdId];
        (0, vitest_1.expect)(fa).toBeTruthy();
        (0, vitest_1.expect)(Number(fa['cost'])).toBeCloseTo(1000, 2);
        (0, vitest_1.expect)(fa['method']).toBe('REDUCING_BALANCE');
        (0, vitest_1.expect)(fa['usefulLifeMonths']).toBe(36);
    });
    (0, vitest_1.it)('missing assetLifeMonths defaults to 60 (5 years)', async () => {
        const { state } = seed();
        await (0, explainPosting_1.explainAndPost)({
            bankTxnId: 'btx-asset', userId: USER, transactionTypeKey: 'capital_asset',
            categoryId: 'cat-asset',
        });
        const fa = Object.values(state.fixedAssets).find((a) => a['userId'] === USER && Number(a['cost']) === 1200);
        (0, vitest_1.expect)(fa).toBeTruthy();
        (0, vitest_1.expect)(fa['usefulLifeMonths']).toBe(60);
        (0, vitest_1.expect)(fa['method']).toBe('STRAIGHT_LINE');
    });
    (0, vitest_1.it)('NONE depreciation method: creates asset with method NONE (will not depreciate)', async () => {
        const { state } = seed();
        await (0, explainPosting_1.explainAndPost)({
            bankTxnId: 'btx-asset', userId: USER, transactionTypeKey: 'capital_asset',
            categoryId: 'cat-asset',
            depreciationMethod: 'NONE',
            assetLifeMonths: 120,
        });
        const fa = Object.values(state.fixedAssets).find((a) => a['userId'] === USER && Number(a['cost']) === 1200);
        (0, vitest_1.expect)(fa).toBeTruthy();
        (0, vitest_1.expect)(fa['method']).toBe('NONE');
    });
    (0, vitest_1.it)('unexplain (no depreciation): voids JE AND soft-deletes the FixedAsset', async () => {
        const { state } = seed();
        await (0, explainPosting_1.explainAndPost)({
            bankTxnId: 'btx-asset', userId: USER, transactionTypeKey: 'capital_asset',
            categoryId: 'cat-asset',
            depreciationMethod: 'STRAIGHT_LINE',
            assetLifeMonths: 60,
            explainedDescription: 'New server',
        });
        const btx = state.bankTxns['btx-asset'];
        const assetId = btx.createdAssetId;
        (0, vitest_1.expect)(assetId).toBeTruthy();
        await (0, explainPosting_1.unexplain)({ bankTxnId: 'btx-asset', userId: USER });
        const je = state.entries.find((e) => e.sourceType === 'BankTxnExplain' && e.sourceId === 'btx-asset');
        (0, vitest_1.expect)(je).toBeTruthy();
        (0, vitest_1.expect)(je.isDeleted).toBe(true);
        (0, vitest_1.expect)(netForSource(state.entries, 'BankTxnExplain', 'btx-asset')).toBeCloseTo(0, 4);
        const fa = state.fixedAssets[assetId];
        (0, vitest_1.expect)(fa).toBeTruthy();
        (0, vitest_1.expect)(fa['isDeleted']).toBe(true);
        (0, vitest_1.expect)(btx.explainStatus).toBe('UNEXPLAINED');
        (0, vitest_1.expect)(btx.createdAssetId).toBeNull();
        (0, vitest_1.expect)(btx.postedSourceType).toBeNull();
        (0, vitest_1.expect)(btx.isReconciled).toBe(false);
    });
    (0, vitest_1.it)('unexplain after depreciation: throws 409 and leaves asset intact', async () => {
        const { state } = seed();
        await (0, explainPosting_1.explainAndPost)({
            bankTxnId: 'btx-asset', userId: USER, transactionTypeKey: 'capital_asset',
            categoryId: 'cat-asset',
            depreciationMethod: 'STRAIGHT_LINE',
            assetLifeMonths: 60,
        });
        const btx = state.bankTxns['btx-asset'];
        const assetId = btx.createdAssetId;
        (0, vitest_1.expect)(assetId).toBeTruthy();
        state.fixedAssets[assetId].accumulatedDepreciation = '20';
        await (0, vitest_1.expect)((0, explainPosting_1.unexplain)({ bankTxnId: 'btx-asset', userId: USER })).rejects.toMatchObject({ status: 409, message: vitest_1.expect.stringContaining('depreciation') });
        (0, vitest_1.expect)(state.fixedAssets[assetId].isDeleted).toBeFalsy();
        (0, vitest_1.expect)(btx.explainStatus).toBe('EXPLAINED');
    });
    (0, vitest_1.it)('pre-go-live: creates FixedAsset register row but no GL JE; unexplain still soft-deletes asset', async () => {
        const { state } = seed({ goLiveDate: new Date('2099-01-01') });
        await (0, explainPosting_1.explainAndPost)({
            bankTxnId: 'btx-asset', userId: USER, transactionTypeKey: 'capital_asset',
            categoryId: 'cat-asset',
            depreciationMethod: 'STRAIGHT_LINE',
            assetLifeMonths: 60,
        });
        const je = state.entries.find((e) => e.sourceType === 'BankTxnExplain' && e.sourceId === 'btx-asset');
        (0, vitest_1.expect)(je).toBeFalsy();
        const fa = Object.values(state.fixedAssets).find((a) => a['userId'] === USER && Number(a['cost']) === 1200);
        (0, vitest_1.expect)(fa).toBeTruthy();
        const assetId = fa['id'];
        const btx = state.bankTxns['btx-asset'];
        (0, vitest_1.expect)(btx.explainStatus).toBe('EXPLAINED');
        (0, vitest_1.expect)(btx.isReconciled).toBe(false);
        (0, vitest_1.expect)(btx.createdAssetId).toBe(assetId);
        await (0, explainPosting_1.unexplain)({ bankTxnId: 'btx-asset', userId: USER });
        (0, vitest_1.expect)(state.fixedAssets[assetId]['isDeleted']).toBe(true);
        (0, vitest_1.expect)(btx.createdAssetId).toBeNull();
        (0, vitest_1.expect)(btx.explainStatus).toBe('UNEXPLAINED');
    });
});
//# sourceMappingURL=explainPosting.spec.js.map