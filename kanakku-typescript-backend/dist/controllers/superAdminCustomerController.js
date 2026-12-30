"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.listCustomers = listCustomers;
exports.createCustomer = createCustomer;
exports.updateCustomerStatus = updateCustomerStatus;
const client_1 = require("@prisma/client");
const prisma_1 = require("../lib/prisma");
const customerStatuses = new Set(['Active', 'Trial', 'Suspended']);
const subscriptionStatuses = new Set(['Active', 'Expired', 'Pending', 'Suspended']);
const billingCycles = new Set(['Monthly', 'Yearly']);
const renewals = new Set(['Auto-renew', 'Manual', 'Not applicable']);
function record(value) {
    return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
}
function text(value) {
    return typeof value === 'string' && value.trim() ? value.trim() : null;
}
function optionalText(value) {
    return typeof value === 'string' ? value.trim() : '';
}
function dateValue(value) {
    if (typeof value !== 'string' || !value.trim())
        return null;
    const date = new Date(`${value.slice(0, 10)}T00:00:00.000Z`);
    return Number.isNaN(date.getTime()) ? null : date;
}
function positiveProductId(value) {
    const parsed = Number(value);
    return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}
function stringList(value) {
    if (!Array.isArray(value) || value.some((entry) => typeof entry !== 'string'))
        return null;
    return [...new Set(value.map((entry) => entry.trim()).filter(Boolean))];
}
function configuration(value) {
    if (!Array.isArray(value))
        return null;
    const result = [];
    for (const rawModule of value) {
        const module = record(rawModule);
        const moduleId = text(module?.moduleId);
        const moduleName = text(module?.moduleName);
        if (!module || !moduleId || !moduleName || !Array.isArray(module.submodules))
            return null;
        const submodules = [];
        for (const rawSubmodule of module.submodules) {
            const submodule = record(rawSubmodule);
            const submoduleId = text(submodule?.submoduleId);
            const submoduleName = text(submodule?.submoduleName);
            if (!submodule || !submoduleId || !submoduleName || !Array.isArray(submodule.features))
                return null;
            const features = [];
            for (const rawFeature of submodule.features) {
                const feature = record(rawFeature);
                const featureId = text(feature?.featureId);
                const featureName = text(feature?.featureName);
                if (!featureId || !featureName)
                    return null;
                features.push({ featureId, featureName });
            }
            submodules.push({ submoduleId, submoduleName, features });
        }
        result.push({ moduleId, moduleName, submodules });
    }
    return result;
}
function fail(res, status, message) {
    res.status(status).json({ success: false, message });
}
function handleError(res, error) {
    if (error instanceof client_1.Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2002') {
            fail(res, 409, 'A customer with this email address already exists.');
            return;
        }
        if (error.code === 'P2025') {
            fail(res, 404, 'Customer not found.');
            return;
        }
    }
    console.error('Super Admin customer request failed:', error);
    fail(res, 500, 'Unable to complete the customer request.');
}
function customerDto(customer) {
    return {
        ...customer,
        registrationDate: customer.registrationDate.toISOString().slice(0, 10),
        modules: jsonArray(customer.modules),
        selectedConfiguration: jsonArray(customer.selectedConfiguration),
    };
}
function jsonArray(value) {
    if (Array.isArray(value))
        return value;
    if (typeof value !== 'string')
        return [];
    try {
        const parsed = JSON.parse(value);
        return Array.isArray(parsed) ? parsed : [];
    }
    catch {
        return [];
    }
}
function subscriptionDto(subscription, customerName) {
    return {
        ...subscription,
        customerName,
        startDate: subscription.startDate.toISOString().slice(0, 10),
        expiryDate: subscription.expiryDate.toISOString().slice(0, 10),
        amount: Number(subscription.amount),
        discount: Number(subscription.discount),
    };
}
async function listCustomers(_req, res) {
    try {
        const customers = await prisma_1.prisma.$queryRawUnsafe('SELECT id, companyName, contactName, email, mobile, address, gstNumber, productId, productName, planId, planName, status, registrationDate, modules, selectedConfiguration FROM SuperAdminCustomer ORDER BY registrationDate DESC, companyName ASC');
        const subscriptions = await prisma_1.prisma.$queryRawUnsafe('SELECT s.id, s.customerId, s.planName, s.billingCycle, s.startDate, s.expiryDate, s.amount, s.discount, s.status, s.renewal, c.companyName AS customerName FROM SuperAdminSubscription s INNER JOIN SuperAdminCustomer c ON c.id = s.customerId ORDER BY s.createdAt DESC');
        res.json({
            success: true,
            data: {
                customers: customers.map(customerDto),
                subscriptions: subscriptions.map(({ customerName, ...subscription }) => subscriptionDto(subscription, customerName)),
            },
        });
    }
    catch (error) {
        handleError(res, error);
    }
}
async function createCustomer(req, res) {
    const body = record(req.body);
    const customer = record(body?.customer);
    const subscription = record(body?.subscription);
    if (!customer || !subscription) {
        fail(res, 400, 'Customer and subscription details are required.');
        return;
    }
    const companyName = text(customer.companyName);
    const contactName = text(customer.contactName);
    const email = text(customer.email)?.toLowerCase() ?? null;
    const mobile = optionalText(customer.mobile);
    const address = optionalText(customer.address);
    const gstNumber = optionalText(customer.gstNumber).toUpperCase();
    const productId = positiveProductId(customer.productId);
    const productName = text(customer.productName);
    const planId = text(customer.planId);
    const planName = text(customer.plan);
    const status = text(customer.status);
    const modules = stringList(customer.modules);
    const selectedConfiguration = configuration(customer.selectedConfiguration);
    const registrationDate = dateValue(customer.registrationDate);
    const startDate = dateValue(subscription.startDate);
    const expiryDate = dateValue(subscription.expiryDate);
    const billingCycle = text(subscription.billingCycle);
    const renewal = text(subscription.renewal);
    const subscriptionStatus = text(subscription.status);
    const amount = Number(subscription.amount);
    const discount = Number(subscription.discount ?? 0);
    if (!companyName || !contactName || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
        || !productId || !productName || !planId || !planName || !status || !customerStatuses.has(status)
        || !modules || !selectedConfiguration || !registrationDate || !startDate || !expiryDate || expiryDate < startDate
        || !billingCycle || !billingCycles.has(billingCycle) || !renewal || !renewals.has(renewal)
        || !subscriptionStatus || !subscriptionStatuses.has(subscriptionStatus)
        || !Number.isFinite(amount) || amount < 0 || !Number.isFinite(discount) || discount < 0 || discount > 100) {
        fail(res, 400, 'Provide valid customer, product, plan, configuration, and subscription details.');
        return;
    }
    try {
        const customerId = crypto.randomUUID();
        const subscriptionId = crypto.randomUUID();
        const now = new Date();
        await prisma_1.prisma.$transaction(async (tx) => {
            await tx.$executeRawUnsafe('INSERT INTO SuperAdminCustomer (id, companyName, contactName, email, mobile, address, gstNumber, productId, productName, planId, planName, status, registrationDate, modules, selectedConfiguration, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', customerId, companyName, contactName, email, mobile, address, gstNumber, productId, productName, planId, planName, status, registrationDate, JSON.stringify(modules), JSON.stringify(selectedConfiguration), now, now);
            await tx.$executeRawUnsafe('INSERT INTO SuperAdminSubscription (id, customerId, planName, billingCycle, startDate, expiryDate, amount, discount, status, renewal, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', subscriptionId, customerId, planName, billingCycle, startDate, expiryDate, amount, discount, subscriptionStatus, renewal, now, now);
        });
        const [savedCustomer] = await prisma_1.prisma.$queryRawUnsafe('SELECT id, companyName, contactName, email, mobile, address, gstNumber, productId, productName, planId, planName, status, registrationDate, modules, selectedConfiguration FROM SuperAdminCustomer WHERE id = ?', customerId);
        const [savedSubscription] = await prisma_1.prisma.$queryRawUnsafe('SELECT id, customerId, planName, billingCycle, startDate, expiryDate, amount, discount, status, renewal FROM SuperAdminSubscription WHERE id = ?', subscriptionId);
        if (!savedCustomer || !savedSubscription)
            throw new Error('Created customer records could not be read back.');
        res.status(201).json({
            success: true,
            data: {
                customer: customerDto(savedCustomer),
                subscription: subscriptionDto(savedSubscription, companyName),
            },
        });
    }
    catch (error) {
        handleError(res, error);
    }
}
async function updateCustomerStatus(req, res) {
    const id = text(req.params.id);
    const body = record(req.body);
    const status = text(body?.status);
    if (!id || !status || !customerStatuses.has(status)) {
        fail(res, 400, 'Provide a valid customer id and status.');
        return;
    }
    try {
        const changed = await prisma_1.prisma.$executeRawUnsafe('UPDATE SuperAdminCustomer SET status = ?, updatedAt = ? WHERE id = ?', status, new Date(), id);
        if (changed === 0) {
            fail(res, 404, 'Customer not found.');
            return;
        }
        const [customer] = await prisma_1.prisma.$queryRawUnsafe('SELECT id, companyName, contactName, email, mobile, address, gstNumber, productId, productName, planId, planName, status, registrationDate, modules, selectedConfiguration FROM SuperAdminCustomer WHERE id = ?', id);
        if (!customer) {
            fail(res, 404, 'Customer not found.');
            return;
        }
        res.json({ success: true, data: customerDto(customer) });
    }
    catch (error) {
        handleError(res, error);
    }
}
//# sourceMappingURL=superAdminCustomerController.js.map