import type { Request, Response } from 'express';
import { Prisma } from '@prisma/client';

import { prisma } from '../lib/prisma';

const customerStatuses = new Set(['Active', 'Trial', 'Suspended']);
const subscriptionStatuses = new Set(['Active', 'Expired', 'Pending', 'Suspended']);
const billingCycles = new Set(['Monthly', 'Yearly']);
const renewals = new Set(['Auto-renew', 'Manual', 'Not applicable']);

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function optionalText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function dateValue(value: unknown): Date | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  const date = new Date(`${value.slice(0, 10)}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) ? null : date;
}

function positiveProductId(value: unknown): number | null {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

function stringList(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.some((entry) => typeof entry !== 'string')) return null;
  return [...new Set(value.map((entry) => (entry as string).trim()).filter(Boolean))];
}

function configuration(value: unknown): Prisma.InputJsonValue | null {
  if (!Array.isArray(value)) return null;
  const result: { moduleId: string; moduleName: string; submodules: { submoduleId: string; submoduleName: string; features: { featureId: string; featureName: string }[] }[] }[] = [];
  for (const rawModule of value) {
    const module = record(rawModule);
    const moduleId = text(module?.moduleId);
    const moduleName = text(module?.moduleName);
    if (!module || !moduleId || !moduleName || !Array.isArray(module.submodules)) return null;
    const submodules = [];
    for (const rawSubmodule of module.submodules) {
      const submodule = record(rawSubmodule);
      const submoduleId = text(submodule?.submoduleId);
      const submoduleName = text(submodule?.submoduleName);
      if (!submodule || !submoduleId || !submoduleName || !Array.isArray(submodule.features)) return null;
      const features = [];
      for (const rawFeature of submodule.features) {
        const feature = record(rawFeature);
        const featureId = text(feature?.featureId);
        const featureName = text(feature?.featureName);
        if (!featureId || !featureName) return null;
        features.push({ featureId, featureName });
      }
      submodules.push({ submoduleId, submoduleName, features });
    }
    result.push({ moduleId, moduleName, submodules });
  }
  return result as Prisma.InputJsonValue;
}

function fail(res: Response, status: number, message: string): void {
  res.status(status).json({ success: false, message });
}

function handleError(res: Response, error: unknown): void {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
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

function customerDto(customer: {
  id: string;
  companyName: string;
  contactName: string;
  email: string;
  mobile: string;
  address: string;
  gstNumber: string;
  productId: number | null;
  productName: string;
  planId: string;
  planName: string;
  status: string;
  registrationDate: Date;
  modules: Prisma.JsonValue;
  selectedConfiguration: Prisma.JsonValue;
}) {
  return {
    ...customer,
    registrationDate: customer.registrationDate.toISOString().slice(0, 10),
    modules: jsonArray(customer.modules),
    selectedConfiguration: jsonArray(customer.selectedConfiguration),
  };
}

function jsonArray(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (typeof value !== 'string') return [];
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function subscriptionDto(subscription: {
  id: string;
  customerId: string;
  planName: string;
  billingCycle: string;
  startDate: Date;
  expiryDate: Date;
  amount: Prisma.Decimal;
  discount: Prisma.Decimal;
  status: string;
  renewal: string;
}, customerName: string) {
  return {
    ...subscription,
    customerName,
    startDate: subscription.startDate.toISOString().slice(0, 10),
    expiryDate: subscription.expiryDate.toISOString().slice(0, 10),
    amount: Number(subscription.amount),
    discount: Number(subscription.discount),
  };
}

export async function listCustomers(_req: Request, res: Response): Promise<void> {
  try {
    const customers = await prisma.$queryRawUnsafe<Parameters<typeof customerDto>[0][]>(
      'SELECT id, companyName, contactName, email, mobile, address, gstNumber, productId, productName, planId, planName, status, registrationDate, modules, selectedConfiguration FROM SuperAdminCustomer ORDER BY registrationDate DESC, companyName ASC',
    );
    const subscriptions = await prisma.$queryRawUnsafe<Array<Parameters<typeof subscriptionDto>[0] & { customerName: string }>>(
      'SELECT s.id, s.customerId, s.planName, s.billingCycle, s.startDate, s.expiryDate, s.amount, s.discount, s.status, s.renewal, c.companyName AS customerName FROM SuperAdminSubscription s INNER JOIN SuperAdminCustomer c ON c.id = s.customerId ORDER BY s.createdAt DESC',
    );
    res.json({
      success: true,
      data: {
        customers: customers.map(customerDto),
        subscriptions: subscriptions.map(({ customerName, ...subscription }) => subscriptionDto(subscription, customerName)),
      },
    });
  } catch (error) {
    handleError(res, error);
  }
}

export async function createCustomer(req: Request, res: Response): Promise<void> {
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
    await prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(
        'INSERT INTO SuperAdminCustomer (id, companyName, contactName, email, mobile, address, gstNumber, productId, productName, planId, planName, status, registrationDate, modules, selectedConfiguration, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        customerId,
        companyName,
        contactName,
        email,
        mobile,
        address,
        gstNumber,
        productId,
        productName,
        planId,
        planName,
        status,
        registrationDate,
        JSON.stringify(modules),
        JSON.stringify(selectedConfiguration),
        now,
        now,
      );
      await tx.$executeRawUnsafe(
        'INSERT INTO SuperAdminSubscription (id, customerId, planName, billingCycle, startDate, expiryDate, amount, discount, status, renewal, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        subscriptionId,
        customerId,
        planName,
        billingCycle,
        startDate,
        expiryDate,
        amount,
        discount,
        subscriptionStatus,
        renewal,
        now,
        now,
      );
    });
    const [savedCustomer] = await prisma.$queryRawUnsafe<Parameters<typeof customerDto>[0][]>(
      'SELECT id, companyName, contactName, email, mobile, address, gstNumber, productId, productName, planId, planName, status, registrationDate, modules, selectedConfiguration FROM SuperAdminCustomer WHERE id = ?',
      customerId,
    );
    const [savedSubscription] = await prisma.$queryRawUnsafe<Array<Parameters<typeof subscriptionDto>[0]>>(
      'SELECT id, customerId, planName, billingCycle, startDate, expiryDate, amount, discount, status, renewal FROM SuperAdminSubscription WHERE id = ?',
      subscriptionId,
    );
    if (!savedCustomer || !savedSubscription) throw new Error('Created customer records could not be read back.');
    res.status(201).json({
      success: true,
      data: {
        customer: customerDto(savedCustomer),
        subscription: subscriptionDto(savedSubscription, companyName),
      },
    });
  } catch (error) {
    handleError(res, error);
  }
}

export async function updateCustomerStatus(req: Request, res: Response): Promise<void> {
  const id = text(req.params.id);
  const body = record(req.body);
  const status = text(body?.status);
  if (!id || !status || !customerStatuses.has(status)) {
    fail(res, 400, 'Provide a valid customer id and status.');
    return;
  }
  try {
    const changed = await prisma.$executeRawUnsafe(
      'UPDATE SuperAdminCustomer SET status = ?, updatedAt = ? WHERE id = ?',
      status,
      new Date(),
      id,
    );
    if (changed === 0) {
      fail(res, 404, 'Customer not found.');
      return;
    }
    const [customer] = await prisma.$queryRawUnsafe<Parameters<typeof customerDto>[0][]>(
      'SELECT id, companyName, contactName, email, mobile, address, gstNumber, productId, productName, planId, planName, status, registrationDate, modules, selectedConfiguration FROM SuperAdminCustomer WHERE id = ?',
      id,
    );
    if (!customer) {
      fail(res, 404, 'Customer not found.');
      return;
    }
    res.json({ success: true, data: customerDto(customer) });
  } catch (error) {
    handleError(res, error);
  }
}