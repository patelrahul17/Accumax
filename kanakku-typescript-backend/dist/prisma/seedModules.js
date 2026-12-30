"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.seedModules = seedModules;
const client_1 = require("@prisma/client");
const prisma = new client_1.PrismaClient();
const HIERARCHY = [
    { moduleName: 'Platform Administration', moduleSlug: 'platform-administration', children: [
            { moduleName: 'SaaS Product Catalogue', moduleSlug: 'saas-catalog' },
        ] },
    { moduleName: 'Main', moduleSlug: 'main', children: [
            { moduleName: 'Dashboard', moduleSlug: 'dashboard' },
        ] },
    { moduleName: 'Inventory & Sales', moduleSlug: 'inventory-sales', children: [
            { moduleName: 'Product / Services', moduleSlug: 'product-services' },
            { moduleName: 'Categories', moduleSlug: 'categories' },
            { moduleName: 'Brands', moduleSlug: 'brands' },
            { moduleName: 'Units', moduleSlug: 'units' },
            { moduleName: 'Inventory', moduleSlug: 'inventory' },
            { moduleName: 'Invoices', moduleSlug: 'invoices' },
            { moduleName: 'Recurring Invoices', moduleSlug: 'recurring-invoices' },
            { moduleName: 'Credit Notes', moduleSlug: 'credit-notes' },
            { moduleName: 'Quotations', moduleSlug: 'quotations' },
            { moduleName: 'Delivery Challans', moduleSlug: 'delivery-challans' },
            { moduleName: 'Customers', moduleSlug: 'customers' },
            { moduleName: 'Vehicles', moduleSlug: 'vehicles' },
        ] },
    { moduleName: 'Purchases', moduleSlug: 'purchases', children: [
            { moduleName: 'Purchases', moduleSlug: 'purchase-list' },
            { moduleName: 'Purchase Orders', moduleSlug: 'purchase-orders' },
            { moduleName: 'Debit Notes', moduleSlug: 'debit-notes' },
            { moduleName: 'Suppliers', moduleSlug: 'suppliers' },
            { moduleName: 'Supplier Payments', moduleSlug: 'supplier-payments' },
        ] },
    { moduleName: 'Manage Users', moduleSlug: 'manage-users', children: [
            { moduleName: 'Roles & Permissions', moduleSlug: 'roles-permissions' },
            { moduleName: 'Activity Log', moduleSlug: 'activity-log' },
        ] },
    { moduleName: 'Finance & Accounting', moduleSlug: 'finance-accounting', children: [
            { moduleName: 'Expenses', moduleSlug: 'expenses' },
            { moduleName: 'Recurring Expenses', moduleSlug: 'recurring-expenses' },
            { moduleName: 'Banking', moduleSlug: 'banking' },
            { moduleName: 'Bank Transactions', moduleSlug: 'bank-transactions' },
            { moduleName: 'Transaction', moduleSlug: 'transaction' },
            { moduleName: 'Payment Transactions', moduleSlug: 'payment-transactions' },
            { moduleName: 'Petty Cash', moduleSlug: 'petty-cash' },
            { moduleName: 'My Money', moduleSlug: 'my-money' },
            { moduleName: 'Payroll', moduleSlug: 'payroll' },
            { moduleName: 'Time Tracking', moduleSlug: 'time-tracking' },
            { moduleName: 'Time Tracking (Others)', moduleSlug: 'time-tracking-others' },
        ] },
    { moduleName: 'Accounting', moduleSlug: 'accounting', children: [
            { moduleName: 'Chart of Accounts', moduleSlug: 'chart-of-accounts' },
            { moduleName: 'Journal Entries', moduleSlug: 'journal-entries' },
        ] },
    { moduleName: 'AI', moduleSlug: 'ai', children: [] },
    { moduleName: 'Reports', moduleSlug: 'reports', children: [
            { moduleName: 'Item Reports', moduleSlug: 'item-reports' },
            { moduleName: 'Transaction Reports', moduleSlug: 'transaction-reports' },
            { moduleName: 'Finance Reports', moduleSlug: 'finance-reports' },
            { moduleName: 'Accounting Reports', moduleSlug: 'accounting-reports' },
        ] },
    { moduleName: 'Settings', moduleSlug: 'settings', children: [
            { moduleName: 'General Settings', moduleSlug: 'general-settings' },
            { moduleName: 'Website Settings', moduleSlug: 'website-settings' },
            { moduleName: 'System Settings', moduleSlug: 'system-settings' },
            { moduleName: 'Finance Settings', moduleSlug: 'finance-settings' },
            { moduleName: 'Module Settings', moduleSlug: 'module-settings' },
            { moduleName: 'Other Settings', moduleSlug: 'other-settings' },
        ] },
];
async function ensureModule(moduleName, moduleSlug, parentId) {
    const existing = await prisma.module.findFirst({ where: { moduleSlug, parentId } });
    if (existing)
        return existing.id;
    const created = await prisma.module.create({ data: { moduleName, moduleSlug, parentId } });
    return created.id;
}
async function seedModules() {
    let created = 0;
    for (const parent of HIERARCHY) {
        const before = await prisma.module.findFirst({ where: { moduleSlug: parent.moduleSlug, parentId: null } });
        const parentId = await ensureModule(parent.moduleName, parent.moduleSlug, null);
        if (!before)
            created += 1;
        for (const child of parent.children) {
            const childBefore = await prisma.module.findFirst({ where: { moduleSlug: child.moduleSlug, parentId } });
            await ensureModule(child.moduleName, child.moduleSlug, parentId);
            if (!childBefore)
                created += 1;
        }
    }
    const childSlugs = HIERARCHY.flatMap((p) => p.children.map((c) => c.moduleSlug));
    const strays = await prisma.module.findMany({
        where: { parentId: null, moduleSlug: { in: childSlugs } },
        select: { id: true },
    });
    if (strays.length) {
        const strayIds = strays.map((m) => m.id);
        await prisma.permission.deleteMany({ where: { moduleId: { in: strayIds } } });
        await prisma.module.deleteMany({ where: { id: { in: strayIds } } });
    }
    return { created };
}
if (require.main === module) {
    seedModules()
        .then((r) => { console.log(`Modules seeded (created ${r.created} new).`); return prisma.$disconnect(); })
        .then(() => process.exit(0))
        .catch(async (e) => { console.error('seedModules error:', e); await prisma.$disconnect(); process.exit(1); });
}
//# sourceMappingURL=seedModules.js.map