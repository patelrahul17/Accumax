"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const findFirst = vitest_1.vi.fn(async (_args) => null);
const update = vitest_1.vi.fn(async (args) => ({ id: 'txn-1', ...args.data }));
vitest_1.vi.mock('../lib/prisma', () => ({
    prisma: {
        bankTransaction: {
            findFirst: (args) => findFirst(args),
            update: (args) => update(args),
        },
    },
}));
const bankTransactionController_1 = require("./bankTransactionController");
function fakeReq(params, body = {}) {
    return { params, body, tenantId: 'tenant-1', user: 'tenant-1' };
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
    findFirst.mockReset();
    update.mockClear();
});
(0, vitest_1.describe)('link — payment exclusivity', () => {
    (0, vitest_1.it)('rejects linking a payment already reconciled to another bank txn', async () => {
        findFirst.mockImplementation(async (args) => {
            const { where } = args;
            if (typeof where.id === 'string') {
                return { id: 'txn-1', relatedType: 'MANUAL', relatedId: null };
            }
            return { id: 'txn-OTHER' };
        });
        const res = fakeRes();
        await (0, bankTransactionController_1.link)(fakeReq({ id: 'txn-1' }, { relatedType: 'INVOICE_PAYMENT', relatedId: 'pay-1' }), res);
        (0, vitest_1.expect)(res.statusCode).toBe(409);
        (0, vitest_1.expect)(update).not.toHaveBeenCalled();
    });
    (0, vitest_1.it)('links when the payment is not yet reconciled anywhere', async () => {
        findFirst.mockImplementation(async (args) => {
            const { where } = args;
            if (typeof where.id === 'string') {
                return { id: 'txn-1', relatedType: 'MANUAL', relatedId: null };
            }
            return null;
        });
        const res = fakeRes();
        await (0, bankTransactionController_1.link)(fakeReq({ id: 'txn-1' }, { relatedType: 'INVOICE_PAYMENT', relatedId: 'pay-1' }), res);
        (0, vitest_1.expect)(res.statusCode).toBe(200);
        (0, vitest_1.expect)(update).toHaveBeenCalledTimes(1);
        const data = update.mock.calls[0][0].data;
        (0, vitest_1.expect)(data.relatedType).toBe('INVOICE_PAYMENT');
        (0, vitest_1.expect)(data.isReconciled).toBe(true);
    });
});
(0, vitest_1.describe)('link — payment-born guard', () => {
    (0, vitest_1.it)('rejects linking a txn already EXPLAINED/posted (postedSourceType set, relatedType still MANUAL)', async () => {
        findFirst.mockImplementation(async (args) => {
            const { where } = args;
            if (typeof where.id === 'string') {
                return {
                    id: 'txn-1',
                    relatedType: 'MANUAL',
                    relatedId: null,
                    explainStatus: 'EXPLAINED',
                    postedSourceType: 'Expense',
                };
            }
            return null;
        });
        const res = fakeRes();
        await (0, bankTransactionController_1.link)(fakeReq({ id: 'txn-1' }, { relatedType: 'INVOICE_PAYMENT', relatedId: 'pay-1' }), res);
        (0, vitest_1.expect)(res.statusCode).toBe(409);
        (0, vitest_1.expect)(update).not.toHaveBeenCalled();
    });
    (0, vitest_1.it)('cannot be used to create a stuck mis-link: rejected by link, and unlink still refuses it', async () => {
        const explainedManualTxn = {
            id: 'txn-1',
            relatedType: 'MANUAL',
            relatedId: null,
            explainStatus: 'EXPLAINED',
            postedSourceType: 'Expense',
        };
        findFirst.mockImplementation(async (args) => {
            const { where } = args;
            if (typeof where.id === 'string')
                return explainedManualTxn;
            return null;
        });
        const linkRes = fakeRes();
        await (0, bankTransactionController_1.link)(fakeReq({ id: 'txn-1' }, { relatedType: 'INVOICE_PAYMENT', relatedId: 'pay-1' }), linkRes);
        (0, vitest_1.expect)(linkRes.statusCode).toBe(409);
        const unlinkRes = fakeRes();
        await (0, bankTransactionController_1.unlink)(fakeReq({ id: 'txn-1' }), unlinkRes);
        (0, vitest_1.expect)(unlinkRes.statusCode).toBe(409);
        (0, vitest_1.expect)(update).not.toHaveBeenCalled();
    });
    (0, vitest_1.it)('still links a genuinely MANUAL, unexplained, unlinked txn (legitimate flow not over-blocked)', async () => {
        findFirst.mockImplementation(async (args) => {
            const { where } = args;
            if (typeof where.id === 'string') {
                return {
                    id: 'txn-1',
                    relatedType: 'MANUAL',
                    relatedId: null,
                    explainStatus: 'UNEXPLAINED',
                    postedSourceType: null,
                };
            }
            return null;
        });
        const res = fakeRes();
        await (0, bankTransactionController_1.link)(fakeReq({ id: 'txn-1' }, { relatedType: 'INVOICE_PAYMENT', relatedId: 'pay-1' }), res);
        (0, vitest_1.expect)(res.statusCode).toBe(200);
        (0, vitest_1.expect)(update).toHaveBeenCalledTimes(1);
        const data = update.mock.calls[0][0].data;
        (0, vitest_1.expect)(data.relatedType).toBe('INVOICE_PAYMENT');
        (0, vitest_1.expect)(data.isReconciled).toBe(true);
    });
});
(0, vitest_1.describe)('unlink — protects payment-born linkage', () => {
    (0, vitest_1.it)('refuses to unlink a payment-born / EXPLAINED txn (no MANUAL rewrite)', async () => {
        findFirst.mockResolvedValue({
            id: 'txn-1',
            relatedType: 'INVOICE_PAYMENT',
            relatedId: 'pay-1',
            explainStatus: 'EXPLAINED',
            postedSourceType: 'InvoicePayment',
            postedSourceId: 'pay-1',
        });
        const res = fakeRes();
        await (0, bankTransactionController_1.unlink)(fakeReq({ id: 'txn-1' }), res);
        (0, vitest_1.expect)(res.statusCode).toBe(409);
        (0, vitest_1.expect)(update).not.toHaveBeenCalled();
    });
    (0, vitest_1.it)('resets a link-created reconciliation back to MANUAL', async () => {
        findFirst.mockResolvedValue({
            id: 'txn-1',
            relatedType: 'INVOICE_PAYMENT',
            relatedId: 'pay-1',
            explainStatus: 'UNEXPLAINED',
            postedSourceType: null,
            postedSourceId: null,
        });
        const res = fakeRes();
        await (0, bankTransactionController_1.unlink)(fakeReq({ id: 'txn-1' }), res);
        (0, vitest_1.expect)(res.statusCode).toBe(200);
        (0, vitest_1.expect)(update).toHaveBeenCalledTimes(1);
        const data = update.mock.calls[0][0].data;
        (0, vitest_1.expect)(data.relatedType).toBe('MANUAL');
        (0, vitest_1.expect)(data.relatedId).toBeNull();
        (0, vitest_1.expect)(data.isReconciled).toBe(false);
    });
});
//# sourceMappingURL=bankTransactionLinkUnlink.spec.js.map