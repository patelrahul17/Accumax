import type { Request, Response } from 'express';
import { Prisma } from '@prisma/client';

import { prisma } from '../lib/prisma';

type Body = Record<string, unknown>;

interface TemplateInput {
  productId: number;
  templateName: string;
  templateDescription: string;
  modules: Prisma.InputJsonValue;
  selectedFeatures: Prisma.InputJsonValue;
  selectedFeatureIds: string[];
  subtotal: number;
  discountType: 'percentage' | 'fixed';
  discountValue: number;
  discountAmount: number;
  finalPrice: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function bodyOf(req: Request): Body {
  return isRecord(req.body) ? req.body : {};
}

function positiveId(value: unknown): number | null {
  const parsed = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : Number.NaN;
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

function nonNegativeNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
}

function fail(res: Response, status: number, message: string): void {
  res.status(status).json({ success: false, message });
}

function handleError(res: Response, error: unknown): void {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2025') {
      fail(res, 404, 'Product Matrix template not found.');
      return;
    }
    if (error.code === 'P2003') {
      fail(res, 400, 'The template references a product that does not exist.');
      return;
    }
  }
  console.error('Super Admin Product Matrix request failed:', error);
  fail(res, 500, 'Unable to complete the Product Matrix request.');
}

function templateInput(req: Request, res: Response, routeProductId?: unknown): TemplateInput | null {
  const body = bodyOf(req);
  const productId = positiveId(routeProductId ?? body.productId);
  const templateName = typeof body.templateName === 'string' ? body.templateName.trim() : '';
  const templateDescription = typeof body.templateDescription === 'string'
    ? body.templateDescription.trim()
    : '';
  const discountType = body.discountType === 'percentage' || body.discountType === 'fixed'
    ? body.discountType
    : null;
  const subtotal = nonNegativeNumber(body.subtotal);
  const discountValue = nonNegativeNumber(body.discountValue);
  const discountAmount = nonNegativeNumber(body.discountAmount);
  const finalPrice = nonNegativeNumber(body.finalPrice);
  const modules = body.modules;
  const selectedFeatures = body.selectedFeatures;
  const selectedFeatureIds = Array.isArray(selectedFeatures)
    ? selectedFeatures.map((feature) => isRecord(feature) && typeof feature.featureId === 'string'
      ? feature.featureId
      : null)
    : [];
  const validSelectedFeatureIds = selectedFeatureIds.filter((id): id is string => id !== null);
  const expectedDiscountAmount = subtotal === null || discountValue === null
    ? Number.NaN
    : discountType === 'percentage'
      ? subtotal * Math.min(100, discountValue) / 100
      : Math.min(subtotal, discountValue);

  if (
    productId === null
    || !templateName
    || templateName.length > 191
    || !templateDescription
    || !discountType
    || subtotal === null
    || discountValue === null
    || discountAmount === null
    || finalPrice === null
    || !Array.isArray(modules)
    || !Array.isArray(selectedFeatures)
    || selectedFeatures.length === 0
    || selectedFeatureIds.some((id) => id === null)
    || new Set(selectedFeatureIds).size !== selectedFeatureIds.length
    || (discountType === 'percentage' && discountValue > 100)
    || !Number.isFinite(expectedDiscountAmount)
    || Math.abs(discountAmount - expectedDiscountAmount) > 0.01
    || Math.abs(finalPrice - (subtotal - discountAmount)) > 0.01
  ) {
    fail(res, 400, 'Provide a template name, description, selected features, and valid price values.');
    return null;
  }

  return {
    productId,
    templateName,
    templateDescription,
    modules: modules as Prisma.InputJsonValue,
    selectedFeatures: selectedFeatures as Prisma.InputJsonValue,
    selectedFeatureIds: validSelectedFeatureIds,
    subtotal,
    discountType,
    discountValue,
    discountAmount,
    finalPrice,
  };
}

async function validateProductFeatures(
  input: TemplateInput,
  res: Response,
): Promise<{ name: string; description: string } | null> {
  const product = await prisma.superAdminProduct.findUnique({
    where: { id: input.productId },
    select: { name: true, description: true },
  });
  if (!product) {
    fail(res, 404, 'Product not found.');
    return null;
  }

  const features = await prisma.superAdminFeature.findMany({
    where: { id: { in: input.selectedFeatureIds }, productId: input.productId },
    select: { id: true },
  });
  if (features.length !== input.selectedFeatureIds.length) {
    fail(res, 400, 'Selected features must belong to the chosen product.');
    return null;
  }
  return product;
}

export async function listProductMatrixTemplates(req: Request, res: Response): Promise<void> {
  const productId = positiveId(req.params.productId);
  if (productId === null) {
    fail(res, 400, 'A valid product ID is required.');
    return;
  }

  try {
    const product = await prisma.superAdminProduct.findUnique({
      where: { id: productId },
      select: { id: true },
    });
    if (!product) {
      fail(res, 404, 'Product not found.');
      return;
    }

    const templates = await prisma.superAdminProductMatrixTemplate.findMany({
      where: { productId },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ success: true, data: templates });
  } catch (error) {
    handleError(res, error);
  }
}

export async function getProductMatrixTemplate(req: Request, res: Response): Promise<void> {
  const productId = positiveId(req.params.productId);
  const templateId = typeof req.params.templateId === 'string' ? req.params.templateId.trim() : '';
  if (productId === null || !templateId) {
    fail(res, 400, 'A valid product ID and template ID are required.');
    return;
  }

  try {
    const template = await prisma.superAdminProductMatrixTemplate.findFirst({
      where: { id: templateId, productId },
    });
    if (!template) {
      fail(res, 404, 'Product Matrix template not found.');
      return;
    }
    res.json({ success: true, data: template });
  } catch (error) {
    handleError(res, error);
  }
}

async function createTemplate(req: Request, res: Response, routeProductId?: unknown): Promise<void> {
  const input = templateInput(req, res, routeProductId);
  if (!input) return;

  try {
    const product = await validateProductFeatures(input, res);
    if (!product) return;
    const template = await prisma.superAdminProductMatrixTemplate.create({
      data: {
        productId: input.productId,
        productName: product.name,
        description: product.description,
        templateName: input.templateName,
        templateDescription: input.templateDescription,
        modules: input.modules,
        selectedFeatures: input.selectedFeatures,
        subtotal: input.subtotal,
        discountType: input.discountType,
        discountValue: input.discountValue,
        discountAmount: input.discountAmount,
        finalPrice: input.finalPrice,
      },
    });
    res.status(201).json({ success: true, data: template });
  } catch (error) {
    handleError(res, error);
  }
}

export async function createProductMatrixTemplate(req: Request, res: Response): Promise<void> {
  await createTemplate(req, res, req.params.productId);
}

export async function saveProductMatrixTemplate(req: Request, res: Response): Promise<void> {
  await createTemplate(req, res);
}

export async function updateProductMatrixTemplate(req: Request, res: Response): Promise<void> {
  const productId = positiveId(req.params.productId);
  const templateId = typeof req.params.templateId === 'string' ? req.params.templateId.trim() : '';
  if (productId === null || !templateId) {
    fail(res, 400, 'A valid product ID and template ID are required.');
    return;
  }

  const input = templateInput(req, res, productId);
  if (!input) return;

  try {
    const product = await validateProductFeatures(input, res);
    if (!product) return;
    const template = await prisma.superAdminProductMatrixTemplate.update({
      where: { id: templateId, productId },
      data: {
        productName: product.name,
        description: product.description,
        templateName: input.templateName,
        templateDescription: input.templateDescription,
        modules: input.modules,
        selectedFeatures: input.selectedFeatures,
        subtotal: input.subtotal,
        discountType: input.discountType,
        discountValue: input.discountValue,
        discountAmount: input.discountAmount,
        finalPrice: input.finalPrice,
      },
    });
    res.json({ success: true, data: template });
  } catch (error) {
    handleError(res, error);
  }
}

export async function deleteProductMatrixTemplate(req: Request, res: Response): Promise<void> {
  const productId = positiveId(req.params.productId);
  const templateId = typeof req.params.templateId === 'string' ? req.params.templateId.trim() : '';
  if (productId === null || !templateId) {
    fail(res, 400, 'A valid product ID and template ID are required.');
    return;
  }

  try {
    await prisma.superAdminProductMatrixTemplate.delete({
      where: { id: templateId, productId },
    });
    res.json({ success: true, message: 'Product Matrix template deleted.' });
  } catch (error) {
    handleError(res, error);
  }
}
