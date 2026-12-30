"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.seedTransactionCategoriesForUser = seedTransactionCategoriesForUser;
exports.seedTransactionCategories = seedTransactionCategories;
const client_1 = require("@prisma/client");
const prisma = new client_1.PrismaClient();
const EXTRA_ACCOUNTS = [
    { code: '9200', name: 'Owner Loan Account', accountType: 'LIABILITY' },
    { code: '9210', name: 'Share Capital', accountType: 'EQUITY' },
    { code: '9220', name: 'Dividends', accountType: 'EQUITY' },
    { code: '9230', name: 'Net Salary & Payroll', accountType: 'EXPENSE' },
    { code: '9240', name: 'Taxes', accountType: 'EXPENSE' },
    { code: '9250', name: 'Amounts Owed to Employees', accountType: 'LIABILITY' },
    { code: '9260', name: 'Net Wages Payable', accountType: 'LIABILITY' },
    { code: '9270', name: 'Payroll Deductions Payable', accountType: 'LIABILITY' },
];
const CATALOG = [
    ...adminExpenses([
        ['accommodation-meals', 'Accommodation & Meals'],
        ['accountancy-fees', 'Accountancy Fees'],
        ['advertising-promotion', 'Advertising and Promotion'],
        ['business-entertaining', 'Business Entertaining'],
        ['childcare-vouchers', 'Childcare Vouchers'],
        ['computer-hardware', 'Computer Hardware'],
        ['computer-software', 'Computer Software'],
        ['consultancy-fees', 'Consultancy Fees'],
        ['internet-telephone', 'Internet & Telephone'],
        ['leasing-payments', 'Leasing Payments'],
        ['legal-professional-fees', 'Legal and Professional Fees'],
        ['mobile-phone', 'Mobile Phone'],
        ['motor-expenses', 'Motor Expenses'],
        ['office-costs', 'Office Costs'],
        ['office-equipment', 'Office Equipment'],
        ['other-computer-costs', 'Other Computer Costs'],
        ['printing', 'Printing'],
        ['rent', 'Rent'],
        ['staff-entertaining', 'Staff Entertaining'],
        ['staff-training', 'Staff Training'],
        ['stationery', 'Stationery'],
        ['sundries', 'Sundries'],
        ['web-hosting', 'Web Hosting'],
    ]),
    ...generalOverheads([
        ['bank-finance-charges', 'Bank/Finance Charges'],
        ['books-journals', 'Books & Journals'],
        ['charitable-donations', 'Charitable Donations'],
        ['corporation-tax-penalty', 'Corporation Tax Penalty'],
        ['formation-costs', 'Formation Costs'],
        ['insurance', 'Insurance'],
        ['interest-payable', 'Interest Payable'],
        ['paye-ni-penalty', 'PAYE/NI Penalty'],
        ['pension-annuity', 'Pension (Annuity)'],
        ['pension-personal-stakeholder', 'Pension (Personal/Stakeholder)'],
        ['postage', 'Postage'],
        ['subscriptions', 'Subscriptions'],
        ['travel-overhead', 'Travel'],
        ['use-of-home', 'Use of Home'],
        ['vat-penalty', 'VAT Penalty'],
    ]),
    ...costOfSales([
        ['commission-paid', 'Commission Paid'],
        ['cost-of-sales', 'Cost of Sales'],
        ['equipment-hire', 'Equipment Hire'],
        ['materials', 'Materials'],
        ['subcontractor-costs', 'Subcontractor Costs'],
    ]),
    ...income([
        ['sales', 'Sales'],
        ['other-income', 'Other Income'],
        ['refunds-received', 'Refunds Received'],
        ['grant-income', 'Grant Income'],
    ]),
    ...incomeNoTax([
        ['receipt-initial-debtor', 'Receipt from Initial Debtor'],
        ['receipt-other-debtor', 'Receipt from Other Debtor'],
        ['receipt-contra-account', 'Receipt into Contra Account'],
        ['share-premium', 'Share Premium'],
        ['interest-received', 'Interest Received'],
        ['paye-ni-online-filing-incentive', 'PAYE/NI Online Filing Incentive Claimed'],
        ['realized-currency-exchange-gain', 'Realized Currency Exchange Gain'],
        ['refund-other-tax-received', 'Refund of Other Tax Received'],
    ]),
    {
        code: 'capital-asset-purchase',
        name: 'Capital Asset Purchase',
        group: 'CAPITAL',
        appliesTo: 'MONEY_OUT',
        account: 'FIXED_ASSET',
        taxApplicable: true,
    },
    ...payroll([
        ['net-salary-expense', 'Net Salary Expense'],
        ['paye-ni-expense', 'PAYE/NI Expense'],
    ]),
    ...taxes([
        ['corporation-tax', 'Corporation Tax'],
        ['paye-ni-tax', 'PAYE/NI'],
        ['vat', 'VAT'],
        ['vat-mini-one-stop-shop', 'VAT Mini One Stop Shop'],
    ]),
    {
        code: 'owner-loan-account',
        name: 'Owner Loan Account',
        group: 'OWNER_FUNDS',
        appliesTo: 'MONEY_IN_USER',
        account: 'code:9200',
        taxApplicable: false,
    },
    {
        code: 'unpaid-shares',
        name: 'Unpaid Shares',
        group: 'OWNER_FUNDS',
        appliesTo: 'MONEY_IN_USER',
        account: 'code:9210',
        taxApplicable: false,
    },
    {
        code: 'share-capital-introduced',
        name: 'Share Capital Introduced',
        group: 'OWNER_FUNDS',
        appliesTo: 'MONEY_IN_USER',
        account: 'code:9210',
        taxApplicable: false,
    },
    {
        code: 'net-salary-bonuses',
        name: 'Net Salary & Bonuses',
        group: 'USER_PAYMENTS',
        appliesTo: 'MONEY_OUT_USER',
        account: 'code:9230',
        taxApplicable: false,
    },
    {
        code: 'benefit-in-kind',
        name: 'Benefit in Kind',
        group: 'USER_PAYMENTS',
        appliesTo: 'MONEY_OUT_USER',
        account: 'code:9230',
        taxApplicable: false,
    },
    {
        code: 'expense-payment',
        name: 'Expense Payment',
        group: 'USER_PAYMENTS',
        appliesTo: 'MONEY_OUT_USER',
        account: 'code:9230',
        taxApplicable: false,
    },
    {
        code: 'dividend',
        name: 'Dividend',
        group: 'USER_PAYMENTS',
        appliesTo: 'MONEY_OUT_USER',
        account: 'code:9220',
        taxApplicable: false,
    },
    {
        code: 'owner-loan-repayment',
        name: 'Owner Loan Repayment',
        group: 'USER_PAYMENTS',
        appliesTo: 'MONEY_OUT_USER',
        account: 'code:9200',
        taxApplicable: false,
    },
];
function adminExpenses(rows) {
    return rows.map(([code, name]) => ({
        code, name, group: 'ADMIN_EXPENSES', appliesTo: 'MONEY_OUT', account: 'PURCHASES', taxApplicable: true,
    }));
}
function generalOverheads(rows) {
    return rows.map(([code, name]) => ({
        code, name, group: 'GENERAL_OVERHEADS', appliesTo: 'MONEY_OUT', account: 'PURCHASES', taxApplicable: true,
    }));
}
function costOfSales(rows) {
    return rows.map(([code, name]) => ({
        code, name, group: 'COST_OF_SALES', appliesTo: 'MONEY_OUT', account: 'COGS', taxApplicable: true,
    }));
}
function income(rows) {
    return rows.map(([code, name]) => ({
        code, name, group: 'INCOME', appliesTo: 'MONEY_IN', account: 'SALES_REVENUE', taxApplicable: true,
    }));
}
function payroll(rows) {
    return rows.map(([code, name]) => ({
        code, name, group: 'PAYROLL', appliesTo: 'MONEY_OUT', account: 'code:9230', taxApplicable: false,
    }));
}
function taxes(rows) {
    return rows.map(([code, name]) => ({
        code, name, group: 'TAXES', appliesTo: 'MONEY_OUT', account: 'code:9240', taxApplicable: false,
    }));
}
function incomeNoTax(rows) {
    return rows.map(([code, name]) => ({
        code, name, group: 'INCOME', appliesTo: 'MONEY_IN', account: 'SALES_REVENUE', taxApplicable: false,
    }));
}
function slug(title) {
    return title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 64) || 'untitled';
}
async function ensureAccount(userId, code, name, accountType, db = prisma) {
    const existing = await db.account.findUnique({ where: { userId_code: { userId, code } } });
    if (existing) {
        if (existing.accountType !== accountType) {
            throw new Error(`ensureAccount conflict: account code ${code} for user ${userId} already exists ` +
                `with accountType ${existing.accountType} but expected ${accountType}. ` +
                `This indicates a code collision with a canonical pack account — use a different code.`);
        }
        return existing.id;
    }
    const created = await db.account.create({
        data: { userId, code, name, accountType },
    });
    return created.id;
}
async function seedTransactionCategoriesForUser(userId, db = prisma) {
    let created = 0;
    let migrated = 0;
    const mappings = await db.ledgerAccountMapping.findMany({
        where: { userId, roleKey: { in: ['PURCHASES', 'COGS', 'SALES_REVENUE', 'FIXED_ASSET', 'OUTPUT_TAX'] } },
        select: { roleKey: true, accountId: true },
    });
    const roleToAccount = new Map(mappings.map((m) => [m.roleKey, m.accountId]));
    const required = ['PURCHASES', 'COGS', 'SALES_REVENUE', 'FIXED_ASSET'];
    if (required.some((r) => !roleToAccount.has(r)))
        return { created: 0, migrated: 0 };
    const codeToAccount = new Map();
    for (const a of EXTRA_ACCOUNTS) {
        codeToAccount.set(a.code, await ensureAccount(userId, a.code, a.name, a.accountType, db));
    }
    const resolve = (account) => {
        if (account.startsWith('code:'))
            return codeToAccount.get(account.slice('code:'.length));
        return roleToAccount.get(account);
    };
    for (const entry of CATALOG) {
        const accountId = resolve(entry.account);
        if (!accountId)
            continue;
        const existing = await db.transactionCategory.findUnique({
            where: { userId_code: { userId, code: entry.code } },
        });
        if (existing)
            continue;
        await db.transactionCategory.create({
            data: {
                userId,
                code: entry.code,
                name: entry.name,
                group: entry.group,
                appliesTo: entry.appliesTo,
                accountId,
                defaultTaxRateId: null,
                taxApplicable: entry.taxApplicable,
                isSystem: true,
            },
        });
        created += 1;
    }
    const purchasesAccountId = roleToAccount.get('PURCHASES');
    const legacy = await db.expenseCategory.findMany({
        where: { isDeleted: false },
        select: { title: true },
    });
    for (const cat of legacy) {
        const code = `legacy-${slug(cat.title)}`;
        const existing = await db.transactionCategory.findUnique({
            where: { userId_code: { userId, code } },
        });
        if (existing)
            continue;
        await db.transactionCategory.create({
            data: {
                userId,
                code,
                name: cat.title,
                group: 'ADMIN_EXPENSES',
                appliesTo: 'MONEY_OUT',
                accountId: purchasesAccountId,
                defaultTaxRateId: null,
                taxApplicable: true,
                isSystem: false,
            },
        });
        migrated += 1;
    }
    return { created, migrated };
}
async function seedTransactionCategories() {
    let created = 0;
    let migrated = 0;
    const ownerRows = await prisma.ledgerAccountMapping.findMany({
        distinct: ['userId'],
        select: { userId: true },
    });
    for (const { userId } of ownerRows) {
        const r = await seedTransactionCategoriesForUser(userId);
        created += r.created;
        migrated += r.migrated;
    }
    const SUPERSEDED_LEGACY_CODES = [
        'net-salary',
        'payroll-tax',
        'corporation-income-tax',
        'vat-gst-control',
        'travel',
        'payroll-tax-expense',
    ];
    await prisma.transactionCategory.updateMany({
        where: { code: { in: SUPERSEDED_LEGACY_CODES }, isDeleted: false },
        data: { isDeleted: true },
    });
    return { created, migrated };
}
if (require.main === module) {
    seedTransactionCategories()
        .then((r) => {
        console.log(`Transaction categories seeded (created ${r.created}, migrated ${r.migrated}).`);
        return prisma.$disconnect();
    })
        .then(() => process.exit(0))
        .catch(async (e) => {
        console.error('seedTransactionCategories error:', e);
        await prisma.$disconnect();
        process.exit(1);
    });
}
//# sourceMappingURL=seedTransactionCategories.js.map