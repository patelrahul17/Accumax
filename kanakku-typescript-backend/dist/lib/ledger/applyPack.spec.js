"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const applyPack_1 = require("./applyPack");
const buildLines_1 = require("./buildLines");
const roles_1 = require("./roles");
function fakeTx(opts = {}) {
    const accounts = new Map();
    const mappings = [];
    const taxRates = new Map();
    let n = 0;
    const existingSettings = opts.noSettings
        ? null
        : { id: 'cs1', ledgerInitialized: opts.initialized ?? false };
    return {
        accounts, mappings, taxRates,
        companySettings: {
            findFirst: vitest_1.vi.fn().mockResolvedValue(existingSettings),
            upsert: vitest_1.vi.fn().mockResolvedValue({}),
        },
        account: {
            findUnique: vitest_1.vi.fn().mockImplementation(async ({ where }) => accounts.get(where.userId_code.code) ?? null),
            create: vitest_1.vi.fn().mockImplementation(async ({ data }) => { const row = { id: `acc${n++}`, code: data.code }; accounts.set(data.code, row); return row; }),
            update: vitest_1.vi.fn().mockResolvedValue({}),
        },
        ledgerAccountMapping: {
            upsert: vitest_1.vi.fn().mockImplementation(async ({ create }) => { mappings.push(create); return create; }),
        },
        taxGroup: {
            findFirst: vitest_1.vi.fn().mockResolvedValue({ id: 'grp1' }),
            create: vitest_1.vi.fn().mockResolvedValue({ id: 'grp1' }),
        },
        taxRate: {
            findFirst: vitest_1.vi.fn().mockImplementation(async ({ where }) => taxRates.get(where.name) ?? null),
            create: vitest_1.vi.fn().mockImplementation(async ({ data }) => { const row = { id: `tr${n++}`, name: data.name }; taxRates.set(data.name, row); return row; }),
        },
    };
}
const input = { userId: 'u1', countryCode: 'IN', functionalCurrency: 'INR', fiscalYearStartMonth: 4, goLiveDate: new Date('2026-04-01') };
(0, vitest_1.describe)('applyPack', () => {
    (0, vitest_1.it)('seeds accounts, maps every role, and writes settings', async () => {
        const tx = fakeTx();
        await (0, applyPack_1.applyPack)(tx, input);
        (0, vitest_1.expect)(tx.account.create).toHaveBeenCalled();
        (0, vitest_1.expect)(tx.mappings.length).toBe(roles_1.LEDGER_ROLES.length);
        (0, vitest_1.expect)(tx.companySettings.upsert).toHaveBeenCalledWith(vitest_1.expect.objectContaining({
            update: vitest_1.expect.objectContaining({ countryCode: 'IN', functionalCurrency: 'INR', fiscalYearStartMonth: 4 }),
        }));
    });
    (0, vitest_1.it)('is idempotent: existing accounts are reused, not duplicated', async () => {
        const tx = fakeTx();
        await (0, applyPack_1.applyPack)(tx, input);
        const firstCreateCount = tx.account.create.mock.calls.length;
        await (0, applyPack_1.applyPack)(tx, input);
        (0, vitest_1.expect)(tx.account.create.mock.calls.length).toBe(firstCreateCount);
    });
    (0, vitest_1.it)('sets the tenant taxRegime from the pack (IN -> GST_INDIA)', async () => {
        const tx = fakeTx();
        await (0, applyPack_1.applyPack)(tx, input);
        (0, vitest_1.expect)(tx.companySettings.upsert).toHaveBeenCalledWith(vitest_1.expect.objectContaining({
            create: vitest_1.expect.objectContaining({ taxRegime: 'GST_INDIA' }),
            update: vitest_1.expect.objectContaining({ taxRegime: 'GST_INDIA' }),
        }));
    });
    (0, vitest_1.it)('UK pack sets VAT_UK and seeds 20/5/0 VAT rates + a No-Tax row', async () => {
        const tx = fakeTx();
        await (0, applyPack_1.applyPack)(tx, { ...input, countryCode: 'GB', functionalCurrency: 'GBP' });
        (0, vitest_1.expect)(tx.companySettings.upsert).toHaveBeenCalledWith(vitest_1.expect.objectContaining({
            update: vitest_1.expect.objectContaining({ taxRegime: 'VAT_UK' }),
        }));
        const names = tx.taxRate.create.mock.calls.map((c) => c[0].data.name);
        (0, vitest_1.expect)(names).toEqual(vitest_1.expect.arrayContaining([
            'VAT Standard 20%', 'VAT Reduced 5%', 'VAT Zero 0%', 'No Tax 0%',
        ]));
    });
    (0, vitest_1.it)('AU seeds 10% GST; NZ seeds 15% GST', async () => {
        const au = fakeTx();
        await (0, applyPack_1.applyPack)(au, { ...input, countryCode: 'AU', functionalCurrency: 'AUD' });
        const auRates = au.taxRate.create.mock.calls.map((c) => ({ name: c[0].data.name, rate: c[0].data.rate }));
        (0, vitest_1.expect)(auRates).toEqual(vitest_1.expect.arrayContaining([{ name: 'GST 10%', rate: '10' }]));
        const nz = fakeTx();
        await (0, applyPack_1.applyPack)(nz, { ...input, countryCode: 'NZ', functionalCurrency: 'NZD' });
        const nzRates = nz.taxRate.create.mock.calls.map((c) => ({ name: c[0].data.name, rate: c[0].data.rate }));
        (0, vitest_1.expect)(nzRates).toEqual(vitest_1.expect.arrayContaining([{ name: 'GST 15%', rate: '15' }]));
    });
    (0, vitest_1.it)('rate seeding is idempotent: re-applying a pack creates no duplicate rates', async () => {
        const tx = fakeTx();
        await (0, applyPack_1.applyPack)(tx, { ...input, countryCode: 'GB', functionalCurrency: 'GBP' });
        const firstCount = tx.taxRate.create.mock.calls.length;
        (0, vitest_1.expect)(firstCount).toBeGreaterThan(0);
        await (0, applyPack_1.applyPack)(tx, { ...input, countryCode: 'GB', functionalCurrency: 'GBP' });
        (0, vitest_1.expect)(tx.taxRate.create.mock.calls.length).toBe(firstCount);
    });
    (0, vitest_1.it)('throws for an unknown country', async () => {
        const tx = fakeTx();
        await (0, vitest_1.expect)((0, applyPack_1.applyPack)(tx, { ...input, countryCode: 'ZZ' })).rejects.toThrow(buildLines_1.LedgerError);
    });
    (0, vitest_1.it)('refuses to re-seed once the ledger is initialized', async () => {
        const tx = fakeTx({ initialized: true });
        await (0, vitest_1.expect)((0, applyPack_1.applyPack)(tx, input)).rejects.toThrow(buildLines_1.LedgerError);
    });
    (0, vitest_1.it)('creates CompanySettings when the tenant has no row yet (fresh tenant)', async () => {
        const tx = fakeTx({ noSettings: true });
        await (0, applyPack_1.applyPack)(tx, input);
        (0, vitest_1.expect)(tx.companySettings.upsert).toHaveBeenCalledTimes(1);
        const call = tx.companySettings.upsert.mock.calls[0][0];
        (0, vitest_1.expect)(call.where).toEqual({ userId: input.userId });
        (0, vitest_1.expect)(call.create).toMatchObject({
            userId: input.userId,
            countryCode: 'IN',
            functionalCurrency: 'INR',
            fiscalYearStartMonth: 4,
            goLiveDate: input.goLiveDate,
        });
    });
});
//# sourceMappingURL=applyPack.spec.js.map