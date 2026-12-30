import type { Request, Response } from 'express';
import { Prisma } from '@prisma/client';

import { prisma } from '../lib/prisma';

type CatalogStatus = 'Active' | 'Inactive';
type Body = Record<string, unknown>;

function bodyOf(req: Request): Body {
  return req.body as Body;
}

function requiredText(body: Body, key: string): string | null {
  const value = body[key];
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function positiveId(value: unknown): number | null {
  const parsed = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : Number.NaN;
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

function optionalText(body: Body, key: string, fallback: string): string | null {
  const value = body[key];
  if (value === undefined) return fallback;
  return typeof value === 'string' ? value.trim() : null;
}

function positiveInteger(body: Body, key: string, fallback: number): number | null {
  const value = body[key];
  if (value === undefined) return fallback;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

function nonNegativePrice(body: Body, key: string, fallback: number): number | null {
  const value = body[key];
  if (value === undefined) return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function statusValue(body: Body, fallback: CatalogStatus): CatalogStatus | null {
  const value = body.status;
  if (value === undefined) return fallback;
  return value === 'Active' || value === 'Inactive' ? value : null;
}

function fail(res: Response, status: number, message: string): void {
  res.status(status).json({ success: false, message });
}

function handleError(res: Response, error: unknown, operation: string): void {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2002') {
      fail(res, 409, 'A record with this code or name already exists.');
      return;
    }
    if (error.code === 'P2025') {
      fail(res, 404, 'Catalogue record not found.');
      return;
    }
  }
  console.error(`Super Admin catalogue ${operation} failed:`, error);
  fail(res, 500, 'Unable to complete the catalogue request.');
}

function statusFilter(value: unknown): CatalogStatus | undefined {
  return value === 'Active' || value === 'Inactive' ? value : undefined;
}

function searchFilter(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

export async function getCatalog(req: Request, res: Response): Promise<void> {
  try {
    const productId = positiveId(req.query.productId);
    if (productId === null) {
      fail(res, 400, 'A positive integer productId is required.');
      return;
    }
    const product = await prisma.superAdminProduct.findUnique({
      where: { id: productId },
      include: {
        modules: {
          orderBy: { displayOrder: 'asc' },
          include: {
            submodules: {
              orderBy: { displayOrder: 'asc' },
              include: { features: { orderBy: { displayOrder: 'asc' } } },
            },
          },
        },
      },
    });
    if (!product) {
      fail(res, 404, 'Product not found.');
      return;
    }
    res.json({ success: true, data: product });
  } catch (error) {
    handleError(res, error, 'fetch');
  }
}

export async function listProducts(req: Request, res: Response): Promise<void> {
  try {
    const search = searchFilter(req.query.search);
    const status = statusFilter(req.query.status);
    const products = await prisma.superAdminProduct.findMany({
      where: {
        ...(status ? { status } : {}),
        ...(search ? { OR: [{ name: { contains: search } }, { description: { contains: search } }, { owner: { contains: search } }] } : {}),
      },
      orderBy: [{ displayOrder: 'asc' }, { name: 'asc' }],
      include: { _count: { select: { modules: true } } },
    });
    res.json({ success: true, data: products });
  } catch (error) {
    handleError(res, error, 'list products');
  }
}

export async function getProduct(req: Request, res: Response): Promise<void> {
  const id = positiveId(req.params.id);
  if (id === null) {
    fail(res, 400, 'Product id must be a positive integer.');
    return;
  }
  try {
    const product = await prisma.superAdminProduct.findUnique({
      where: { id },
      include: {
        modules: {
          orderBy: { displayOrder: 'asc' },
          include: { submodules: { orderBy: { displayOrder: 'asc' }, include: { features: { orderBy: { displayOrder: 'asc' } } } } },
        },
      },
    });
    if (!product) {
      fail(res, 404, 'Product not found.');
      return;
    }
    res.json({ success: true, data: product });
  } catch (error) {
    handleError(res, error, 'fetch product');
  }
}

export async function saveProduct(req: Request, res: Response): Promise<void> {
  const body = bodyOf(req);
  const id = req.params.id === undefined ? undefined : positiveId(req.params.id);
  const name = requiredText(body, 'name');
  const owner = requiredText(body, 'owner');
  const description = optionalText(body, 'description', '');
  const displayOrder = positiveInteger(body, 'displayOrder', 1);
  const status = statusValue(body, 'Active');
  if ((req.params.id !== undefined && id === null) || !name || !owner || description === null || displayOrder === null || !status) {
    fail(res, 400, 'Provide a product name, owner, valid description, positive displayOrder, and valid status.');
    return;
  }
  const data = { name, owner, description, displayOrder, status };
  try {
    const product = id !== undefined
      ? await prisma.superAdminProduct.update({ where: { id }, data })
      : await prisma.superAdminProduct.create({ data });
    res.status(id !== undefined ? 200 : 201).json({ success: true, data: product });
  } catch (error) {
    handleError(res, error, 'save product');
  }
}

export async function deleteProduct(req: Request, res: Response): Promise<void> {
  const id = positiveId(req.params.id);
  if (id === null) {
    fail(res, 400, 'Product id must be a positive integer.');
    return;
  }
  try {
    await prisma.superAdminProduct.delete({ where: { id } });
    res.json({ success: true, message: 'Product and its catalogue items deleted.' });
  } catch (error) {
    handleError(res, error, 'delete product');
  }
}

export async function listModules(req: Request, res: Response): Promise<void> {
  try {
    const productIdValue = searchFilter(req.query.productId);
    const productId = productIdValue === undefined ? undefined : positiveId(productIdValue);
    if (productIdValue !== undefined && productId === null) {
      fail(res, 400, 'productId must be a positive integer.');
      return;
    }
    const search = searchFilter(req.query.search);
    const status = statusFilter(req.query.status);
    const modules = await prisma.superAdminModule.findMany({
      where: {
        ...(productId ? { productId } : {}),
        ...(status ? { status } : {}),
        ...(search ? { OR: [{ name: { contains: search } }, { code: { contains: search } }, { description: { contains: search } }] } : {}),
      },
      orderBy: [{ displayOrder: 'asc' }, { name: 'asc' }],
    });
    res.json({ success: true, data: modules });
  } catch (error) {
    handleError(res, error, 'list modules');
  }
}

export async function saveModule(req: Request, res: Response): Promise<void> {
  const body = bodyOf(req);
  const productId = positiveId(body.productId);
  const name = requiredText(body, 'name');
  const code = requiredText(body, 'code');
  const description = optionalText(body, 'description', '');
  const icon = optionalText(body, 'icon', 'Boxes');
  const displayOrder = positiveInteger(body, 'displayOrder', 1);
  const monthlyPrice = nonNegativePrice(body, 'monthlyPrice', 0);
  const yearlyPrice = nonNegativePrice(body, 'yearlyPrice', 0);
  const status = statusValue(body, 'Active');
  if (productId === null || !name || !code || description === null || icon === null || displayOrder === null || monthlyPrice === null || yearlyPrice === null || !status) {
    fail(res, 400, 'Provide productId, name, code, valid prices, positive displayOrder, and valid status.');
    return;
  }
  try {
    const parent = await prisma.superAdminProduct.findUnique({ where: { id: productId }, select: { id: true } });
    if (!parent) {
      fail(res, 400, 'Selected product does not exist.');
      return;
    }
    const data = { productId, name, code, description, icon, displayOrder, monthlyPrice, yearlyPrice, status };
    const module = req.params.id
      ? await prisma.superAdminModule.update({ where: { id: req.params.id }, data })
      : await prisma.superAdminModule.create({ data });
    res.status(req.params.id ? 200 : 201).json({ success: true, data: module });
  } catch (error) {
    handleError(res, error, 'save module');
  }
}

export async function deleteModule(req: Request, res: Response): Promise<void> {
  try {
    await prisma.superAdminModule.delete({ where: { id: req.params.id } });
    res.json({ success: true, message: 'Module and its submodules and features deleted.' });
  } catch (error) {
    handleError(res, error, 'delete module');
  }
}

export async function listSubmodules(req: Request, res: Response): Promise<void> {
  try {
    const productIdValue = searchFilter(req.query.productId);
    const productId = productIdValue === undefined ? undefined : positiveId(productIdValue);
    if (productIdValue !== undefined && productId === null) {
      fail(res, 400, 'productId must be a positive integer.');
      return;
    }
    const moduleId = searchFilter(req.query.moduleId);
    const search = searchFilter(req.query.search);
    const status = statusFilter(req.query.status);
    const submodules = await prisma.superAdminSubmodule.findMany({
      where: {
        ...(productId ? { productId } : {}),
        ...(moduleId ? { moduleId } : {}),
        ...(status ? { status } : {}),
        ...(search ? { OR: [{ name: { contains: search } }, { code: { contains: search } }, { description: { contains: search } }] } : {}),
      },
      orderBy: [{ displayOrder: 'asc' }, { name: 'asc' }],
    });
    res.json({ success: true, data: submodules });
  } catch (error) {
    handleError(res, error, 'list submodules');
  }
}

export async function saveSubmodule(req: Request, res: Response): Promise<void> {
  const body = bodyOf(req);
  const productId = positiveId(body.productId);
  const moduleId = requiredText(body, 'moduleId');
  const name = requiredText(body, 'name');
  const code = requiredText(body, 'code');
  const description = optionalText(body, 'description', '');
  const icon = optionalText(body, 'icon', 'Package');
  const displayOrder = positiveInteger(body, 'displayOrder', 1);
  const monthlyPrice = nonNegativePrice(body, 'monthlyPrice', 0);
  const yearlyPrice = nonNegativePrice(body, 'yearlyPrice', 0);
  const status = statusValue(body, 'Active');
  if (productId === null || !moduleId || !name || !code || description === null || icon === null || displayOrder === null || monthlyPrice === null || yearlyPrice === null || !status) {
    fail(res, 400, 'Provide productId, moduleId, name, code, valid prices, positive displayOrder, and valid status.');
    return;
  }
  try {
    const parent = await prisma.superAdminModule.findUnique({ where: { id: moduleId }, select: { productId: true } });
    if (!parent || parent.productId !== productId) {
      fail(res, 400, 'Selected module does not belong to the selected product.');
      return;
    }
    const data = { productId, moduleId, name, code, description, icon, displayOrder, monthlyPrice, yearlyPrice, status };
    const submodule = req.params.id
      ? await prisma.superAdminSubmodule.update({ where: { id: req.params.id }, data })
      : await prisma.superAdminSubmodule.create({ data });
    res.status(req.params.id ? 200 : 201).json({ success: true, data: submodule });
  } catch (error) {
    handleError(res, error, 'save submodule');
  }
}

export async function deleteSubmodule(req: Request, res: Response): Promise<void> {
  try {
    await prisma.superAdminSubmodule.delete({ where: { id: req.params.id } });
    res.json({ success: true, message: 'Submodule and its features deleted.' });
  } catch (error) {
    handleError(res, error, 'delete submodule');
  }
}

export async function listFeatures(req: Request, res: Response): Promise<void> {
  try {
    const productIdValue = searchFilter(req.query.productId);
    const productId = productIdValue === undefined ? undefined : positiveId(productIdValue);
    if (productIdValue !== undefined && productId === null) {
      fail(res, 400, 'productId must be a positive integer.');
      return;
    }
    const submoduleId = searchFilter(req.query.submoduleId);
    const search = searchFilter(req.query.search);
    const status = statusFilter(req.query.status);
    const features = await prisma.superAdminFeature.findMany({
      where: {
        ...(productId ? { productId } : {}),
        ...(submoduleId ? { submoduleId } : {}),
        ...(status ? { status } : {}),
        ...(search ? { OR: [{ name: { contains: search } }, { code: { contains: search } }, { description: { contains: search } }] } : {}),
      },
      orderBy: [{ displayOrder: 'asc' }, { name: 'asc' }],
    });
    res.json({ success: true, data: features });
  } catch (error) {
    handleError(res, error, 'list features');
  }
}

export async function saveFeature(req: Request, res: Response): Promise<void> {
  const body = bodyOf(req);
  const productId = positiveId(body.productId);
  const submoduleId = requiredText(body, 'submoduleId');
  const name = requiredText(body, 'name');
  const code = requiredText(body, 'code');
  const description = optionalText(body, 'description', '');
  const icon = optionalText(body, 'icon', 'Sparkles');
  const displayOrder = positiveInteger(body, 'displayOrder', 1);
  const monthlyPrice = nonNegativePrice(body, 'monthlyPrice', 0);
  const yearlyPrice = nonNegativePrice(body, 'yearlyPrice', 0);
  const status = statusValue(body, 'Active');
  if (productId === null || !submoduleId || !name || !code || description === null || icon === null || displayOrder === null || monthlyPrice === null || yearlyPrice === null || !status) {
    fail(res, 400, 'Provide productId, submoduleId, name, code, valid prices, positive displayOrder, and valid status.');
    return;
  }
  try {
    const parent = await prisma.superAdminSubmodule.findUnique({ where: { id: submoduleId }, select: { productId: true } });
    if (!parent || parent.productId !== productId) {
      fail(res, 400, 'Selected submodule does not belong to the selected product.');
      return;
    }
    const data = { productId, submoduleId, name, code, description, icon, displayOrder, monthlyPrice, yearlyPrice, status };
    const feature = req.params.id
      ? await prisma.superAdminFeature.update({ where: { id: req.params.id }, data })
      : await prisma.superAdminFeature.create({ data });
    res.status(req.params.id ? 200 : 201).json({ success: true, data: feature });
  } catch (error) {
    handleError(res, error, 'save feature');
  }
}

export async function deleteFeature(req: Request, res: Response): Promise<void> {
  try {
    await prisma.superAdminFeature.delete({ where: { id: req.params.id } });
    res.json({ success: true, message: 'Feature deleted.' });
  } catch (error) {
    handleError(res, error, 'delete feature');
  }
}

