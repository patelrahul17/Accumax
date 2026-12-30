"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const store = { expenses: [], seq: 0 };
function makeExpenseDelegate() {
    return {
        findMany: vitest_1.vi.fn(async ({ where }) => {
            const nrLte = where.nextRecurringDate?.lte;
            return store.expenses.filter((e) => e.isRecurring &&
                !e.isDeleted &&
                !e.stopped &&
                e.parentExpense === null &&
                e.nextRecurringDate != null &&
                (nrLte ? e.nextRecurringDate.getTime() <= nrLte.getTime() : true));
        }),
        findFirst: vitest_1.vi.fn(async ({ where }) => {
            if (typeof where.id === 'string') {
                return store.expenses.find((e) => e.id === where.id) ?? null;
            }
            if (typeof where.expenseId === 'string') {
                return store.expenses.find((e) => e.expenseId === where.expenseId) ?? null;
            }
            const withId = store.expenses
                .filter((e) => e.expenseId != null)
                .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
            return withId[0] ?? null;
        }),
        create: vitest_1.vi.fn(async ({ data }) => {
            store.seq += 1;
            const row = {
                id: `gen-${store.seq}`,
                createdAt: new Date(2020, 0, 1, 0, 0, store.seq),
                updatedAt: new Date(),
                parentExpense: null,
                expenseId: null,
                amount: '0',
                tax: null,
                sourceType: null,
                paymentModeId: null,
                bankId: null,
                costCenterId: null,
                projectId: null,
                currencyCode: null,
                exchangeRate: null,
                referenceNo: null,
                isRecurring: false,
                isDeleted: false,
                stopped: false,
                neverExpire: false,
                endsOn: null,
                repeatEvery: 'month',
                customIntervalNumber: null,
                customIntervalType: null,
                expenseDate: null,
                lastRecurringDate: null,
                nextRecurringDate: null,
                userId: '',
                ...data,
            };
            store.expenses.push(row);
            return row;
        }),
        update: vitest_1.vi.fn(async ({ where, data }) => {
            const row = store.expenses.find((e) => e.id === where.id);
            if (row)
                Object.assign(row, data);
            return row;
        }),
    };
}
const expenseDelegate = makeExpenseDelegate();
vitest_1.vi.mock('./prisma', () => ({
    prisma: {
        get expense() {
            return expenseDelegate;
        },
        ledgerAccountMapping: { findFirst: vitest_1.vi.fn(async () => null) },
        $transaction: vitest_1.vi.fn(async (fn) => fn({
            expense: expenseDelegate,
            ledgerAccountMapping: { findFirst: vitest_1.vi.fn(async () => null) },
        })),
    },
}));
vitest_1.vi.mock('./ledger/ledgerPosting', () => ({ postExpense: vitest_1.vi.fn() }));
vitest_1.vi.mock('./ledger/bankAccount', () => ({ resolveBankGlAccountId: vitest_1.vi.fn(async () => null) }));
const recurringExpenseRunner_1 = require("./recurringExpenseRunner");
function seedMonthly(nextRecurringDate) {
    store.expenses.length = 0;
    store.seq = 0;
    store.expenses.push({
        id: 'src-1',
        userId: 'tenant-1',
        expenseId: 'EXP-000001',
        amount: '100',
        tax: '0',
        sourceType: 'CASH',
        paymentModeId: null,
        bankId: null,
        costCenterId: null,
        projectId: null,
        currencyCode: null,
        exchangeRate: null,
        referenceNo: 'RENT',
        isRecurring: true,
        isDeleted: false,
        stopped: false,
        neverExpire: true,
        endsOn: null,
        parentExpense: null,
        repeatEvery: 'month',
        customIntervalNumber: null,
        customIntervalType: null,
        expenseDate: new Date('2025-12-01T00:00:00Z'),
        lastRecurringDate: null,
        nextRecurringDate,
        createdAt: new Date('2025-12-01T00:00:00Z'),
        updatedAt: new Date('2025-12-01T00:00:00Z'),
    });
}
(0, vitest_1.describe)('runDueRecurringExpenses — schedule drift', () => {
    (0, vitest_1.beforeEach)(() => {
        vitest_1.vi.useFakeTimers();
        vitest_1.vi.setSystemTime(new Date('2026-03-15T09:00:00Z'));
    });
    (0, vitest_1.afterEach)(() => {
        vitest_1.vi.useRealTimers();
        vitest_1.vi.clearAllMocks();
    });
    (0, vitest_1.it)('catches up each missed period dated on its scheduled date, no drift', async () => {
        seedMonthly(new Date('2026-01-01T00:00:00Z'));
        await (0, recurringExpenseRunner_1.runDueRecurringExpenses)();
        const generated = store.expenses.filter((e) => e.parentExpense === 'src-1');
        const dates = generated
            .map((e) => e.expenseDate.toISOString().slice(0, 10))
            .sort();
        (0, vitest_1.expect)(dates).toEqual(['2026-01-01', '2026-02-01', '2026-03-01']);
        const src = store.expenses.find((e) => e.id === 'src-1');
        (0, vitest_1.expect)(src.nextRecurringDate.toISOString().slice(0, 10)).toBe('2026-04-01');
        (0, vitest_1.expect)(src.lastRecurringDate.toISOString().slice(0, 10)).toBe('2026-03-01');
    });
    (0, vitest_1.it)('dates a single due occurrence on its scheduled date, not the cron run day', async () => {
        seedMonthly(new Date('2026-03-01T00:00:00Z'));
        await (0, recurringExpenseRunner_1.runDueRecurringExpenses)();
        const generated = store.expenses.filter((e) => e.parentExpense === 'src-1');
        (0, vitest_1.expect)(generated).toHaveLength(1);
        (0, vitest_1.expect)(generated[0].expenseDate.toISOString().slice(0, 10)).toBe('2026-03-01');
        const src = store.expenses.find((e) => e.id === 'src-1');
        (0, vitest_1.expect)(src.nextRecurringDate.toISOString().slice(0, 10)).toBe('2026-04-01');
    });
});
//# sourceMappingURL=recurringExpenseRunner.drift.spec.js.map