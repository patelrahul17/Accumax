"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const ORIGINAL_TZ = process.env.TZ;
(0, vitest_1.beforeAll)(() => {
    process.env.TZ = 'Asia/Kolkata';
});
(0, vitest_1.afterAll)(() => {
    if (ORIGINAL_TZ === undefined) {
        delete process.env.TZ;
    }
    else {
        process.env.TZ = ORIGINAL_TZ;
    }
});
const findMany = vitest_1.vi.fn(async (_args) => []);
const count = vitest_1.vi.fn(async (_args) => 0);
vitest_1.vi.mock('../lib/prisma', () => ({
    prisma: {
        purchaseOrder: {
            findMany: (args) => findMany(args),
            count: (args) => count(args),
        },
        product: { findMany: vitest_1.vi.fn(async () => []) },
    },
}));
const transactionReportController_1 = require("./transactionReportController");
function fakeReq() {
    return { query: {}, tenantId: 'tenant-1', user: 'tenant-1' };
}
function fakeRes() {
    const res = {
        statusCode: 0,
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
(0, vitest_1.describe)('getPurchaseOrderReport — previous-month boundary', () => {
    (0, vitest_1.beforeEach)(() => {
        vitest_1.vi.useFakeTimers();
        vitest_1.vi.setSystemTime(new Date('2026-03-15T09:00:00'));
        findMany.mockClear();
        count.mockClear();
    });
    (0, vitest_1.afterEach)(() => vitest_1.vi.useRealTimers());
    (0, vitest_1.it)('includes a purchase order at 23:00 on the last day of the previous month (UTC-safe boundary)', async () => {
        await (0, transactionReportController_1.getPurchaseOrderReport)(fakeReq(), fakeRes());
        const prevCall = findMany.mock.calls
            .map((c) => c[0])
            .find((a) => a?.where?.purchaseOrderDate?.gte != null &&
            a.where.purchaseOrderDate.gte.getTime() === Date.UTC(2026, 1, 1, 0, 0, 0, 0));
        (0, vitest_1.expect)(prevCall).toBeTruthy();
        const lte = prevCall.where.purchaseOrderDate.lte;
        (0, vitest_1.expect)(lte.getUTCFullYear()).toBe(2026);
        (0, vitest_1.expect)(lte.getUTCMonth()).toBe(1);
        (0, vitest_1.expect)(lte.getUTCDate()).toBe(28);
        (0, vitest_1.expect)(lte.getUTCHours()).toBe(23);
        (0, vitest_1.expect)(lte.getUTCMinutes()).toBe(59);
        (0, vitest_1.expect)(lte.getUTCSeconds()).toBe(59);
        (0, vitest_1.expect)(lte.getTime()).toBe(Date.UTC(2026, 1, 28, 23, 59, 59, 999));
        const lastDay2300Utc = new Date(Date.UTC(2026, 1, 28, 23, 0, 0));
        (0, vitest_1.expect)(lastDay2300Utc.getTime()).toBeGreaterThanOrEqual(prevCall.where.purchaseOrderDate.gte.getTime());
        (0, vitest_1.expect)(lastDay2300Utc.getTime()).toBeLessThanOrEqual(lte.getTime());
    });
    (0, vitest_1.it)('anchors the previous-month start boundary in UTC too (consistent with the end)', async () => {
        await (0, transactionReportController_1.getPurchaseOrderReport)(fakeReq(), fakeRes());
        const prevCall = findMany.mock.calls
            .map((c) => c[0])
            .find((a) => a?.where?.purchaseOrderDate?.gte != null &&
            a.where.purchaseOrderDate.gte.getTime() === Date.UTC(2026, 1, 1, 0, 0, 0, 0));
        const gte = prevCall.where.purchaseOrderDate.gte;
        (0, vitest_1.expect)(gte.getTime()).toBe(Date.UTC(2026, 1, 1, 0, 0, 0, 0));
    });
    (0, vitest_1.it)('anchors the current-month end boundary in UTC too (inclusive end-of-month)', async () => {
        await (0, transactionReportController_1.getPurchaseOrderReport)(fakeReq(), fakeRes());
        const currCall = findMany.mock.calls
            .map((c) => c[0])
            .find((a) => a?.where?.purchaseOrderDate?.gte != null &&
            a.where.purchaseOrderDate.gte.getTime() === Date.UTC(2026, 2, 1, 0, 0, 0, 0));
        (0, vitest_1.expect)(currCall).toBeTruthy();
        const lte = currCall.where.purchaseOrderDate.lte;
        (0, vitest_1.expect)(lte.getTime()).toBe(Date.UTC(2026, 2, 31, 23, 59, 59, 999));
    });
});
//# sourceMappingURL=transactionReportBoundary.spec.js.map