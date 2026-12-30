"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const client_1 = require("@prisma/client");
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const crypto_1 = require("crypto");
const applyPack_1 = require("../lib/ledger/applyPack");
const leaveDays_1 = require("../lib/timeTracking/leaveDays");
const ledgerPosting_1 = require("../lib/ledger/ledgerPosting");
const postingEngine_1 = require("../lib/ledger/postingEngine");
const seedTransactionCategories_1 = require("./seedTransactionCategories");
const prisma = new client_1.PrismaClient();
const DEMO_EMAIL = 'admin@demo.kanakku.local';
const D = (n) => new client_1.Prisma.Decimal(n);
function daysAgo(d) {
    const r = new Date();
    r.setHours(12, 0, 0, 0);
    r.setDate(r.getDate() - d);
    return r;
}
function round2(n) {
    return Math.round((n + Number.EPSILON) * 100) / 100;
}
const counts = {};
function record(k, n) {
    counts[k] = n;
}
async function wipe(userId) {
    console.log(`Phase 1: wiping existing demo data for userId=${userId}`);
    await prisma.refund.deleteMany({ where: { userId } });
    await prisma.invoicePayment.updateMany({
        where: { paymentTransactionId: { not: null }, invoice: { userId } },
        data: { paymentTransactionId: null },
    });
    await prisma.eInvoiceRecord.deleteMany({ where: { userId } });
    await prisma.invoicePayment.deleteMany({ where: { invoice: { userId } } });
    await prisma.paymentTransaction.deleteMany({ where: { userId } });
    await prisma.journalEntry.deleteMany({ where: { userId } });
    await prisma.bankTransaction.deleteMany({
        where: { bankAccount: { userId } },
    });
    await prisma.pettyCashTransaction.deleteMany({
        where: { remarks: { startsWith: 'DEMO-PC' } },
    });
    await prisma.pettyCash.deleteMany({
        where: { transactions: { none: {} } },
    });
    await prisma.supplierPayment.deleteMany({
        where: { purchase: { userId } },
    });
    await prisma.debitNote.deleteMany({ where: { userId } });
    await prisma.purchase.deleteMany({ where: { userId } });
    await prisma.purchaseOrder.deleteMany({ where: { userId } });
    await prisma.creditNote.deleteMany({
        where: { OR: [{ userId }, { customer: { userId } }, { billToCustomer: { userId } }] },
    });
    await prisma.deliveryChallan.deleteMany({
        where: { OR: [{ userId }, { customer: { userId } }, { billToCustomer: { userId } }] },
    });
    await prisma.quotation.deleteMany({
        where: { OR: [{ userId }, { customer: { userId } }, { billToCustomer: { userId } }] },
    });
    await prisma.reminder.deleteMany({
        where: { OR: [{ createdBy: userId }, { targetCustomerRel: { userId } }] },
    });
    await prisma.expenseChangeLog.deleteMany({
        where: { expense: { userId } },
    });
    await prisma.expense.deleteMany({
        where: { userId, parentExpense: { not: null } },
    });
    await prisma.expense.deleteMany({ where: { userId } });
    const invoiceScope = {
        OR: [{ userId }, { customer: { userId } }],
    };
    await prisma.invoice.updateMany({
        where: { AND: [invoiceScope, { OR: [{ parentInvoice: { not: null } }, { convertedFromId: { not: null } }] }] },
        data: { parentInvoice: null, convertedFromId: null, convertedAt: null },
    });
    await prisma.invoicePayment.updateMany({
        where: { paymentTransactionId: { not: null }, invoice: invoiceScope },
        data: { paymentTransactionId: null },
    });
    await prisma.eInvoiceRecord.deleteMany({ where: { invoice: invoiceScope } });
    await prisma.invoicePayment.deleteMany({ where: { invoice: invoiceScope } });
    await prisma.paymentTransaction.deleteMany({ where: { invoice: invoiceScope } });
    await prisma.creditNote.deleteMany({ where: { invoice: invoiceScope } });
    await prisma.deliveryChallan.deleteMany({ where: { invoice: invoiceScope } });
    await prisma.quotation.deleteMany({ where: { invoice: invoiceScope } });
    await prisma.invoice.deleteMany({ where: invoiceScope });
    await prisma.vehicle.deleteMany({
        where: { OR: [{ userId }, { customer: { userId } }] },
    });
    await prisma.inventory.deleteMany({ where: { userId } });
    await prisma.inventory.deleteMany({ where: { product: { code: { startsWith: 'DEMO-' } } } });
    await prisma.product.deleteMany({ where: { code: { startsWith: 'DEMO-' } } });
    await prisma.taxRate.deleteMany({ where: { userId } });
    await prisma.contact.deleteMany({ where: { userId } });
    await prisma.customer.deleteMany({ where: { userId } });
    await prisma.supplier.deleteMany({ where: { user_id: userId } });
    await prisma.bankDetail.deleteMany({ where: { userId } });
    await prisma.expenseCategory.deleteMany({ where: { title: { startsWith: 'Demo ' } } });
    await prisma.gatewayConfig.deleteMany({ where: { userId } });
    await prisma.messagingConfig.deleteMany({ where: { userId } });
    await prisma.accountingIntegration.deleteMany({ where: { userId } });
    await prisma.accountingPeriod.deleteMany({ where: { userId } });
    await prisma.ledgerAccountMapping.deleteMany({ where: { userId } });
    await prisma.companySettings.updateMany({
        where: { userId },
        data: { ledgerInitialized: false },
    });
    await prisma.budget.deleteMany({ where: { userId } });
    await prisma.transactionCategory.deleteMany({ where: { userId } });
    await prisma.account.deleteMany({ where: { userId, parentId: { not: null } } });
    await prisma.account.deleteMany({ where: { userId } });
    await prisma.timeEntry.deleteMany({ where: { timesheet: { userId } } });
    await prisma.timesheet.deleteMany({ where: { userId } });
    await prisma.projectMember.deleteMany({ where: { userId } });
    await prisma.timeEntry.deleteMany({ where: { project: { userId } } });
    await prisma.project.deleteMany({ where: { userId } });
    await prisma.leaveRequestDay.deleteMany({ where: { leaveRequest: { userId } } });
    await prisma.leaveRequest.deleteMany({ where: { userId } });
    await prisma.leaveAllocation.deleteMany({ where: { userId } });
    await prisma.leaveType.deleteMany({ where: { userId } });
    await prisma.holiday.deleteMany({ where: { userId } });
    await prisma.loginActivity.deleteMany({ where: { user: { ownerId: userId } } });
    await prisma.user.deleteMany({ where: { ownerId: userId } });
    const demoSessions = await prisma.aiChatSession.findMany({
        where: { userId },
        select: { id: true },
    });
    if (demoSessions.length) {
        await prisma.aiChatMessage.deleteMany({
            where: { sessionId: { in: demoSessions.map((s) => s.id) } },
        });
    }
    await prisma.aiChatSession.deleteMany({ where: { userId } });
    await prisma.aiExtractionJob.deleteMany({ where: { userId } });
    await prisma.aiUsageLog.deleteMany({ where: { userId } });
    console.log('  ...wipe complete');
}
async function ensurePaymentMode(name, slug) {
    const existing = await prisma.paymentMode.findUnique({ where: { slug } });
    if (existing)
        return existing.id;
    const row = await prisma.paymentMode.create({ data: { name, slug, status: true } });
    return row.id;
}
async function ensureTaxGroup(name) {
    const existing = await prisma.taxGroup.findFirst({ where: { tax_name: name } });
    if (existing)
        return existing.id;
    const row = await prisma.taxGroup.create({ data: { tax_name: name, status: true } });
    return row.id;
}
async function ensureUnit(unitName, shortName) {
    const existing = await prisma.unit.findFirst({ where: { unit_name: unitName } });
    if (existing)
        return existing.id;
    const row = await prisma.unit.create({ data: { unit_name: unitName, short_name: shortName, status: true } });
    return row.id;
}
async function ensureBrand(name) {
    const existing = await prisma.brand.findUnique({ where: { brand_name: name } });
    if (existing)
        return existing.id;
    const row = await prisma.brand.create({ data: { brand_name: name, status: true } });
    return row.id;
}
async function ensureCategory(name, slug) {
    const existing = await prisma.category.findUnique({ where: { category_name: name } });
    if (existing)
        return existing.id;
    const row = await prisma.category.create({ data: { category_name: name, slug, status: true } });
    return row.id;
}
async function ensureContact(userId, data) {
    const existing = await prisma.contact.findFirst({
        where: { userId, organisation: data.organisation },
    });
    if (existing) {
        if ((data.legacyCustomerId && existing.legacyCustomerId !== data.legacyCustomerId) ||
            (data.legacySupplierId && existing.legacySupplierId !== data.legacySupplierId)) {
            await prisma.contact.update({
                where: { id: existing.id },
                data: {
                    legacyCustomerId: data.legacyCustomerId ?? existing.legacyCustomerId,
                    legacySupplierId: data.legacySupplierId ?? existing.legacySupplierId,
                },
            });
        }
        return existing.id;
    }
    const row = await prisma.contact.create({
        data: {
            userId,
            organisation: data.organisation,
            showNameOnInvoice: true,
            email: data.email ?? null,
            mobile: data.mobile ?? null,
            telephone: data.telephone ?? null,
            firstName: data.firstName ?? null,
            lastName: data.lastName ?? null,
            addressLine1: data.addressLine1 ?? null,
            town: data.town ?? null,
            region: data.region ?? null,
            postcode: data.postcode ?? null,
            gstin: data.gstin ?? null,
            currencyCode: data.currencyCode ?? 'INR',
            countryId: 'c-india',
            status: 'ACTIVE',
            legacyCustomerId: data.legacyCustomerId ?? null,
            legacySupplierId: data.legacySupplierId ?? null,
        },
    });
    return row.id;
}
async function seedAll(userId) {
    console.log('Phase 2: seeding demo data');
    const ledgerTx = prisma;
    await prisma.companySettings.upsert({
        where: { userId },
        update: {
            companyName: 'Demo Company',
            email: 'support@example.com',
            phone: '+91-9876543210',
            address: '123 MG Road',
            city: 'Chennai',
            state: 'Tamil Nadu',
            country: 'India',
            pincode: '600001',
            taxRegime: 'GST_INDIA',
            countryId: 'c-india',
            publicBaseUrl: 'http://localhost:8080',
            merchantUpiId: 'demo@upi',
            merchantName: 'Demo Company',
        },
        create: {
            companyName: 'Demo Company',
            email: 'support@example.com',
            phone: '+91-9876543210',
            address: '123 MG Road',
            city: 'Chennai',
            state: 'Tamil Nadu',
            country: 'India',
            pincode: '600001',
            taxRegime: 'GST_INDIA',
            countryId: 'c-india',
            publicBaseUrl: 'http://localhost:8080',
            merchantUpiId: 'demo@upi',
            merchantName: 'Demo Company',
            userId,
        },
    });
    record('companySettings', 1);
    const pmCashId = await ensurePaymentMode('Cash', 'cash');
    const pmBankId = await ensurePaymentMode('Bank Transfer', 'bank-transfer');
    const pmUpiId = await ensurePaymentMode('UPI', 'upi');
    const pmCardId = await ensurePaymentMode('Card', 'card');
    const pmChequeId = await ensurePaymentMode('Cheque', 'cheque');
    const taxRatesSpec = [
        { name: 'CGST 2.5%', taxKind: 'CGST', regime: 'GST_INDIA', rate: '2.5' },
        { name: 'CGST 6%', taxKind: 'CGST', regime: 'GST_INDIA', rate: '6' },
        { name: 'CGST 9%', taxKind: 'CGST', regime: 'GST_INDIA', rate: '9' },
        { name: 'CGST 14%', taxKind: 'CGST', regime: 'GST_INDIA', rate: '14' },
        { name: 'SGST 2.5%', taxKind: 'SGST', regime: 'GST_INDIA', rate: '2.5' },
        { name: 'SGST 6%', taxKind: 'SGST', regime: 'GST_INDIA', rate: '6' },
        { name: 'SGST 9%', taxKind: 'SGST', regime: 'GST_INDIA', rate: '9' },
        { name: 'SGST 14%', taxKind: 'SGST', regime: 'GST_INDIA', rate: '14' },
        { name: 'IGST 5%', taxKind: 'IGST', regime: 'GST_INDIA', rate: '5' },
        { name: 'IGST 12%', taxKind: 'IGST', regime: 'GST_INDIA', rate: '12' },
        { name: 'IGST 18%', taxKind: 'IGST', regime: 'GST_INDIA', rate: '18' },
        { name: 'IGST 28%', taxKind: 'IGST', regime: 'GST_INDIA', rate: '28' },
        { name: 'VAT 20%', taxKind: 'VAT', regime: 'VAT_GENERIC', rate: '20' },
    ];
    const taxRateByName = {};
    for (const spec of taxRatesSpec) {
        const row = await prisma.taxRate.create({
            data: {
                userId,
                regime: spec.regime,
                taxKind: spec.taxKind,
                name: spec.name,
                rate: D(spec.rate),
                countryId: 'c-india',
                isActive: true,
            },
        });
        taxRateByName[spec.name] = { id: row.id, name: row.name, percent: Number(spec.rate), kind: spec.taxKind };
    }
    record('taxRates', taxRatesSpec.length);
    const brandIds = [];
    for (const b of ['Apple', 'Dell', 'HP', 'Samsung', 'Lenovo', 'Microsoft']) {
        brandIds.push(await ensureBrand(b));
    }
    record('brands', brandIds.length);
    const categorySpecs = [
        ['Electronics', 'electronics'],
        ['Office Supplies', 'office-supplies'],
        ['Furniture', 'furniture'],
        ['Services', 'services'],
        ['Software', 'software'],
        ['Stationery', 'stationery'],
        ['Hardware', 'hardware'],
        ['Consulting', 'consulting'],
    ];
    const categoryIds = [];
    for (const [name, slug] of categorySpecs) {
        categoryIds.push(await ensureCategory(name, slug));
    }
    record('categories', categoryIds.length);
    const unitSpecs = [
        ['Pieces', 'pcs'],
        ['Hours', 'hr'],
        ['Kilograms', 'kg'],
        ['Box', 'box'],
        ['Litres', 'ltr'],
    ];
    const unitIds = [];
    for (const [u, s] of unitSpecs) {
        unitIds.push(await ensureUnit(u, s));
    }
    record('units', unitIds.length);
    const taxGroupGst18 = await ensureTaxGroup('GST 18%');
    const productSpecs = [
        { code: 'DEMO-LAPTOP-01', name: 'Demo Dell Latitude 5420 Laptop', type: 'Product', sell: 65000, buy: 55000, cat: 0, brand: 1, unit: 0 },
        { code: 'DEMO-LAPTOP-02', name: 'Demo HP EliteBook 840', type: 'Product', sell: 72000, buy: 60000, cat: 0, brand: 2, unit: 0 },
        { code: 'DEMO-MONITOR-01', name: 'Demo Dell 27" UltraSharp Monitor', type: 'Product', sell: 28000, buy: 22000, cat: 0, brand: 1, unit: 0 },
        { code: 'DEMO-KBD-01', name: 'Demo Apple Magic Keyboard', type: 'Product', sell: 12500, buy: 9500, cat: 0, brand: 0, unit: 0 },
        { code: 'DEMO-MOUSE-01', name: 'Demo Logitech MX Master 3S', type: 'Product', sell: 8500, buy: 6800, cat: 0, brand: 0, unit: 0 },
        { code: 'DEMO-DESK-01', name: 'Demo Executive Office Desk', type: 'Product', sell: 25000, buy: 18000, cat: 2, brand: 3, unit: 0 },
        { code: 'DEMO-CHAIR-01', name: 'Demo Ergonomic Office Chair', type: 'Product', sell: 18000, buy: 12000, cat: 2, brand: 3, unit: 0 },
        { code: 'DEMO-PAPER-01', name: 'Demo A4 Paper (500 sheets)', type: 'Product', sell: 350, buy: 250, cat: 5, brand: 4, unit: 3 },
        { code: 'DEMO-INK-01', name: 'Demo HP LaserJet Toner Cartridge', type: 'Product', sell: 4500, buy: 3200, cat: 1, brand: 2, unit: 0 },
        { code: 'DEMO-MS365-01', name: 'Demo Microsoft 365 Business Premium (1yr)', type: 'Product', sell: 14000, buy: 11500, cat: 4, brand: 5, unit: 0 },
        { code: 'DEMO-SVC-01', name: 'Demo Web Development (Hourly)', type: 'Service', sell: 2500, buy: 1500, cat: 3, brand: 5, unit: 1 },
        { code: 'DEMO-SVC-02', name: 'Demo IT Consulting (Hourly)', type: 'Service', sell: 3500, buy: 2000, cat: 7, brand: 5, unit: 1 },
        { code: 'DEMO-SVC-03', name: 'Demo Monthly IT Support Retainer', type: 'Service', sell: 25000, buy: 12000, cat: 3, brand: 5, unit: 0 },
        { code: 'DEMO-SVC-04', name: 'Demo Cloud Migration (Project)', type: 'Service', sell: 150000, buy: 80000, cat: 3, brand: 5, unit: 0 },
        { code: 'DEMO-SVC-05', name: 'Demo Cybersecurity Audit', type: 'Service', sell: 75000, buy: 40000, cat: 7, brand: 5, unit: 0 },
    ];
    const products = [];
    for (const p of productSpecs) {
        const row = await prisma.product.create({
            data: {
                item_type: p.type,
                name: p.name,
                code: p.code,
                categoryId: categoryIds[p.cat] ?? categoryIds[0],
                brandId: brandIds[p.brand] ?? brandIds[0],
                unitId: unitIds[p.unit] ?? unitIds[0],
                selling_price: p.sell,
                purchase_price: p.buy,
                discount_type: 'percentage',
                discount_value: 0,
                taxGroupId: taxGroupGst18,
                barcode: `BC-${p.code}-${(0, crypto_1.randomBytes)(3).toString('hex').toUpperCase()}`,
                alert_quantity: p.type === 'Product' ? 5 : 0,
                description: `${p.name} — demo seed entry.`,
                product_image: '',
                enable_inventory: p.type === 'Product',
                stock: p.type === 'Product' ? 25 : 0,
                status: true,
            },
        });
        products.push({ id: row.id, name: row.name, code: row.code, type: p.type, sell: p.sell, buy: p.buy });
    }
    record('products', products.length);
    let invCount = 0;
    for (const p of products) {
        if (p.type !== 'Product')
            continue;
        await prisma.inventory.create({
            data: {
                productId: p.id,
                quantity: 25,
                userId,
                notes: 'Initial demo stock',
            },
        });
        invCount++;
    }
    record('inventory', invCount);
    const customerSpecs = [
        { name: 'Acme Corp Pvt Ltd', email: 'billing@acme.in', phone: '9876543211', gstin: '33AAACR1234R1Z5', state: 'Tamil Nadu', city: 'Chennai', stateId: 's-tn' },
        { name: 'Global Trading Co', email: 'ar@globaltrading.com', phone: '9876543212', gstin: '27AABCG5678R1Z9', state: 'Maharashtra', city: 'Mumbai', stateId: 's-mh' },
        { name: 'Tech Solutions LLP', email: 'finance@techsol.in', phone: '9876543213', gstin: '29AABCT9012R1Z3', state: 'Karnataka', city: 'Bangalore', stateId: 's-ka' },
        { name: 'Marketing Hub India', email: 'pay@mkthub.com', phone: '9876543214', gstin: '33AABCM3456R1Z7', state: 'Tamil Nadu', city: 'Chennai', stateId: 's-tn' },
        { name: 'Rahul Sharma', email: 'rahul.sharma@gmail.com', phone: '9876543215', state: 'Tamil Nadu', city: 'Chennai', stateId: 's-tn' },
        { name: 'Priya Iyer', email: 'priya.iyer@gmail.com', phone: '9876543216', state: 'Karnataka', city: 'Bangalore', stateId: 's-ka' },
        { name: 'Karthik Ramesh', email: 'karthik.r@yahoo.com', phone: '9876543217', state: 'Tamil Nadu', city: 'Coimbatore', stateId: 's-tn' },
        { name: 'Anita Krishnan', email: 'anita.k@outlook.com', phone: '9876543218', state: 'Kerala', city: 'Kochi', stateId: 's-kl' },
        { name: 'Vikram Patel', email: 'vikram.patel@gmail.com', phone: '9876543219', state: 'Maharashtra', city: 'Pune', stateId: 's-mh' },
        { name: 'Sneha Reddy', email: 'sneha.reddy@gmail.com', phone: '9876543220', state: 'Telangana', city: 'Hyderabad', stateId: 's-tg' },
    ];
    const customers = [];
    for (const c of customerSpecs) {
        const row = await prisma.customer.create({
            data: {
                name: c.name,
                email: c.email,
                phone: c.phone,
                gstin: c.gstin ?? null,
                status: 'Active',
                billingAddress: {
                    line1: `${Math.floor(Math.random() * 999) + 1} ${c.city} Main Rd`,
                    city: c.city,
                    state: c.state,
                    country: 'India',
                    pincode: '600001',
                    stateId: c.stateId,
                },
                shippingAddress: {
                    line1: `${Math.floor(Math.random() * 999) + 1} ${c.city} Main Rd`,
                    city: c.city,
                    state: c.state,
                    country: 'India',
                    pincode: '600001',
                    stateId: c.stateId,
                },
                userId,
            },
        });
        customers.push({ ...c, id: row.id });
    }
    record('customers', customers.length);
    const supplierSpecs = [
        { name: 'Pinnacle Distributors Pvt Ltd', email: 'sales@pinnacle.in', phone: '9988776601' },
        { name: 'TechSource India', email: 'orders@techsource.in', phone: '9988776602' },
        { name: 'Office Mart', email: 'b2b@officemart.in', phone: '9988776603' },
        { name: 'Cloud Hosting Co', email: 'billing@cloudhost.in', phone: '9988776604' },
        { name: 'Reliable Logistics', email: 'accounts@reliablelog.in', phone: '9988776605' },
    ];
    const suppliers = [];
    for (const s of supplierSpecs) {
        const row = await prisma.supplier.create({
            data: {
                user_id: userId,
                supplier_name: s.name,
                supplier_email: s.email,
                supplier_phone: s.phone,
                balance: 0,
                status: true,
            },
        });
        suppliers.push({ id: row.id, name: s.name });
    }
    record('suppliers', suppliers.length);
    const customerContactIds = [];
    for (const c of customers) {
        const billing = c.billingAddress;
        const contactId = await ensureContact(userId, {
            organisation: c.name,
            email: c.email,
            mobile: c.phone,
            gstin: c.gstin ?? null,
            addressLine1: (billing && billing.line1) || `${c.city} Main Rd`,
            town: c.city,
            region: c.state,
            postcode: '600001',
            legacyCustomerId: c.id,
        });
        customerContactIds.push(contactId);
    }
    const supplierContactIds = [];
    for (let i = 0; i < suppliers.length; i++) {
        const s = suppliers[i];
        const spec = supplierSpecs[i];
        const contactId = await ensureContact(userId, {
            organisation: s.name,
            email: spec.email,
            mobile: spec.phone,
            legacySupplierId: s.id,
        });
        supplierContactIds.push(contactId);
    }
    record('contacts', customerContactIds.length + supplierContactIds.length);
    const vehicleSpecs = [
        { customerIdx: 0, name: 'Company Sedan', make: 'Toyota', model: 'Camry', year: 2022, reg: 'TN-01-AB-1234', vin: 'JT2BF22K1W0123456' },
        { customerIdx: 1, name: 'Executive SUV', make: 'Honda', model: 'CR-V', year: 2023, reg: 'MH-02-CD-5678', vin: 'JHLRD7861YC012345' },
        { customerIdx: 2, name: 'Delivery Van', make: 'Mahindra', model: 'Bolero Pickup', year: 2021, reg: 'KA-03-EF-9012', vin: 'MA1TA2GAKM1A12345' },
        { customerIdx: 4, name: 'Family Hatchback', make: 'Maruti', model: 'Swift', year: 2024, reg: 'TN-04-GH-3456', vin: 'MA3EYDF1SK0123456' },
    ];
    let vehicleCount = 0;
    for (const v of vehicleSpecs) {
        await prisma.vehicle.create({
            data: {
                customerId: customers[v.customerIdx].id,
                userId,
                name: v.name,
                make: v.make,
                model: v.model,
                year: v.year,
                registrationNumber: v.reg,
                vin: v.vin,
                mileage: 25000,
                status: true,
            },
        });
        vehicleCount++;
    }
    record('vehicles', vehicleCount);
    const bankSpecs = [
        {
            accountHoldername: 'Dreams Technologies',
            bankName: 'HDFC Bank',
            branchName: 'MG Road Chennai',
            accountNumber: `DEMO-${(0, crypto_1.randomBytes)(4).toString('hex').toUpperCase()}-01`,
            IFSCCode: 'HDFC0000001',
            accountType: 'current',
            openingBalance: '500000',
        },
        {
            accountHoldername: 'Dreams Technologies',
            bankName: 'ICICI Bank',
            branchName: 'Anna Salai Chennai',
            accountNumber: `DEMO-${(0, crypto_1.randomBytes)(4).toString('hex').toUpperCase()}-02`,
            IFSCCode: 'ICIC0000002',
            accountType: 'savings',
            openingBalance: '150000',
        },
        {
            accountHoldername: 'Dreams Technologies',
            bankName: 'SBI',
            branchName: 'T Nagar Chennai',
            accountNumber: `DEMO-${(0, crypto_1.randomBytes)(4).toString('hex').toUpperCase()}-03`,
            IFSCCode: 'SBIN0000003',
            accountType: 'current',
            openingBalance: '250000',
        },
    ];
    const banks = [];
    for (const b of bankSpecs) {
        const row = await prisma.bankDetail.create({
            data: {
                accountHoldername: b.accountHoldername,
                bankName: b.bankName,
                branchName: b.branchName,
                accountNumber: b.accountNumber,
                IFSCCode: b.IFSCCode,
                accountType: b.accountType,
                openingBalance: D(b.openingBalance),
                currentBalance: D(b.openingBalance),
                userId,
                status: true,
            },
        });
        banks.push({ id: row.id, name: b.bankName, balance: Number(b.openingBalance) });
    }
    record('bankDetails', banks.length);
    const goLiveDate = daysAgo(400);
    await (0, applyPack_1.applyPack)(ledgerTx, { userId, countryCode: 'IN', goLiveDate });
    await prisma.companySettings.update({
        where: { userId },
        data: { ledgerInitialized: true },
    });
    const accountByCode = {};
    for (const a of await prisma.account.findMany({ where: { userId } })) {
        accountByCode[a.code] = a.id;
    }
    record('accounts', Object.keys(accountByCode).length);
    for (const b of banks) {
        if (b.balance <= 0)
            continue;
        await (0, postingEngine_1.post)(ledgerTx, {
            userId,
            sourceType: 'OpeningBalance',
            sourceId: `bank-opening-${b.id}`,
            event: 'opening',
            date: goLiveDate,
            currencyCode: 'BASE',
            isOpeningBalance: true,
            description: `Opening balance — ${b.name}`,
            instructions: [
                { roleKey: 'BANK', side: 'debit', amount: String(b.balance) },
                { roleKey: 'OPENING_BALANCE_EQUITY', side: 'credit', amount: String(b.balance) },
            ],
        });
    }
    record('openingBalanceJEs', banks.length);
    const expCatNames = ['Demo Office Rent', 'Demo Utilities', 'Demo Software & Subscriptions', 'Demo Travel', 'Demo Marketing'];
    const expCats = {};
    for (const name of expCatNames) {
        const row = await prisma.expenseCategory.create({
            data: { title: name, status: true },
        });
        expCats[name] = row.id;
    }
    record('expenseCategories', expCatNames.length);
    const TN_INTRA = [
        { taxRateId: taxRateByName['CGST 9%'].id, name: 'CGST 9%', kind: 'CGST', percent: 9 },
        { taxRateId: taxRateByName['SGST 9%'].id, name: 'SGST 9%', kind: 'SGST', percent: 9 },
    ];
    const INTER = [{ taxRateId: taxRateByName['IGST 18%'].id, name: 'IGST 18%', kind: 'IGST', percent: 18 }];
    function buildLine(productIdx, qty, appliedTaxes) {
        const p = products[productIdx];
        const taxable = round2(qty * p.sell);
        const taxes = appliedTaxes.map((t) => ({
            ...t,
            amount: round2((taxable * t.percent) / 100),
        }));
        const totalTax = round2(taxes.reduce((s, t) => s + t.amount, 0));
        return {
            productId: p.id,
            productName: p.name,
            description: p.name,
            qty,
            rate: p.sell,
            discount: 0,
            taxableAmount: taxable,
            taxes,
            totalTax,
            lineTotal: round2(taxable + totalTax),
        };
    }
    const invoiceSpecs = [
        { customerIdx: 0, items: [buildLine(0, 2, TN_INTRA), buildLine(2, 1, TN_INTRA)], status: 'PAID', daysAgo: 70, dueDateOffset: -55 },
        { customerIdx: 3, items: [buildLine(10, 40, TN_INTRA)], status: 'PAID', daysAgo: 55, dueDateOffset: -40 },
        { customerIdx: 4, items: [buildLine(3, 1, TN_INTRA), buildLine(4, 1, TN_INTRA)], status: 'PAID', daysAgo: 45, dueDateOffset: -30 },
        { customerIdx: 6, items: [buildLine(9, 1, TN_INTRA)], status: 'PAID', daysAgo: 35, dueDateOffset: -20 },
        { customerIdx: 1, items: [buildLine(11, 20, INTER), buildLine(13, 1, INTER)], status: 'PAID', daysAgo: 30, dueDateOffset: -15 },
        { customerIdx: 2, items: [buildLine(12, 1, INTER)], status: 'UNPAID', daysAgo: 15, dueDateOffset: 15 },
        { customerIdx: 7, items: [buildLine(0, 1, INTER), buildLine(3, 1, INTER)], status: 'UNPAID', daysAgo: 10, dueDateOffset: 20 },
        { customerIdx: 5, items: [buildLine(14, 1, INTER), buildLine(11, 8, INTER)], status: 'UNPAID', daysAgo: 5, dueDateOffset: 25 },
        { customerIdx: 8, items: [buildLine(5, 1, INTER), buildLine(6, 2, INTER)], status: 'OVERDUE', daysAgo: 75, dueDateOffset: -45 },
        { customerIdx: 9, items: [buildLine(8, 2, INTER)], status: 'OVERDUE', daysAgo: 80, dueDateOffset: -50 },
        { customerIdx: 0, items: [buildLine(1, 1, TN_INTRA), buildLine(2, 1, TN_INTRA)], status: 'PARTIALLY_PAID', daysAgo: 25, dueDateOffset: -10 },
        { customerIdx: 3, items: [buildLine(13, 1, TN_INTRA)], status: 'PARTIALLY_PAID', daysAgo: 20, dueDateOffset: 5 },
        { customerIdx: 1, items: [buildLine(0, 5, INTER), buildLine(2, 5, INTER)], status: 'SENT', daysAgo: 8, dueDateOffset: 22, invoiceType: 'PROFORMA' },
        { customerIdx: 2, items: [buildLine(14, 1, INTER)], status: 'DRAFT', daysAgo: 6, dueDateOffset: 24, invoiceType: 'PROFORMA' },
    ];
    let invoiceCount = 0;
    let invoicePaymentCount = 0;
    const createdInvoices = [];
    const recurringInvPayments = [];
    let invSeq = 0;
    for (const spec of invoiceSpecs) {
        invSeq += 1;
        const totalTaxable = round2(spec.items.reduce((s, it) => s + it.taxableAmount, 0));
        const totalTax = round2(spec.items.reduce((s, it) => s + it.totalTax, 0));
        const totalAmount = round2(totalTaxable + totalTax);
        const invDate = daysAgo(spec.daysAgo);
        const dueDate = new Date(invDate.getTime() + spec.dueDateOffset * 24 * 60 * 60 * 1000);
        const customer = customers[spec.customerIdx];
        const inv = await prisma.invoice.create({
            data: {
                invoiceNumber: `DEMO-INV-${String(invSeq).padStart(5, '0')}`,
                customerId: customer.id,
                contactId: customerContactIds[spec.customerIdx],
                billToContactId: customerContactIds[spec.customerIdx],
                invoiceDate: invDate,
                dueDate,
                items: spec.items,
                status: spec.status,
                taxableAmount: D(totalTaxable),
                TotalAmount: D(totalAmount),
                vat: D(totalTax),
                userId,
                billFrom: userId,
                billTo: customer.id,
                invoiceType: spec.invoiceType ?? 'INVOICE',
                bankId: banks[0].id,
                notes: 'Auto-generated by full demo seed.',
                termsAndCondition: 'Payment due within terms shown above.',
            },
        });
        createdInvoices.push({ id: inv.id, invoiceNumber: inv.invoiceNumber, customerId: customer.id, contactId: customerContactIds[spec.customerIdx], total: totalAmount, date: invDate, status: spec.status });
        invoiceCount++;
        if ((spec.invoiceType ?? 'INVOICE') === 'INVOICE') {
            await (0, ledgerPosting_1.postInvoiceIssued)(ledgerTx, {
                userId,
                invoiceId: inv.id,
                date: invDate,
                total: String(totalAmount),
                tax: String(totalTax),
            });
        }
        if (spec.status === 'PAID') {
            const pay = await prisma.invoicePayment.create({
                data: {
                    invoiceId: inv.id,
                    amount: D(totalAmount),
                    paymentModeId: pmBankId,
                    bankId: banks[0].id,
                    received_on: new Date(invDate.getTime() + 5 * 24 * 60 * 60 * 1000),
                    notes: 'Full payment received via bank transfer.',
                    received_by: userId,
                },
            });
            await (0, ledgerPosting_1.postInvoicePayment)(ledgerTx, {
                userId,
                invoiceId: inv.id,
                paymentId: pay.id,
                date: pay.received_on,
                amount: String(totalAmount),
                paymentModeSlug: 'bank-transfer',
            });
            invoicePaymentCount++;
        }
        else if (spec.status === 'PARTIALLY_PAID') {
            const half = round2(totalAmount * 0.5);
            const pay = await prisma.invoicePayment.create({
                data: {
                    invoiceId: inv.id,
                    amount: D(half),
                    paymentModeId: pmUpiId,
                    bankId: banks[1].id,
                    received_on: new Date(invDate.getTime() + 3 * 24 * 60 * 60 * 1000),
                    notes: 'Partial payment (50%).',
                    received_by: userId,
                },
            });
            await (0, ledgerPosting_1.postInvoicePayment)(ledgerTx, {
                userId,
                invoiceId: inv.id,
                paymentId: pay.id,
                date: pay.received_on,
                amount: String(half),
                paymentModeSlug: 'upi',
            });
            invoicePaymentCount++;
        }
    }
    const recurringParentItems = [buildLine(12, 1, TN_INTRA)];
    const rpTaxable = round2(recurringParentItems.reduce((s, it) => s + it.taxableAmount, 0));
    const rpTax = round2(recurringParentItems.reduce((s, it) => s + it.totalTax, 0));
    const rpTotal = round2(rpTaxable + rpTax);
    const parentStartOn = daysAgo(90);
    invSeq += 1;
    const recurringParent = await prisma.invoice.create({
        data: {
            invoiceNumber: `DEMO-INV-${String(invSeq).padStart(5, '0')}`,
            customerId: customers[3].id,
            contactId: customerContactIds[3],
            billToContactId: customerContactIds[3],
            invoiceDate: parentStartOn,
            dueDate: new Date(parentStartOn.getTime() + 15 * 24 * 60 * 60 * 1000),
            items: recurringParentItems,
            status: 'PAID',
            taxableAmount: D(rpTaxable),
            TotalAmount: D(rpTotal),
            vat: D(rpTax),
            userId,
            billFrom: userId,
            billTo: customers[3].id,
            bankId: banks[0].id,
            isRecurring: true,
            repeatEvery: 'month',
            startOn: parentStartOn,
            neverExpire: true,
            stopped: false,
            lastRecurringDate: daysAgo(30),
            nextRecurringDate: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000),
            notes: 'Recurring monthly retainer (template).',
        },
    });
    invoiceCount++;
    await (0, ledgerPosting_1.postInvoiceIssued)(ledgerTx, {
        userId,
        invoiceId: recurringParent.id,
        date: parentStartOn,
        total: String(rpTotal),
        tax: String(rpTax),
    });
    {
        const rpPayDate = new Date(parentStartOn.getTime() + 5 * 24 * 60 * 60 * 1000);
        const rpPay = await prisma.invoicePayment.create({
            data: {
                invoiceId: recurringParent.id,
                amount: D(rpTotal),
                paymentModeId: pmBankId,
                bankId: banks[0].id,
                received_on: rpPayDate,
                notes: 'Recurring parent — full payment.',
                received_by: userId,
            },
        });
        await (0, ledgerPosting_1.postInvoicePayment)(ledgerTx, {
            userId,
            invoiceId: recurringParent.id,
            paymentId: rpPay.id,
            date: rpPayDate,
            amount: String(rpTotal),
            paymentModeSlug: 'bank-transfer',
        });
        invoicePaymentCount++;
        recurringInvPayments.push({ paymentId: rpPay.id, amount: rpTotal, date: rpPayDate, invoiceNumber: recurringParent.invoiceNumber });
    }
    for (let i = 0; i < 2; i++) {
        invSeq += 1;
        const childDate = daysAgo(60 - i * 30);
        const child = await prisma.invoice.create({
            data: {
                invoiceNumber: `DEMO-INV-${String(invSeq).padStart(5, '0')}`,
                customerId: customers[3].id,
                contactId: customerContactIds[3],
                billToContactId: customerContactIds[3],
                invoiceDate: childDate,
                dueDate: new Date(childDate.getTime() + 15 * 24 * 60 * 60 * 1000),
                items: recurringParentItems,
                status: 'PAID',
                taxableAmount: D(rpTaxable),
                TotalAmount: D(rpTotal),
                vat: D(rpTax),
                userId,
                billFrom: userId,
                billTo: customers[3].id,
                bankId: banks[0].id,
                parentInvoice: recurringParent.id,
                notes: `Recurring child #${i + 1} of monthly retainer.`,
            },
        });
        await (0, ledgerPosting_1.postInvoiceIssued)(ledgerTx, {
            userId,
            invoiceId: child.id,
            date: childDate,
            total: String(rpTotal),
            tax: String(rpTax),
        });
        const childPayDate = new Date(childDate.getTime() + 5 * 24 * 60 * 60 * 1000);
        const childPay = await prisma.invoicePayment.create({
            data: {
                invoiceId: child.id,
                amount: D(rpTotal),
                paymentModeId: pmBankId,
                bankId: banks[0].id,
                received_on: childPayDate,
                notes: 'Recurring monthly payment.',
                received_by: userId,
            },
        });
        await (0, ledgerPosting_1.postInvoicePayment)(ledgerTx, {
            userId,
            invoiceId: child.id,
            paymentId: childPay.id,
            date: childPayDate,
            amount: String(rpTotal),
            paymentModeSlug: 'bank-transfer',
        });
        invoiceCount++;
        invoicePaymentCount++;
        recurringInvPayments.push({ paymentId: childPay.id, amount: rpTotal, date: childPayDate, invoiceNumber: child.invoiceNumber });
    }
    record('invoices', invoiceCount);
    record('invoicePayments', invoicePaymentCount);
    let purchaseCount = 0;
    const createdPurchases = [];
    const supplierPaymentBankTxns = [];
    for (let i = 0; i < 6; i++) {
        const supplierIdx = i % suppliers.length;
        const supplier = suppliers[supplierIdx];
        const supplierContactId = supplierContactIds[supplierIdx];
        const pProduct = products[(i + 5) % products.length];
        const qty = 5 + i;
        const taxable = round2(qty * pProduct.buy);
        const tax = round2((taxable * 18) / 100);
        const total = round2(taxable + tax);
        const purDate = daysAgo(60 - i * 9);
        const dueDate = new Date(purDate.getTime() + 30 * 24 * 60 * 60 * 1000);
        const statuses = ['paid', 'paid', 'partially_paid', 'pending', 'pending', 'completed'];
        const purchase = await prisma.purchase.create({
            data: {
                purchaseId: `DEMO-PUR-${String(i + 1).padStart(5, '0')}`,
                supplierId: supplier.id,
                contactId: supplierContactId,
                purchaseDate: purDate,
                dueDate,
                status: statuses[i],
                items: [
                    {
                        productId: pProduct.id,
                        productName: pProduct.name,
                        description: pProduct.name,
                        qty,
                        rate: pProduct.buy,
                        discount: 0,
                        taxableAmount: taxable,
                        taxes: [
                            { taxRateId: taxRateByName['IGST 18%'].id, name: 'IGST 18%', kind: 'IGST', percent: 18, amount: tax },
                        ],
                        totalTax: tax,
                        lineTotal: total,
                    },
                ],
                paymentModeId: pmBankId,
                taxableAmount: D(taxable),
                totalDiscount: D(0),
                totalTax: D(tax),
                totalAmount: D(total),
                paidAmount: statuses[i] === 'paid' || statuses[i] === 'completed' ? D(total) : statuses[i] === 'partially_paid' ? D(round2(total / 2)) : D(0),
                balanceAmount: statuses[i] === 'paid' || statuses[i] === 'completed' ? D(0) : statuses[i] === 'partially_paid' ? D(round2(total / 2)) : D(total),
                bankId: banks[i % banks.length].id,
                userId,
                billFrom: userId,
                billTo: userId,
                notes: `Demo purchase from ${supplier.name}.`,
            },
        });
        purchaseCount++;
        createdPurchases.push({
            id: purchase.id,
            purchaseId: purchase.purchaseId,
            supplierName: supplier.name,
            supplierContactId,
            total,
            date: purDate,
            status: statuses[i],
        });
        await (0, ledgerPosting_1.postPurchaseReceived)(ledgerTx, {
            userId,
            purchaseId: purchase.id,
            date: purDate,
            total: String(total),
            tax: String(tax),
            inventoryNet: '0',
            expenseNet: String(taxable),
        });
        if (statuses[i] === 'paid' || statuses[i] === 'completed' || statuses[i] === 'partially_paid') {
            const payAmount = statuses[i] === 'partially_paid' ? round2(total / 2) : total;
            const payDate = new Date(purDate.getTime() + 7 * 24 * 60 * 60 * 1000);
            const sp = await prisma.supplierPayment.create({
                data: {
                    paymentId: `DEMO-PAY-${String(i + 1).padStart(5, '0')}`,
                    purchaseId: purchase.id,
                    supplierId: supplier.id,
                    contactId: supplierContactId,
                    paymentDate: payDate,
                    paymentModeId: pmBankId,
                    sourceType: 'BANK',
                    bankId: banks[i % banks.length].id,
                    amount: payAmount,
                    paidAmount: payAmount,
                    dueAmount: statuses[i] === 'partially_paid' ? round2(total / 2) : 0,
                    notes: `Payment to ${supplier.name}.`,
                    createdBy: userId,
                },
            });
            await (0, ledgerPosting_1.postSupplierPayment)(ledgerTx, {
                userId,
                purchaseId: purchase.id,
                paymentId: sp.id,
                date: payDate,
                amount: String(payAmount),
                sourceType: 'BANK',
                paymentModeSlug: 'bank-transfer',
            });
            supplierPaymentBankTxns.push({
                bankId: banks[i % banks.length].id,
                amount: payAmount,
                date: payDate,
                referenceNo: `DEMO-PAY-${String(i + 1).padStart(5, '0')}`,
                remarks: `Supplier payment: ${supplier.name}`,
                relatedId: sp.id,
            });
        }
    }
    record('purchases', purchaseCount);
    let expenseCount = 0;
    const rentParent = await prisma.expense.create({
        data: {
            expenseId: `DEMO-EXP-${String(1).padStart(5, '0')}`,
            amount: D(45000),
            expenseDate: daysAgo(90),
            paymentModeId: pmBankId,
            paymentStatus: 'PAID',
            description: 'Monthly office rent — Chennai HQ (recurring template).',
            expenseCategoryId: expCats['Demo Office Rent'],
            sourceType: 'BANK',
            bankId: banks[0].id,
            userId,
            isRecurring: true,
            repeatEvery: 'month',
            startOn: daysAgo(90),
            neverExpire: true,
            stopped: false,
            lastRecurringDate: daysAgo(30),
            nextRecurringDate: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000),
        },
    });
    expenseCount++;
    await (0, ledgerPosting_1.postExpense)(ledgerTx, {
        userId,
        expenseId: rentParent.id,
        date: rentParent.expenseDate ?? daysAgo(90),
        total: String(45000),
        tax: '0',
        expenseAccountId: accountByCode['5002'],
        sourceType: 'BANK',
        paymentModeSlug: 'bank-transfer',
    });
    const internetParent = await prisma.expense.create({
        data: {
            expenseId: `DEMO-EXP-${String(2).padStart(5, '0')}`,
            amount: D(3500),
            expenseDate: daysAgo(85),
            paymentModeId: pmUpiId,
            paymentStatus: 'PAID',
            description: 'Monthly internet — leased line (recurring template).',
            expenseCategoryId: expCats['Demo Utilities'],
            sourceType: 'BANK',
            bankId: banks[1].id,
            supplierId: suppliers[3].id,
            contactId: supplierContactIds[3],
            userId,
            isRecurring: true,
            repeatEvery: 'month',
            startOn: daysAgo(85),
            neverExpire: true,
            stopped: false,
            lastRecurringDate: daysAgo(25),
            nextRecurringDate: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000),
        },
    });
    expenseCount++;
    await (0, ledgerPosting_1.postExpense)(ledgerTx, {
        userId,
        expenseId: internetParent.id,
        date: internetParent.expenseDate ?? daysAgo(85),
        total: String(3500),
        tax: '0',
        expenseAccountId: accountByCode['5002'],
        sourceType: 'BANK',
        paymentModeSlug: 'upi',
    });
    for (let i = 0; i < 2; i++) {
        const childDate = daysAgo(60 - i * 30);
        const rentChild = await prisma.expense.create({
            data: {
                expenseId: `DEMO-EXP-${String(3 + i).padStart(5, '0')}`,
                amount: D(45000),
                expenseDate: childDate,
                paymentModeId: pmBankId,
                paymentStatus: 'PAID',
                description: `Monthly office rent — month ${i + 1}.`,
                expenseCategoryId: expCats['Demo Office Rent'],
                sourceType: 'BANK',
                bankId: banks[0].id,
                userId,
                parentExpense: rentParent.id,
            },
        });
        await (0, ledgerPosting_1.postExpense)(ledgerTx, {
            userId,
            expenseId: rentChild.id,
            date: childDate,
            total: String(45000),
            tax: '0',
            expenseAccountId: accountByCode['5002'],
            sourceType: 'BANK',
            paymentModeSlug: 'bank-transfer',
        });
        expenseCount++;
    }
    const internetChild = await prisma.expense.create({
        data: {
            expenseId: `DEMO-EXP-${String(5).padStart(5, '0')}`,
            amount: D(3500),
            expenseDate: daysAgo(55),
            paymentModeId: pmUpiId,
            paymentStatus: 'PAID',
            description: 'Monthly internet — last month.',
            expenseCategoryId: expCats['Demo Utilities'],
            sourceType: 'BANK',
            bankId: banks[1].id,
            supplierId: suppliers[3].id,
            contactId: supplierContactIds[3],
            userId,
            parentExpense: internetParent.id,
        },
    });
    await (0, ledgerPosting_1.postExpense)(ledgerTx, {
        userId,
        expenseId: internetChild.id,
        date: daysAgo(55),
        total: String(3500),
        tax: '0',
        expenseAccountId: accountByCode['5002'],
        sourceType: 'BANK',
        paymentModeSlug: 'upi',
    });
    expenseCount++;
    const oneOffSpecs = [
        { amt: 12500, cat: 'Demo Software & Subscriptions', desc: 'Adobe Creative Cloud annual subscription', supp: 3, status: 'PAID', pm: pmCardId, days: 50 },
        { amt: 8500, cat: 'Demo Travel', desc: 'Client visit Mumbai — flight + cab', supp: null, status: 'PAID', pm: pmCardId, days: 40 },
        { amt: 22000, cat: 'Demo Marketing', desc: 'Q1 digital marketing campaign', supp: null, status: 'PAID', pm: pmBankId, days: 38 },
        { amt: 1850, cat: 'Demo Utilities', desc: 'Electricity bill', supp: null, status: 'PAID', pm: pmUpiId, days: 22 },
        { amt: 5400, cat: 'Demo Software & Subscriptions', desc: 'GitHub Enterprise — 1 month', supp: null, status: 'PAID', pm: pmCardId, days: 18 },
        { amt: 6700, cat: 'Demo Travel', desc: 'Client visit Bangalore — train + hotel', supp: null, status: 'PENDING', pm: pmCardId, days: 8 },
        { amt: 15000, cat: 'Demo Marketing', desc: 'Social media boost (LinkedIn ads)', supp: null, status: 'PENDING', pm: pmCardId, days: 3 },
    ];
    for (let i = 0; i < oneOffSpecs.length; i++) {
        const o = oneOffSpecs[i];
        const oneOff = await prisma.expense.create({
            data: {
                expenseId: `DEMO-EXP-${String(6 + i).padStart(5, '0')}`,
                amount: D(o.amt),
                expenseDate: daysAgo(o.days),
                paymentModeId: o.pm,
                paymentStatus: o.status,
                description: o.desc,
                expenseCategoryId: expCats[o.cat],
                sourceType: 'BANK',
                bankId: banks[i % banks.length].id,
                supplierId: o.supp !== null ? suppliers[o.supp].id : null,
                contactId: o.supp !== null ? supplierContactIds[o.supp] : null,
                userId,
            },
        });
        if (o.status === 'PAID') {
            await (0, ledgerPosting_1.postExpense)(ledgerTx, {
                userId,
                expenseId: oneOff.id,
                date: daysAgo(o.days),
                total: String(o.amt),
                tax: '0',
                expenseAccountId: accountByCode['5002'],
                sourceType: 'BANK',
                paymentModeSlug: 'bank-transfer',
            });
        }
        expenseCount++;
    }
    record('expenses', expenseCount);
    const quotationSpecs = [
        { customerIdx: 0, items: [buildLine(0, 3, TN_INTRA), buildLine(2, 2, TN_INTRA)], status: 'accepted', daysAgo: 60, expiryOffsetDays: 30 },
        { customerIdx: 1, items: [buildLine(11, 25, INTER), buildLine(13, 1, INTER)], status: 'sent', daysAgo: 28, expiryOffsetDays: 30 },
        { customerIdx: 2, items: [buildLine(12, 1, INTER), buildLine(14, 1, INTER)], status: 'sent', daysAgo: 14, expiryOffsetDays: 30 },
        { customerIdx: 5, items: [buildLine(3, 2, INTER), buildLine(4, 2, INTER)], status: 'declined', daysAgo: 50, expiryOffsetDays: 30 },
        { customerIdx: 7, items: [buildLine(7, 4, INTER)], status: 'draft', daysAgo: 4, expiryOffsetDays: 30 },
    ];
    let quotationCount = 0;
    for (let i = 0; i < quotationSpecs.length; i++) {
        const spec = quotationSpecs[i];
        const totalTaxable = round2(spec.items.reduce((s, it) => s + it.taxableAmount, 0));
        const totalTax = round2(spec.items.reduce((s, it) => s + it.totalTax, 0));
        const totalAmount = round2(totalTaxable + totalTax);
        const qDate = daysAgo(spec.daysAgo);
        const expiry = new Date(qDate.getTime() + spec.expiryOffsetDays * 24 * 60 * 60 * 1000);
        const customer = customers[spec.customerIdx];
        await prisma.quotation.create({
            data: {
                quotationId: `DEMO-QT-${String(i + 1).padStart(6, '0')}`,
                customerId: customer.id,
                contactId: customerContactIds[spec.customerIdx],
                billToContactId: customerContactIds[spec.customerIdx],
                quotationDate: qDate,
                expiryDate: expiry,
                items: spec.items,
                status: spec.status,
                paymentTerms: 'Net 30',
                taxableAmount: D(totalTaxable),
                TotalAmount: D(totalAmount),
                vat: D(totalTax),
                userId,
                billFrom: userId,
                billTo: customer.id,
                bankId: banks[0].id,
                notes: 'Auto-generated by full demo seed.',
                termsAndCondition: 'Quote valid until expiry date.',
            },
        });
        quotationCount++;
    }
    record('quotations', quotationCount);
    let creditNoteCount = 0;
    const paidInvoicesForCN = createdInvoices.filter((i) => i.status === 'PAID').slice(0, 3);
    const cnStatuses = ['PENDING', 'PAID', 'CANCELLED'];
    const cnReasons = ['RETURN', 'DAMAGED_GOODS', 'OVERCHARGE'];
    for (let i = 0; i < paidInvoicesForCN.length; i++) {
        const inv = paidInvoicesForCN[i];
        const taxable = round2(inv.total * 0.18);
        const tax = round2(taxable * 0.18);
        const total = round2(taxable + tax);
        const cnDate = new Date(inv.date.getTime() + 14 * 24 * 60 * 60 * 1000);
        const cn = await prisma.creditNote.create({
            data: {
                creditNoteNumber: `DEMO-CN-${String(i + 1).padStart(6, '0')}`,
                invoiceId: inv.id,
                customerId: inv.customerId,
                contactId: inv.contactId,
                billToContactId: inv.contactId,
                creditNoteDate: cnDate,
                referenceNo: inv.invoiceNumber,
                reason: cnReasons[i],
                description: `Credit note for ${inv.invoiceNumber}.`,
                items: [
                    {
                        productId: products[0].id,
                        productName: products[0].name,
                        description: 'Adjustment',
                        qty: 1,
                        rate: taxable,
                        discount: 0,
                        taxableAmount: taxable,
                        taxes: [{ taxRateId: taxRateByName['IGST 18%'].id, name: 'IGST 18%', kind: 'IGST', percent: 18, amount: tax }],
                        totalTax: tax,
                        lineTotal: total,
                    },
                ],
                status: cnStatuses[i],
                refund_method: i === 1 ? 'BANK_TRANSFER' : 'CREDIT_TO_ACCOUNT',
                taxableAmount: D(taxable),
                totalAmount: D(total),
                vat: D(tax),
                bankId: banks[0].id,
                notes: 'Auto-generated by full demo seed.',
                userId,
                billFrom: userId,
                billTo: inv.customerId,
                appliedToInvoice: inv.id,
                appliedDate: new Date(inv.date.getTime() + 15 * 24 * 60 * 60 * 1000),
            },
        });
        if (cnStatuses[i] !== 'CANCELLED') {
            await (0, ledgerPosting_1.postCreditNoteIssued)(ledgerTx, {
                userId,
                creditNoteId: cn.id,
                date: cnDate,
                total: String(total),
                tax: String(tax),
            });
        }
        creditNoteCount++;
    }
    record('creditNotes', creditNoteCount);
    let challanCount = 0;
    const invoicesForDC = createdInvoices.slice(0, 4);
    const dcStatuses = ['DELIVERED', 'DELIVERED', 'PENDING', 'DRAFT'];
    for (let i = 0; i < invoicesForDC.length; i++) {
        const inv = invoicesForDC[i];
        const taxable = round2(inv.total / 1.18);
        const tax = round2(inv.total - taxable);
        await prisma.deliveryChallan.create({
            data: {
                challanNumber: `DEMO-DC-${String(i + 1).padStart(6, '0')}`,
                invoiceId: inv.id,
                customerId: inv.customerId,
                contactId: inv.contactId,
                billToContactId: inv.contactId,
                challanDate: new Date(inv.date.getTime() + 1 * 24 * 60 * 60 * 1000),
                referenceNo: inv.invoiceNumber,
                items: [
                    {
                        productId: products[0].id,
                        productName: products[0].name,
                        description: 'Goods delivery',
                        qty: 1,
                        rate: taxable,
                        discount: 0,
                        taxableAmount: taxable,
                        taxes: [{ taxRateId: taxRateByName['IGST 18%'].id, name: 'IGST 18%', kind: 'IGST', percent: 18, amount: tax }],
                        totalTax: tax,
                        lineTotal: inv.total,
                    },
                ],
                status: dcStatuses[i],
                taxableAmount: D(taxable),
                totalAmount: D(inv.total),
                vat: D(tax),
                bankId: banks[0].id,
                notes: 'Auto-generated by full demo seed.',
                termsAndCondition: 'Please verify goods at delivery.',
                userId,
                billFrom: userId,
                billTo: inv.customerId,
                receivedBy: dcStatuses[i] === 'DELIVERED' ? 'Customer Representative' : '',
                receivedDate: dcStatuses[i] === 'DELIVERED' ? new Date(inv.date.getTime() + 2 * 24 * 60 * 60 * 1000) : null,
            },
        });
        challanCount++;
    }
    record('deliveryChallans', challanCount);
    let purchaseOrderCount = 0;
    const poStatuses = ['new', 'pending', 'pending', 'completed', 'completed'];
    for (let i = 0; i < 5; i++) {
        const poSupplierIdx = i % suppliers.length;
        const pProduct = products[(i + 2) % products.length];
        const qty = 8 + i * 2;
        const taxable = round2(qty * pProduct.buy);
        const tax = round2((taxable * 18) / 100);
        const total = round2(taxable + tax);
        const poDate = daysAgo(50 - i * 8);
        const dueDate = new Date(poDate.getTime() + 21 * 24 * 60 * 60 * 1000);
        await prisma.purchaseOrder.create({
            data: {
                purchaseOrderId: `DEMO-PO-${String(i + 1).padStart(6, '0')}`,
                supplierId: suppliers[poSupplierIdx].id,
                contactId: supplierContactIds[poSupplierIdx],
                purchaseOrderDate: poDate,
                dueDate,
                status: poStatuses[i],
                paymentMode: 'BANK_TRANSFER',
                items: [
                    {
                        productId: pProduct.id,
                        productName: pProduct.name,
                        description: pProduct.name,
                        qty,
                        rate: pProduct.buy,
                        discount: 0,
                        taxableAmount: taxable,
                        taxes: [{ taxRateId: taxRateByName['IGST 18%'].id, name: 'IGST 18%', kind: 'IGST', percent: 18, amount: tax }],
                        totalTax: tax,
                        lineTotal: total,
                    },
                ],
                taxableAmount: D(taxable),
                totalDiscount: D(0),
                vat: D(tax),
                TotalAmount: D(total),
                bankId: banks[i % banks.length].id,
                userId,
                billFrom: userId,
                billTo: userId,
                notes: `Demo PO for ${pProduct.name}.`,
                termsAndCondition: 'Delivery within 21 days.',
            },
        });
        purchaseOrderCount++;
    }
    record('purchaseOrders', purchaseOrderCount);
    let debitNoteCount = 0;
    const purchasesForDN = createdPurchases.slice(0, 3);
    const dnStatuses = ['new', 'pending', 'paid'];
    for (let i = 0; i < purchasesForDN.length; i++) {
        const pur = purchasesForDN[i];
        const taxable = round2(pur.total * 0.13);
        const tax = round2(taxable * 0.18);
        const total = round2(taxable + tax);
        await prisma.debitNote.create({
            data: {
                debitNoteId: `DEMO-DN-${String(i + 1).padStart(6, '0')}`,
                purchaseId: pur.id,
                contactId: pur.supplierContactId,
                billToContactId: pur.supplierContactId,
                debitNoteDate: new Date(pur.date.getTime() + 10 * 24 * 60 * 60 * 1000),
                dueDate: new Date(pur.date.getTime() + 40 * 24 * 60 * 60 * 1000),
                referenceNo: pur.purchaseId,
                items: [
                    {
                        productId: products[0].id,
                        productName: products[0].name,
                        description: 'Return / pricing adjustment',
                        qty: 1,
                        rate: taxable,
                        discount: 0,
                        taxableAmount: taxable,
                        taxes: [{ taxRateId: taxRateByName['IGST 18%'].id, name: 'IGST 18%', kind: 'IGST', percent: 18, amount: tax }],
                        totalTax: tax,
                        lineTotal: total,
                    },
                ],
                status: dnStatuses[i],
                paymentModeId: pmBankId,
                taxableAmount: D(taxable),
                totalDiscount: D(0),
                totalTax: D(tax),
                totalAmount: D(total),
                paidAmount: dnStatuses[i] === 'paid' ? D(total) : D(0),
                balanceAmount: dnStatuses[i] === 'paid' ? D(0) : D(total),
                bankId: banks[0].id,
                notes: `Debit note against ${pur.purchaseId}: ${pur.supplierName}.`,
                userId,
                createdBy: userId,
                billFrom: userId,
            },
        });
        debitNoteCount++;
    }
    record('debitNotes', debitNoteCount);
    const pcOpening = 5000;
    const pcRow = await prisma.pettyCash.create({
        data: {
            openingBalance: D(pcOpening),
            currentBalance: D(pcOpening),
            asOnDate: daysAgo(60),
        },
    });
    const pcTxSpecs = [
        { type: 'ADD', amount: 10000, relatedType: 'BANK', relatedId: banks[0].id, remarks: 'DEMO-PC-TOPUP-001 Top-up from HDFC', days: 55 },
        { type: 'SPEND', amount: 450, relatedType: 'EXPENSE', relatedId: expCats['Demo Utilities'], remarks: 'DEMO-PC-001 Office tea/snacks', days: 50 },
        { type: 'SPEND', amount: 1200, relatedType: 'EXPENSE', relatedId: expCats['Demo Travel'], remarks: 'DEMO-PC-002 Local courier charges', days: 45 },
        { type: 'SPEND', amount: 800, relatedType: 'EXPENSE', relatedId: expCats['Demo Utilities'], remarks: 'DEMO-PC-003 Office cleaning supplies', days: 40 },
        { type: 'ADD', amount: 5000, relatedType: 'BANK', relatedId: banks[0].id, remarks: 'DEMO-PC-TOPUP-002 Top-up from HDFC', days: 32 },
        { type: 'SPEND', amount: 2200, relatedType: 'EXPENSE', relatedId: expCats['Demo Travel'], remarks: 'DEMO-PC-004 Auto rickshaw fares', days: 25 },
        { type: 'SPEND', amount: 350, relatedType: 'EXPENSE', relatedId: expCats['Demo Office Rent'], remarks: 'DEMO-PC-005 Photocopy/printing', days: 18 },
        { type: 'RETURN', amount: 500, relatedType: 'PETTY_CASH', relatedId: pcRow.id, remarks: 'DEMO-PC-RET-001 Unused advance returned', days: 10 },
    ];
    let pcBalance = pcOpening;
    let pettyCashTxCount = 0;
    for (const t of pcTxSpecs) {
        const before = pcBalance;
        const after = round2(t.type === 'SPEND' ? before - t.amount : before + t.amount);
        await prisma.pettyCashTransaction.create({
            data: {
                pettyCashId: pcRow.id,
                transactionDate: daysAgo(t.days),
                transactionType: t.type,
                amount: D(t.amount),
                balanceBefore: D(before),
                balanceAfter: D(after),
                remarks: t.remarks,
                relatedType: t.relatedType,
                relatedId: t.relatedId,
            },
        });
        pcBalance = after;
        pettyCashTxCount++;
    }
    await prisma.pettyCash.update({
        where: { id: pcRow.id },
        data: { currentBalance: D(pcBalance), asOnDate: new Date() },
    });
    record('pettyCash', 1);
    record('pettyCashTransactions', pettyCashTxCount);
    await prisma.journalEntry.create({
        data: {
            userId,
            entryNumber: 'DEMO-JE-00001',
            entryDate: daysAgo(85),
            description: 'Owner contribution — initial capital',
            reference: 'OPEN-001',
            isPosted: true,
            lines: {
                create: [
                    { accountId: accountByCode['1001'], debit: D(100000), credit: D(0), description: 'Cash deposit' },
                    { accountId: accountByCode['3050'], debit: D(0), credit: D(100000), description: 'Owner equity' },
                ],
            },
        },
    });
    await prisma.journalEntry.create({
        data: {
            userId,
            entryNumber: 'DEMO-JE-00002',
            entryDate: daysAgo(60),
            description: 'Prepaid rent for Q2',
            reference: 'JE-RENT-Q2',
            isPosted: true,
            lines: {
                create: [
                    { accountId: accountByCode['5002'], debit: D(45000), credit: D(0), description: 'Rent expense' },
                    { accountId: accountByCode['1001'], debit: D(0), credit: D(45000), description: 'Paid from cash' },
                ],
            },
        },
    });
    await prisma.journalEntry.create({
        data: {
            userId,
            entryNumber: 'DEMO-JE-00003',
            entryDate: daysAgo(45),
            description: 'Cash deposit to bank',
            reference: 'JE-DEPOSIT-001',
            isPosted: true,
            lines: {
                create: [
                    { accountId: accountByCode['1002'], debit: D(250000), credit: D(0), description: 'Bank account' },
                    { accountId: accountByCode['1001'], debit: D(0), credit: D(250000), description: 'Cash on hand' },
                ],
            },
        },
    });
    record('journalEntries', 3);
    const bankBalances = {};
    for (const b of banks)
        bankBalances[b.id] = b.balance;
    let txCount = 0;
    let txIdx = 0;
    for (const inv of createdInvoices) {
        if (inv.status === 'PAID' || inv.status === 'PARTIALLY_PAID') {
            const bankId = banks[txIdx % banks.length].id;
            const amount = inv.status === 'PARTIALLY_PAID' ? round2(inv.total / 2) : inv.total;
            const before = bankBalances[bankId];
            const after = round2(before + amount);
            await prisma.bankTransaction.create({
                data: {
                    bankAccountId: bankId,
                    transactionDate: new Date(inv.date.getTime() + 5 * 24 * 60 * 60 * 1000),
                    type: 'DEPOSIT',
                    amount: D(amount),
                    balanceBefore: D(before),
                    balanceAfter: D(after),
                    paymentModeId: pmBankId,
                    referenceNo: inv.invoiceNumber,
                    remarks: `Payment received for ${inv.invoiceNumber}`,
                    relatedType: 'INVOICE_PAYMENT',
                    relatedId: inv.id,
                    explainStatus: 'EXPLAINED',
                    isReconciled: txIdx % 3 !== 0,
                    reconciledBy: txIdx % 3 !== 0 ? userId : null,
                    reconciliationDate: txIdx % 3 !== 0 ? new Date(inv.date.getTime() + 6 * 24 * 60 * 60 * 1000) : null,
                },
            });
            bankBalances[bankId] = after;
            txCount++;
            txIdx++;
        }
    }
    for (const rp of recurringInvPayments) {
        const bankId = banks[0].id;
        const before = bankBalances[bankId];
        const after = round2(before + rp.amount);
        await prisma.bankTransaction.create({
            data: {
                bankAccountId: bankId,
                transactionDate: rp.date,
                type: 'DEPOSIT',
                amount: D(rp.amount),
                balanceBefore: D(before),
                balanceAfter: D(after),
                paymentModeId: pmBankId,
                referenceNo: rp.invoiceNumber,
                remarks: `Payment received for ${rp.invoiceNumber}`,
                relatedType: 'INVOICE_PAYMENT',
                relatedId: rp.paymentId,
                explainStatus: 'EXPLAINED',
                isReconciled: true,
                reconciledBy: userId,
            },
        });
        bankBalances[bankId] = after;
        txCount++;
    }
    const paidExpenses = await prisma.expense.findMany({
        where: { userId, paymentStatus: 'PAID' },
        take: 12,
    });
    for (let i = 0; i < paidExpenses.length; i++) {
        const e = paidExpenses[i];
        const bankId = e.bankId ?? banks[0].id;
        const amount = Number(e.amount);
        const before = bankBalances[bankId] ?? banks[0].balance;
        const after = round2(before - amount);
        await prisma.bankTransaction.create({
            data: {
                bankAccountId: bankId,
                transactionDate: e.expenseDate,
                type: 'WITHDRAWAL',
                amount: D(amount),
                balanceBefore: D(before),
                balanceAfter: D(after),
                paymentModeId: e.paymentModeId ?? pmBankId,
                referenceNo: e.expenseId,
                remarks: `Expense: ${e.description}`,
                relatedType: 'EXPENSE',
                relatedId: e.id,
                explainStatus: 'EXPLAINED',
                isReconciled: i % 2 === 0,
                reconciledBy: i % 2 === 0 ? userId : null,
            },
        });
        bankBalances[bankId] = after;
        txCount++;
    }
    for (const sp of supplierPaymentBankTxns) {
        const before = bankBalances[sp.bankId] ?? banks[0].balance;
        const after = round2(before - sp.amount);
        await prisma.bankTransaction.create({
            data: {
                bankAccountId: sp.bankId,
                transactionDate: sp.date,
                type: 'WITHDRAWAL',
                amount: D(sp.amount),
                balanceBefore: D(before),
                balanceAfter: D(after),
                paymentModeId: pmBankId,
                referenceNo: sp.referenceNo,
                remarks: sp.remarks,
                relatedType: 'SUPPLIER_PAYMENT',
                relatedId: sp.relatedId,
                explainStatus: 'EXPLAINED',
                isReconciled: false,
            },
        });
        bankBalances[sp.bankId] = after;
        txCount++;
    }
    for (let i = 0; i < 12; i++) {
        const bankId = banks[i % banks.length].id;
        const isDeposit = i % 2 === 0;
        const amount = round2(2000 + i * 500);
        const before = bankBalances[bankId] ?? banks[0].balance;
        const after = isDeposit ? round2(before + amount) : round2(before - amount);
        const txnDate = daysAgo(80 - i * 5);
        await prisma.bankTransaction.create({
            data: {
                bankAccountId: bankId,
                transactionDate: txnDate,
                type: isDeposit ? 'DEPOSIT' : 'WITHDRAWAL',
                amount: D(amount),
                balanceBefore: D(before),
                balanceAfter: D(after),
                paymentModeId: pmCashId,
                referenceNo: `DEMO-BT-MANUAL-${String(i + 1).padStart(3, '0')}`,
                remarks: isDeposit ? 'Cash deposit (manual)' : 'Cash withdrawal (manual)',
                relatedType: 'MANUAL',
                explainStatus: 'EXPLAINED',
                isReconciled: i < 4,
                reconciledBy: i < 4 ? userId : null,
            },
        });
        bankBalances[bankId] = after;
        txCount++;
        await (0, postingEngine_1.post)(ledgerTx, {
            userId,
            sourceType: 'BankTransaction',
            sourceId: `manual-${i}`,
            event: 'manual',
            date: txnDate,
            currencyCode: 'BASE',
            description: isDeposit ? 'Cash deposit (manual)' : 'Cash withdrawal (manual)',
            instructions: isDeposit
                ? [
                    { roleKey: 'BANK', side: 'debit', amount: String(amount) },
                    { roleKey: 'OPENING_BALANCE_EQUITY', side: 'credit', amount: String(amount) },
                ]
                : [
                    { roleKey: 'OPENING_BALANCE_EQUITY', side: 'debit', amount: String(amount) },
                    { roleKey: 'BANK', side: 'credit', amount: String(amount) },
                ],
        });
    }
    for (const b of banks) {
        await prisma.bankDetail.update({
            where: { id: b.id },
            data: { currentBalance: D(bankBalances[b.id] ?? b.balance) },
        });
    }
    record('bankTransactions', txCount);
    let ptCount = 0;
    const paidInvoices = createdInvoices.filter((i) => i.status === 'PAID').slice(0, 3);
    for (let i = 0; i < paidInvoices.length; i++) {
        const inv = paidInvoices[i];
        await prisma.paymentTransaction.create({
            data: {
                userId,
                invoiceId: inv.id,
                kind: 'OFFLINE',
                status: 'CAPTURED',
                amount: D(inv.total),
                currency: 'INR',
                gatewayOrderId: `DEMO-ORD-${(0, crypto_1.randomBytes)(4).toString('hex').toUpperCase()}`,
                gatewayPaymentId: `DEMO-PAY-${(0, crypto_1.randomBytes)(4).toString('hex').toUpperCase()}`,
                metadata: { source: 'demo-seed', invoiceNumber: inv.invoiceNumber },
            },
        });
        ptCount++;
    }
    const unpaidInvoice = createdInvoices.find((i) => i.status === 'UNPAID');
    if (unpaidInvoice) {
        await prisma.paymentTransaction.create({
            data: {
                userId,
                invoiceId: unpaidInvoice.id,
                kind: 'RAZORPAY',
                status: 'CREATED',
                amount: D(unpaidInvoice.total),
                currency: 'INR',
                gatewayOrderId: `order_DEMO${(0, crypto_1.randomBytes)(6).toString('hex').toUpperCase()}`,
                metadata: { source: 'demo-seed', invoiceNumber: unpaidInvoice.invoiceNumber, mock: true },
            },
        });
        ptCount++;
    }
    record('paymentTransactions', ptCount);
    let eInvCount = 0;
    const b2bPaid = createdInvoices.filter((i) => i.status === 'PAID').slice(0, 4);
    for (const inv of b2bPaid) {
        const irn = (0, crypto_1.randomBytes)(32).toString('hex');
        const ackNo = String(Math.floor(Math.random() * 1e15)).padStart(15, '0');
        await prisma.eInvoiceRecord.create({
            data: {
                userId,
                invoiceId: inv.id,
                irn,
                ackNo,
                ackDate: new Date(inv.date.getTime() + 1 * 24 * 60 * 60 * 1000),
                signedInvoice: `MOCK_SIGNED_INV_${inv.invoiceNumber}`,
                signedQRCode: `MOCK_QR_${irn.slice(0, 16)}`,
                status: 'GENERATED',
                provider: 'mock',
                metadata: { provider: 'mock', invoiceNumber: inv.invoiceNumber },
            },
        });
        eInvCount++;
    }
    record('eInvoices', eInvCount);
    const aprStart = new Date('2026-04-01T00:00:00.000Z');
    const aprEnd = new Date('2026-04-30T23:59:59.999Z');
    const marStart = new Date('2026-03-01T00:00:00.000Z');
    const marEnd = new Date('2026-03-31T23:59:59.999Z');
    await prisma.accountingPeriod.create({
        data: { userId, name: 'April 2026', startDate: aprStart, endDate: aprEnd, isLocked: false },
    });
    await prisma.accountingPeriod.create({
        data: { userId, name: 'March 2026', startDate: marStart, endDate: marEnd, isLocked: true, lockedAt: daysAgo(20), lockedBy: userId },
    });
    record('accountingPeriods', 2);
    const budgetSpecs = [
        { code: '4001', amount: 1500000 },
        { code: '5002', amount: 900000 },
        { code: '5001', amount: 350000 },
    ];
    let budgetCount = 0;
    for (const b of budgetSpecs) {
        const accountId = accountByCode[b.code];
        if (!accountId)
            continue;
        await prisma.budget.create({
            data: {
                userId,
                accountId,
                periodStart: aprStart,
                periodEnd: aprEnd,
                amount: D(b.amount),
            },
        });
        budgetCount++;
    }
    record('budgets', budgetCount);
    await prisma.companySettings.update({
        where: { userId },
        data: { approvalsEnabled: true },
    });
    const pendingPurchases = createdPurchases.slice(0, 2);
    for (const pur of pendingPurchases) {
        await prisma.purchase.update({
            where: { id: pur.id },
            data: { approvalStatus: 'PENDING' },
        });
    }
    record('approvalsPending', pendingPurchases.length);
    await prisma.gatewayConfig.upsert({
        where: { userId_kind: { userId, kind: 'OFFLINE' } },
        update: { enabled: true, config: { instructions: 'Bank transfer to account number on invoice.' } },
        create: {
            userId,
            kind: 'OFFLINE',
            enabled: true,
            config: { instructions: 'Bank transfer to account number on invoice.' },
            livemode: false,
        },
    });
    record('gatewayConfigs', 1);
    await prisma.messagingConfig.upsert({
        where: { userId },
        update: {
            whatsappEnabled: false,
            defaultTemplate: 'Hi {{customer_name}}, your invoice {{invoice_number}} of {{amount}} is due on {{due_date}}.',
        },
        create: {
            userId,
            whatsappEnabled: false,
            defaultTemplate: 'Hi {{customer_name}}, your invoice {{invoice_number}} of {{amount}} is due on {{due_date}}.',
        },
    });
    record('messagingConfigs', 1);
    await prisma.aiConfig.upsert({
        where: { userId },
        update: {
            provider: 'MOCK',
            enabled: true,
            extractionModel: 'mock-extract-v1',
            chatModel: 'mock-chat-v1',
            monthlyBudgetUsd: D(25),
        },
        create: {
            userId,
            provider: 'MOCK',
            enabled: true,
            extractionModel: 'mock-extract-v1',
            chatModel: 'mock-chat-v1',
            monthlyBudgetUsd: D(25),
        },
    });
    record('aiConfigs', 1);
    const usageSeed = [
        { day: 13, feature: 'chat', cost: 0.0049, inTok: 1200, outTok: 220 },
        { day: 12, feature: 'extraction', cost: 0.0031, inTok: 1800, outTok: 140 },
        { day: 10, feature: 'chat', cost: 0.0052, inTok: 1350, outTok: 250 },
        { day: 8, feature: 'extraction', cost: 0.0029, inTok: 1700, outTok: 130 },
        { day: 6, feature: 'chat', cost: 0.0061, inTok: 1500, outTok: 310 },
        { day: 4, feature: 'extraction', cost: 0.0033, inTok: 1900, outTok: 150 },
        { day: 2, feature: 'chat', cost: 0.0047, inTok: 1180, outTok: 210 },
        { day: 1, feature: 'chat', cost: 0.0055, inTok: 1420, outTok: 270 },
    ];
    let aiUsageCount = 0;
    for (const u of usageSeed) {
        await prisma.aiUsageLog.create({
            data: {
                userId,
                feature: u.feature,
                provider: 'MOCK',
                model: u.feature === 'extraction' ? 'mock-extract-v1' : 'mock-chat-v1',
                inputTokens: u.inTok,
                outputTokens: u.outTok,
                costUsd: D(u.cost),
                createdAt: daysAgo(u.day),
            },
        });
        aiUsageCount++;
    }
    record('aiUsageLogs', aiUsageCount);
    const acmeExtracted = {
        vendorName: 'Acme Office Supplies',
        vendorGstin: '33ABCDE1234F1Z5',
        invoiceNumber: 'ACME-2026-0419',
        invoiceDate: daysAgo(12).toISOString().slice(0, 10),
        dueDate: daysAgo(-18).toISOString().slice(0, 10),
        currency: 'INR',
        lineItems: [
            { description: 'Printer Paper A4 ream', quantity: 10, unitPrice: 400, amount: 4000 },
            { description: 'HP 805 Ink Cartridge', quantity: 4, unitPrice: 1500, amount: 6000 },
            { description: 'A4 File Folders', quantity: 20, unitPrice: 100, amount: 2000 },
        ],
        taxBreakdown: [
            { label: 'CGST', rate: 9, amount: 1080 },
            { label: 'SGST', rate: 9, amount: 1080 },
        ],
        subtotal: 12000,
        total: 14160,
        notes: 'Net 30 terms.',
        _confidence: 0.95,
    };
    const linkedPurchase = createdPurchases[0];
    let aiJobCount = 0;
    await prisma.aiExtractionJob.create({
        data: {
            userId,
            sourceFilePath: 'uploads/ai-jobs/demo-acme-bill.pdf',
            mimeType: 'application/pdf',
            status: 'CONFIRMED',
            extractedData: acmeExtracted,
            rawResponse: JSON.stringify(acmeExtracted),
            confidence: D(0.95),
            costUsd: D(0.0031),
            resultingPurchaseId: linkedPurchase ? linkedPurchase.id : null,
            createdAt: daysAgo(12),
        },
    });
    aiJobCount++;
    const pendingExtracted = {
        vendorName: 'Stationery World Pvt Ltd',
        vendorGstin: '29XYZAB5678C1Z2',
        invoiceNumber: 'SW-INV-7741',
        invoiceDate: daysAgo(3).toISOString().slice(0, 10),
        dueDate: daysAgo(-27).toISOString().slice(0, 10),
        currency: 'INR',
        lineItems: [
            { description: 'Whiteboard Markers (box of 12)', quantity: 5, unitPrice: 600, amount: 3000 },
            { description: 'Sticky Notes (pack of 10)', quantity: 8, unitPrice: 250, amount: 2000 },
        ],
        taxBreakdown: [
            { label: 'CGST', rate: 9, amount: 450 },
            { label: 'SGST', rate: 9, amount: 450 },
        ],
        subtotal: 5000,
        total: 5900,
        notes: 'Awaiting confirmation.',
        _confidence: 0.88,
    };
    await prisma.aiExtractionJob.create({
        data: {
            userId,
            sourceFilePath: 'uploads/ai-jobs/demo-stationery-bill.jpg',
            mimeType: 'image/jpeg',
            status: 'EXTRACTED',
            extractedData: pendingExtracted,
            rawResponse: JSON.stringify(pendingExtracted),
            confidence: D(0.88),
            costUsd: D(0.0029),
            createdAt: daysAgo(3),
        },
    });
    aiJobCount++;
    record('aiExtractionJobs', aiJobCount);
    let aiSessionCount = 0;
    let aiMessageCount = 0;
    const session1 = await prisma.aiChatSession.create({
        data: {
            userId,
            title: 'How much GST do I owe this quarter?',
            createdAt: daysAgo(6),
            updatedAt: daysAgo(6),
        },
    });
    aiSessionCount++;
    const s1Messages = [
        {
            sessionId: session1.id,
            role: 'USER',
            content: 'How much GST do I owe this quarter?',
            createdAt: daysAgo(6),
        },
        {
            sessionId: session1.id,
            role: 'ASSISTANT',
            content: '',
            toolName: 'get_gst_summary',
            toolInput: {},
            createdAt: new Date(daysAgo(6).getTime() + 1000),
        },
        {
            sessionId: session1.id,
            role: 'TOOL',
            content: '',
            toolName: 'get_gst_summary',
            toolResult: { outputTax: 84600, inputTaxCredit: 31200, netPayable: 53400 },
            createdAt: new Date(daysAgo(6).getTime() + 2000),
        },
        {
            sessionId: session1.id,
            role: 'ASSISTANT',
            content: 'For the current quarter your output GST is ₹84,600 and your input tax credit is ₹31,200, leaving a net GST payable of ₹53,400.',
            costUsd: D(0.0061),
            createdAt: new Date(daysAgo(6).getTime() + 3000),
        },
    ];
    await prisma.aiChatMessage.createMany({ data: s1Messages });
    aiMessageCount += s1Messages.length;
    const session2 = await prisma.aiChatSession.create({
        data: {
            userId,
            title: 'Who are my top 5 debtors?',
            createdAt: daysAgo(2),
            updatedAt: daysAgo(2),
        },
    });
    aiSessionCount++;
    const s2Messages = [
        {
            sessionId: session2.id,
            role: 'USER',
            content: 'Who are my top 5 debtors?',
            createdAt: daysAgo(2),
        },
        {
            sessionId: session2.id,
            role: 'ASSISTANT',
            content: '',
            toolName: 'get_top_debtors',
            toolInput: { limit: 5 },
            createdAt: new Date(daysAgo(2).getTime() + 1000),
        },
        {
            sessionId: session2.id,
            role: 'TOOL',
            content: '',
            toolName: 'get_top_debtors',
            toolResult: {
                debtors: [
                    { name: 'Acme Corp', outstanding: 85000 },
                    { name: 'Globex Industries', outstanding: 62000 },
                    { name: 'Initech Solutions', outstanding: 41000 },
                    { name: 'Umbrella Retail', outstanding: 33500 },
                    { name: 'Soylent Foods', outstanding: 23500 },
                ],
            },
            createdAt: new Date(daysAgo(2).getTime() + 2000),
        },
        {
            sessionId: session2.id,
            role: 'ASSISTANT',
            content: 'Your top 5 debtors are: Acme Corp (₹85,000), Globex Industries (₹62,000), Initech Solutions (₹41,000), Umbrella Retail (₹33,500) and Soylent Foods (₹23,500).',
            costUsd: D(0.0047),
            createdAt: new Date(daysAgo(2).getTime() + 3000),
        },
    ];
    await prisma.aiChatMessage.createMany({ data: s2Messages });
    aiMessageCount += s2Messages.length;
    record('aiChatSessions', aiSessionCount);
    record('aiChatMessages', aiMessageCount);
    const staffPassword = await bcryptjs_1.default.hash('Demo123$', 10);
    const employeeSpecs = [
        { id: 'demo-emp-1', firstName: 'Priya', lastName: 'Sharma', email: 'priya.sharma@demo.kanakku.local' },
        { id: 'demo-emp-2', firstName: 'Arjun', lastName: 'Patel', email: 'arjun.patel@demo.kanakku.local' },
        { id: 'demo-emp-3', firstName: 'Meera', lastName: 'Iyer', email: 'meera.iyer@demo.kanakku.local' },
    ];
    const employeeIds = [];
    for (const e of employeeSpecs) {
        const u = await prisma.user.create({
            data: {
                id: e.id,
                firstName: e.firstName,
                lastName: e.lastName,
                email: e.email,
                password: staffPassword,
                user_type: 2,
                ownerId: userId,
                isDeleted: false,
            },
        });
        employeeIds.push(u.id);
    }
    record('employees', employeeIds.length);
    const ttProjectSpecs = [
        {
            code: 'PRJ-001',
            name: 'Website Redesign',
            billingRate: 100,
            startDate: daysAgo(60),
            endDate: daysAgo(-30),
            contactId: customerContactIds[0] ?? null,
        },
        {
            code: 'PRJ-002',
            name: 'Mobile App Build',
            billingRate: 120,
            startDate: daysAgo(45),
            endDate: daysAgo(-60),
            contactId: customerContactIds[1] ?? customerContactIds[0] ?? null,
        },
    ];
    const ttProjects = [];
    for (const p of ttProjectSpecs) {
        const proj = await prisma.project.create({
            data: {
                userId,
                code: p.code,
                name: p.name,
                status: 'active',
                billingRate: D(p.billingRate),
                startDate: p.startDate,
                endDate: p.endDate,
                contactId: p.contactId,
            },
        });
        ttProjects.push(proj);
    }
    record('projects', ttProjects.length);
    const memberRows = [
        { userId, projectId: ttProjects[0].id, employeeUserId: userId, role: 'MANAGER', billingRate: D(150) },
        { userId, projectId: ttProjects[0].id, employeeUserId: employeeIds[0], role: 'MANAGER', billingRate: D(140) },
        { userId, projectId: ttProjects[0].id, employeeUserId: employeeIds[1], role: 'MEMBER', billingRate: D(110) },
        { userId, projectId: ttProjects[0].id, employeeUserId: employeeIds[2], role: 'MEMBER', billingRate: D(95) },
        { userId, projectId: ttProjects[1].id, employeeUserId: employeeIds[0], role: 'MANAGER', billingRate: D(150) },
        { userId, projectId: ttProjects[1].id, employeeUserId: employeeIds[1], role: 'MEMBER', billingRate: D(120) },
    ];
    await prisma.projectMember.createMany({ data: memberRows });
    record('projectMembers', memberRows.length);
    const mondayUTC = (() => {
        const now = new Date();
        const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
        const dow = d.getUTCDay();
        const diffToMonday = (dow + 6) % 7;
        d.setUTCDate(d.getUTCDate() - diffToMonday - 7);
        return d;
    })();
    const weekDay = (offset) => {
        const d = new Date(mondayUTC);
        d.setUTCDate(d.getUTCDate() + offset);
        return d;
    };
    let timesheetCount = 0;
    let timeEntryCount = 0;
    const ts1 = await prisma.timesheet.create({
        data: {
            userId,
            employeeUserId: employeeIds[1],
            weekStartDate: mondayUTC,
            status: 'APPROVED',
            submittedAt: weekDay(5),
            approvedById: userId,
            approvedAt: weekDay(5),
        },
    });
    timesheetCount += 1;
    const ts1Entries = [
        { timesheetId: ts1.id, projectId: ttProjects[0].id, date: weekDay(0), hours: D(6), billable: true, note: 'Homepage layout' },
        { timesheetId: ts1.id, projectId: ttProjects[1].id, date: weekDay(0), hours: D(2), billable: true, note: 'API scoping' },
        { timesheetId: ts1.id, projectId: ttProjects[0].id, date: weekDay(1), hours: D(7.5), billable: true, note: 'Component build' },
        { timesheetId: ts1.id, projectId: ttProjects[0].id, date: weekDay(2), hours: D(8), billable: true, note: 'Responsive pass' },
        { timesheetId: ts1.id, projectId: ttProjects[1].id, date: weekDay(3), hours: D(6), billable: true, note: 'Auth flow' },
        { timesheetId: ts1.id, projectId: ttProjects[0].id, date: weekDay(3), hours: D(2), billable: false, note: 'Team sync' },
        { timesheetId: ts1.id, projectId: ttProjects[1].id, date: weekDay(4), hours: D(4), billable: true, note: 'Bug fixes' },
    ];
    await prisma.timeEntry.createMany({ data: ts1Entries });
    timeEntryCount += ts1Entries.length;
    const ts2 = await prisma.timesheet.create({
        data: {
            userId,
            employeeUserId: employeeIds[0],
            weekStartDate: mondayUTC,
            status: 'SUBMITTED',
            submittedAt: weekDay(4),
        },
    });
    timesheetCount += 1;
    const ts2Entries = [
        { timesheetId: ts2.id, projectId: ttProjects[0].id, date: weekDay(0), hours: D(4), billable: true, note: 'Design review' },
        { timesheetId: ts2.id, projectId: ttProjects[1].id, date: weekDay(1), hours: D(5), billable: true, note: 'Sprint planning' },
        { timesheetId: ts2.id, projectId: ttProjects[0].id, date: weekDay(2), hours: D(3), billable: false, note: 'Mentoring' },
        { timesheetId: ts2.id, projectId: ttProjects[1].id, date: weekDay(3), hours: D(5), billable: true, note: 'Client demo' },
    ];
    await prisma.timeEntry.createMany({ data: ts2Entries });
    timeEntryCount += ts2Entries.length;
    record('timesheets', timesheetCount);
    record('timeEntries', timeEntryCount);
    const yr = new Date().getUTCFullYear();
    const utcDate = (y, m, d) => new Date(Date.UTC(y, m - 1, d));
    const holidayRows = [
        { userId, name: "New Year's Day", date: utcDate(yr, 1, 1), recurringYearly: true },
        { userId, name: 'Republic Day', date: utcDate(yr, 1, 26), recurringYearly: false },
        { userId, name: 'Independence Day', date: utcDate(yr, 8, 15), recurringYearly: false },
        { userId, name: 'Diwali', date: utcDate(yr, 11, 9), recurringYearly: false },
    ];
    await prisma.holiday.createMany({ data: holidayRows });
    record('holidays', holidayRows.length);
    const holidayKeys = holidayRows.map((h) => h.date.toISOString().slice(0, 10));
    const annualLeave = await prisma.leaveType.create({
        data: { userId, name: 'Annual Leave', paid: true, defaultAllocationDays: D(20) },
    });
    const sickLeave = await prisma.leaveType.create({
        data: { userId, name: 'Sick Leave', paid: true, defaultAllocationDays: D(10) },
    });
    const unpaidLeave = await prisma.leaveType.create({
        data: { userId, name: 'Unpaid Leave', paid: false, defaultAllocationDays: null },
    });
    record('leaveTypes', 3);
    const allocRows = [];
    for (const empId of [employeeIds[0], employeeIds[1], employeeIds[2]]) {
        allocRows.push({ userId, employeeUserId: empId, leaveTypeId: annualLeave.id, year: yr, allocatedDays: D(20), carriedOverDays: D(2) }, { userId, employeeUserId: empId, leaveTypeId: sickLeave.id, year: yr, allocatedDays: D(10), carriedOverDays: D(0) });
    }
    await prisma.leaveAllocation.createMany({ data: allocRows });
    record('leaveAllocations', allocRows.length);
    const isoDate = (d) => d.toISOString().slice(0, 10);
    let leaveRequestCount = 0;
    let leaveRequestDayCount = 0;
    const lr1Start = weekDay(14);
    const lr1End = weekDay(18);
    const lr1 = (0, leaveDays_1.buildLeaveDays)(isoDate(lr1Start), isoDate(lr1End), { holidays: holidayKeys });
    const leaveReq1 = await prisma.leaveRequest.create({
        data: {
            userId,
            employeeUserId: employeeIds[1],
            leaveTypeId: annualLeave.id,
            startDate: lr1Start,
            endDate: lr1End,
            status: 'APPROVED',
            reason: 'Family vacation',
            totalDays: D(lr1.totalDays),
            approvedById: userId,
            approvedAt: weekDay(7),
            days: {
                create: lr1.days.map((d) => ({
                    date: utcDate(Number(d.date.slice(0, 4)), Number(d.date.slice(5, 7)), Number(d.date.slice(8, 10))),
                    portion: d.portion,
                    portionDays: D(d.portionDays),
                })),
            },
        },
    });
    leaveRequestCount += 1;
    leaveRequestDayCount += lr1.days.length;
    void leaveReq1;
    const lr2Start = weekDay(21);
    const lr2End = weekDay(22);
    const lr2 = (0, leaveDays_1.buildLeaveDays)(isoDate(lr2Start), isoDate(lr2End), { holidays: holidayKeys });
    await prisma.leaveRequest.create({
        data: {
            userId,
            employeeUserId: employeeIds[2],
            leaveTypeId: sickLeave.id,
            startDate: lr2Start,
            endDate: lr2End,
            status: 'PENDING',
            reason: 'Medical appointment',
            totalDays: D(lr2.totalDays),
            days: {
                create: lr2.days.map((d) => ({
                    date: utcDate(Number(d.date.slice(0, 4)), Number(d.date.slice(5, 7)), Number(d.date.slice(8, 10))),
                    portion: d.portion,
                    portionDays: D(d.portionDays),
                })),
            },
        },
    });
    leaveRequestCount += 1;
    leaveRequestDayCount += lr2.days.length;
    void unpaidLeave;
    record('leaveRequests', leaveRequestCount);
    record('leaveRequestDays', leaveRequestDayCount);
    const catResult = await (0, seedTransactionCategories_1.seedTransactionCategoriesForUser)(userId);
    record('transactionCategories', catResult.created + catResult.migrated);
    console.log('  ...seed complete');
}
async function main() {
    const adminUser = await prisma.user.findUnique({ where: { email: DEMO_EMAIL } });
    if (!adminUser) {
        throw new Error(`Demo admin user (${DEMO_EMAIL}) not found. Run \`npm run prisma:seed\` and \`npm run prisma:seed:demo\` first.`);
    }
    const userId = adminUser.id;
    console.log(`Full demo seed for userId=${userId} (${DEMO_EMAIL})`);
    console.log('-'.repeat(60));
    await wipe(userId);
    await seedAll(userId);
    console.log('-'.repeat(60));
    console.log('Demo data summary:');
    for (const [k, v] of Object.entries(counts)) {
        console.log(`  ${k.padEnd(22)} ${v}`);
    }
    console.log('-'.repeat(60));
    console.log(`Demo admin: ${DEMO_EMAIL} / Demo123$`);
    console.log('Login at:  http://localhost:8080/admin/login');
}
main()
    .catch((err) => {
    console.error('Full demo seed failed:', err);
    process.exit(1);
})
    .finally(async () => {
    void prisma.$disconnect();
});
//# sourceMappingURL=seed-demo-full.js.map