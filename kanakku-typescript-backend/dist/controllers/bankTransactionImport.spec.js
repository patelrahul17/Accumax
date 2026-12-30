"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const bankDetailFindFirst = vitest_1.vi.fn(async (_args) => ({
    id: 'acct-1',
    userId: 'tenant-1',
    isDeleted: false,
    currentBalance: 0,
}));
const bankDetailUpdate = vitest_1.vi.fn(async (_args) => ({}));
const paymentModeFindUnique = vitest_1.vi.fn(async (_args) => ({
    id: 'pm-1',
    name: 'Other',
    slug: 'other',
}));
const paymentModeCreate = vitest_1.vi.fn(async (_args) => ({
    id: 'pm-1',
    name: 'Other',
    slug: 'other',
}));
const bankTransactionCreate = vitest_1.vi.fn(async (args) => ({
    id: 'txn-1',
    ...args.data,
}));
vitest_1.vi.mock('../lib/prisma', () => ({
    prisma: {
        bankDetail: {
            findFirst: (args) => bankDetailFindFirst(args),
            update: (args) => bankDetailUpdate(args),
        },
        $transaction: async (fn) => fn({
            paymentMode: {
                findUnique: (args) => paymentModeFindUnique(args),
                create: (args) => paymentModeCreate(args),
            },
            bankTransaction: {
                create: (args) => bankTransactionCreate(args),
            },
            bankDetail: {
                update: (args) => bankDetailUpdate(args),
            },
        }),
    },
}));
vitest_1.vi.mock('../lib/moneyFlow/applyProposal', () => ({
    applyAutoMatch: vitest_1.vi.fn(async () => undefined),
}));
const bankTransactionController_1 = require("./bankTransactionController");
function fakeReq(body = {}, file) {
    return {
        body,
        file,
        tenantId: 'tenant-1',
        user: 'tenant-1',
    };
}
function fakeRes() {
    const res = {
        statusCode: 200,
        body: undefined,
        status(code) {
            this.statusCode = code;
            return this;
        },
        json(payload) {
            this.body = payload;
            return this;
        },
    };
    return res;
}
(0, vitest_1.beforeEach)(() => {
    bankDetailFindFirst.mockClear();
    bankDetailUpdate.mockClear();
    paymentModeFindUnique.mockClear();
    paymentModeCreate.mockClear();
    bankTransactionCreate.mockClear();
});
(0, vitest_1.describe)('importPreview — reference/cheque column capture', () => {
    (0, vitest_1.it)('captures a "reference" column into the preview row', async () => {
        const csv = 'date,description,amount,type,reference\n2026-01-01,Test,100,DEPOSIT,REF123\n';
        const res = fakeRes();
        await (0, bankTransactionController_1.importPreview)(fakeReq({}, { buffer: Buffer.from(csv) }), res);
        (0, vitest_1.expect)(res.statusCode).toBe(200);
        const row = res.body.data.previewRows[0];
        (0, vitest_1.expect)(row.reference).toBe('REF123');
    });
    (0, vitest_1.it)('captures a "cheque_no" column into the preview row', async () => {
        const csv = 'date,description,amount,type,cheque_no\n2026-01-01,Test,100,DEPOSIT, CHQ-99 \n';
        const res = fakeRes();
        await (0, bankTransactionController_1.importPreview)(fakeReq({}, { buffer: Buffer.from(csv) }), res);
        (0, vitest_1.expect)(res.statusCode).toBe(200);
        const row = res.body.data.previewRows[0];
        (0, vitest_1.expect)(row.reference).toBe('CHQ-99');
    });
    (0, vitest_1.it)('defaults reference to empty string when no reference-like column is present', async () => {
        const csv = 'date,description,amount,type\n2026-01-01,Test,100,DEPOSIT\n';
        const res = fakeRes();
        await (0, bankTransactionController_1.importPreview)(fakeReq({}, { buffer: Buffer.from(csv) }), res);
        (0, vitest_1.expect)(res.statusCode).toBe(200);
        const row = res.body.data.previewRows[0];
        (0, vitest_1.expect)(row.reference).toBe('');
    });
});
(0, vitest_1.describe)('importConfirm — referenceNo persisted from preview row', () => {
    (0, vitest_1.it)('writes the parsed reference into BankTransaction.referenceNo', async () => {
        const res = fakeRes();
        await (0, bankTransactionController_1.importConfirm)(fakeReq({
            bankAccountId: 'acct-1',
            rows: [
                {
                    date: '2026-01-01',
                    description: 'Test',
                    amount: 100,
                    type: 'DEPOSIT',
                    reference: 'REF123',
                },
            ],
        }), res);
        (0, vitest_1.expect)(res.statusCode).toBe(201);
        (0, vitest_1.expect)(bankTransactionCreate).toHaveBeenCalledTimes(1);
        const data = bankTransactionCreate.mock.calls[0][0].data;
        (0, vitest_1.expect)(data.referenceNo).toBe('REF123');
    });
    (0, vitest_1.it)('falls back to empty string referenceNo when the row carries no reference', async () => {
        const res = fakeRes();
        await (0, bankTransactionController_1.importConfirm)(fakeReq({
            bankAccountId: 'acct-1',
            rows: [
                {
                    date: '2026-01-01',
                    description: 'Test',
                    amount: 100,
                    type: 'DEPOSIT',
                },
            ],
        }), res);
        (0, vitest_1.expect)(res.statusCode).toBe(201);
        const data = bankTransactionCreate.mock.calls[0][0].data;
        (0, vitest_1.expect)(data.referenceNo).toBe('');
    });
});
//# sourceMappingURL=bankTransactionImport.spec.js.map