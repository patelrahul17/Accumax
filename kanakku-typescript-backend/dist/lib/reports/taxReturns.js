"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.OSS_THRESHOLD_EUR = void 0;
exports.resolveTaxAccounts = resolveTaxAccounts;
exports.loadTaxFigures = loadTaxFigures;
exports.isOssQualifyingSale = isOssQualifyingSale;
exports.resolveOssSupplierCountry = resolveOssSupplierCountry;
exports.resolveOssDestination = resolveOssDestination;
exports.loadOssThreshold = loadOssThreshold;
exports.loadIso2ById = loadIso2ById;
const client_1 = require("@prisma/client");
const prisma_1 = require("../prisma");
const euVat_1 = require("../euVat");
const D0 = () => new client_1.Prisma.Decimal(0);
async function resolveTaxAccounts(userId, client = prisma_1.prisma) {
    const maps = await client.ledgerAccountMapping.findMany({
        where: { userId, roleKey: { in: ['OUTPUT_TAX', 'INPUT_TAX'] } },
        select: { roleKey: true, accountId: true },
    });
    const outputAccountIds = maps.filter((m) => m.roleKey === 'OUTPUT_TAX').map((m) => m.accountId);
    const inputAccountIds = maps.filter((m) => m.roleKey === 'INPUT_TAX').map((m) => m.accountId);
    return { outputAccountIds, inputAccountIds };
}
async function loadTaxFigures(userId, from, to, client = prisma_1.prisma) {
    const { outputAccountIds, inputAccountIds } = await resolveTaxAccounts(userId, client);
    const accounts = await client.account.findMany({
        where: { userId, isDeleted: false },
        select: {
            id: true,
            accountType: true,
            journalLines: {
                where: {
                    journalEntry: { userId, isDeleted: false, entryDate: { gte: from, lte: to } },
                },
                select: { baseDebit: true, baseCredit: true },
            },
        },
    });
    const outputSet = new Set(outputAccountIds);
    const inputSet = new Set(inputAccountIds);
    let outputTax = D0();
    let inputTax = D0();
    let salesExTax = D0();
    let purchasesExTax = D0();
    for (const a of accounts) {
        let debit = D0();
        let credit = D0();
        for (const l of a.journalLines) {
            debit = debit.plus(l.baseDebit);
            credit = credit.plus(l.baseCredit);
        }
        const creditNet = credit.minus(debit);
        const debitNet = debit.minus(credit);
        if (outputSet.has(a.id)) {
            outputTax = outputTax.plus(creditNet);
        }
        if (inputSet.has(a.id)) {
            inputTax = inputTax.plus(debitNet);
        }
        if (a.accountType === 'INCOME') {
            salesExTax = salesExTax.plus(creditNet);
        }
        else if (a.accountType === 'EXPENSE' && !inputSet.has(a.id)) {
            purchasesExTax = purchasesExTax.plus(debitNet);
        }
    }
    return {
        outputTax,
        inputTax,
        salesExTax,
        purchasesExTax,
        salesInclTax: salesExTax.plus(outputTax),
        purchasesInclTax: purchasesExTax.plus(inputTax),
    };
}
const euVat_2 = require("../euVat");
exports.OSS_THRESHOLD_EUR = 10000;
function isOssQualifyingSale(i) {
    const supplier = (i.supplierCountry || '').trim().toUpperCase();
    const customer = (i.customerCountry || '').trim().toUpperCase();
    return ((0, euVat_1.isEuMember)(supplier) &&
        (0, euVat_1.isEuMember)(customer) &&
        supplier !== customer &&
        !i.reverseCharge &&
        !i.customerVatValid);
}
function ossNormIso2(value) {
    const v = (value ?? '').trim().toUpperCase();
    if (v === 'EU' || !/^[A-Z]{2}$/.test(v))
        return '';
    return v;
}
async function resolveOssSupplierCountry(client, settings) {
    if (!settings)
        return '';
    const fromCode = ossNormIso2(settings.countryCode);
    if (fromCode)
        return fromCode;
    if (settings.countryId) {
        const c = await client.country.findUnique({ where: { id: settings.countryId }, select: { iso2: true } });
        const fromFk = ossNormIso2(c?.iso2);
        if (fromFk)
            return fromFk;
    }
    return ossNormIso2(settings.country);
}
function resolveOssDestination(inv, iso2ById) {
    const billTo = inv.billToContact;
    const billToVat = (billTo?.vatNumber || billTo?.vatRegNumber || '').trim();
    const c = billToVat ? billTo : inv.contact;
    const rawVat = (c?.vatNumber || c?.vatRegNumber || '').trim();
    const customerCountry = ossNormIso2(c?.country) || (c?.countryId ? iso2ById.get(c.countryId) ?? '' : '');
    const customerVatValid = rawVat ? (0, euVat_2.parseVatNumber)(rawVat).valid : false;
    return { customerCountry, customerVatValid };
}
async function loadOssThreshold(userId, year, client = prisma_1.prisma) {
    const settings = await client.companySettings.findUnique({
        where: { userId },
        select: { countryCode: true, countryId: true, country: true },
    });
    const supplierCountry = await resolveOssSupplierCountry(client, settings);
    const from = new Date(Date.UTC(year, 0, 1, 0, 0, 0, 0));
    const to = new Date(Date.UTC(year, 11, 31, 23, 59, 59, 999));
    const invoices = (await client.invoice.findMany({
        where: { userId, isDeleted: false, invoiceDate: { gte: from, lte: to } },
        select: {
            taxableAmount: true,
            reverseCharge: true,
            contact: { select: { vatNumber: true, vatRegNumber: true, country: true, countryId: true } },
            billToContact: { select: { vatNumber: true, vatRegNumber: true, country: true, countryId: true } },
        },
    }));
    const iso2ById = await loadIso2ById(client, invoices);
    let ytd = D0();
    for (const inv of invoices) {
        const dest = resolveOssDestination(inv, iso2ById);
        if (isOssQualifyingSale({
            supplierCountry,
            customerCountry: dest.customerCountry,
            reverseCharge: inv.reverseCharge === true,
            customerVatValid: dest.customerVatValid,
        })) {
            ytd = ytd.plus(new client_1.Prisma.Decimal(inv.taxableAmount ?? 0));
        }
    }
    return {
        ytdB2cCrossBorder: ytd,
        threshold: exports.OSS_THRESHOLD_EUR,
        exceeded: ytd.greaterThan(exports.OSS_THRESHOLD_EUR),
        year,
    };
}
async function loadIso2ById(client, invoices) {
    const ids = [
        ...new Set(invoices
            .flatMap((i) => [i.contact, i.billToContact])
            .filter((c) => !!c && !c.country && !!c.countryId)
            .map((c) => c.countryId)),
    ];
    const iso2ById = new Map();
    if (ids.length > 0) {
        const countries = await client.country.findMany({
            where: { id: { in: ids } },
            select: { id: true, iso2: true },
        });
        for (const co of countries) {
            if (co.iso2)
                iso2ById.set(co.id, co.iso2.toUpperCase());
        }
    }
    return iso2ById;
}
//# sourceMappingURL=taxReturns.js.map