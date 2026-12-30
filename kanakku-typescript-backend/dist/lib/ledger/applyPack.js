"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.applyPack = applyPack;
const buildLines_1 = require("./buildLines");
const packs_1 = require("./packs");
const seedPackTaxRates_1 = require("./packs/seedPackTaxRates");
const euVat_1 = require("../euVat");
async function applyPack(tx, input) {
    const pack = (0, packs_1.getPack)(input.countryCode);
    if (!pack)
        throw new buildLines_1.LedgerError(`unknown country pack: ${input.countryCode}`);
    const memberIso2 = (input.memberCountryCode ?? '').trim().toUpperCase();
    const storedCountryCode = pack.countryCode === 'EU' && (0, euVat_1.isEuMember)(memberIso2) ? memberIso2 : pack.countryCode;
    const settings = await tx.companySettings.findFirst({ where: { userId: input.userId } });
    if (settings?.ledgerInitialized) {
        throw new buildLines_1.LedgerError('ledger already initialized; country/setup is immutable');
    }
    const ordered = [...pack.accounts].sort((a, b) => (a.parentCode ? 1 : 0) - (b.parentCode ? 1 : 0));
    const codeToId = new Map();
    const roleByCode = new Map(pack.accounts.filter((a) => a.role).map((a) => [a.code, a.role]));
    for (const acc of ordered) {
        const existing = await tx.account.findUnique({ where: { userId_code: { userId: input.userId, code: acc.code } } });
        if (existing) {
            codeToId.set(acc.code, existing.id);
            if (roleByCode.has(acc.code)) {
                await tx.account.update({ where: { id: existing.id }, data: { roleProtected: true } });
            }
            continue;
        }
        const parentId = acc.parentCode ? codeToId.get(acc.parentCode) ?? null : null;
        const row = await tx.account.create({
            data: {
                userId: input.userId, code: acc.code, name: acc.name, accountType: acc.accountType,
                parentId, currencyCode: input.functionalCurrency ?? pack.defaultFunctionalCurrency,
                roleProtected: roleByCode.has(acc.code),
            },
        });
        codeToId.set(acc.code, row.id);
    }
    for (const role of Object.keys(pack.roleMap)) {
        const code = pack.roleMap[role];
        const accountId = codeToId.get(code);
        if (!accountId)
            throw new buildLines_1.LedgerError(`pack ${pack.countryCode} role ${role} -> missing account ${code}`);
        await tx.ledgerAccountMapping.upsert({
            where: { userId_roleKey: { userId: input.userId, roleKey: role } },
            create: { userId: input.userId, roleKey: role, accountId },
            update: { accountId },
        });
    }
    const taxRegime = (0, seedPackTaxRates_1.packRegimeToPrisma)(pack.taxRegime);
    await tx.companySettings.upsert({
        where: { userId: input.userId },
        create: {
            userId: input.userId,
            companyName: '',
            email: '',
            phone: '',
            address: '',
            city: '',
            state: '',
            country: '',
            pincode: '',
            countryCode: storedCountryCode,
            functionalCurrency: input.functionalCurrency ?? pack.defaultFunctionalCurrency,
            fiscalYearStartMonth: input.fiscalYearStartMonth ?? pack.fiscalYearStartMonth,
            goLiveDate: input.goLiveDate,
            taxRegime,
        },
        update: {
            countryCode: storedCountryCode,
            functionalCurrency: input.functionalCurrency ?? pack.defaultFunctionalCurrency,
            fiscalYearStartMonth: input.fiscalYearStartMonth ?? pack.fiscalYearStartMonth,
            goLiveDate: input.goLiveDate,
            taxRegime,
        },
    });
    if (tx.taxGroup && tx.taxRate) {
        await (0, seedPackTaxRates_1.seedPackTaxRates)({ taxGroup: tx.taxGroup, taxRate: tx.taxRate }, input.userId, storedCountryCode, pack.taxRegime);
    }
}
//# sourceMappingURL=applyPack.js.map