import type { Request, Response, NextFunction, RequestHandler } from 'express';
import { body, param, validationResult, ValidationChain } from 'express-validator';

import { prisma } from '../lib/prisma';

// On CREATE all business fields are required. On UPDATE the controller does a
// partial update (only writes fields present in the body), so create-required
// fields become `.optional()` — a status-only PUT must not 422 on `tax` etc.
// Format/range checks still run when a value IS supplied (optional() short-
// circuits only when the field is missing). CREATE rules are never weakened.
const productValidationRules = (isUpdate = false): ValidationChain[] => {
  const requiredOrOptional = (chain: ValidationChain, message: string): ValidationChain =>
    isUpdate ? chain.optional() : chain.notEmpty().withMessage(message);
  return [
    requiredOrOptional(body('item_type'), 'Item type is required')
      .isIn(['Product', 'Service']).withMessage('Invalid item type'),
    requiredOrOptional(body('name'), 'Product name is required')
      .isLength({ min: 2 }).withMessage('Product name must be at least 2 characters')
      .isLength({ max: 50 }).withMessage('Product name cannot exceed 50 characters'),
    requiredOrOptional(body('code'), 'Product code is required'),
    requiredOrOptional(body('category'), 'Category is required'),
    requiredOrOptional(body('brand'), 'Brand is required'),
    requiredOrOptional(body('unit'), 'Unit is required'),
    requiredOrOptional(body('selling_price'), 'Selling price is required')
      .isFloat({ gt: 0 }).withMessage('Selling price must be greater than 0'),
    requiredOrOptional(body('purchase_price'), 'Purchase price is required')
      .isFloat({ gt: 0 }).withMessage('Purchase price must be greater than 0'),
    // Cross-field price check: only meaningful when BOTH prices are supplied.
    // On a partial update either may be absent, so skip the check then.
    body('selling_price').custom((value, { req }) => {
      if (value === undefined || req.body.purchase_price === undefined) return true;
      const sellingPrice = parseFloat(String(value));
      const purchasePrice = parseFloat(String(req.body.purchase_price));
      if (Number.isNaN(sellingPrice) || Number.isNaN(purchasePrice)) {
        throw new Error('Selling price and purchase price must be valid numbers.');
      }
      if (sellingPrice <= purchasePrice) {
        throw new Error('Selling price must be greater than purchase price');
      }
      return true;
    }),
    requiredOrOptional(body('discount_type'), 'Discount type is required')
      .isIn(['Percentage', 'Fixed']).withMessage('Invalid discount type'),
    requiredOrOptional(body('discount_value'), 'Discount value is required')
      .isFloat({ min: 0 }).withMessage('Discount value must be a non-negative number'),
    requiredOrOptional(body('tax'), 'Tax group is required'),
    requiredOrOptional(body('barcode'), 'Barcode is required'),
    requiredOrOptional(body('alert_quantity'), 'Alert quantity is required')
      .isInt({ min: 0 }).withMessage('Alert quantity must be a non-negative integer'),
    requiredOrOptional(body('description'), 'Product description is required')
      .isLength({ max: 500 }).withMessage('Product description cannot exceed 500 characters'),
  ];
};

const commonErrorHandler: RequestHandler = (req: Request, res: Response, next: NextFunction): void => {
  const errors = validationResult(req);
  if (errors.isEmpty()) {
    next();
    return;
  }
  const formatted: Record<string, string> = {};
  for (const err of errors.array()) {
    const path = (err as unknown as { path?: string; param?: string }).path
      ?? (err as unknown as { param?: string }).param
      ?? 'general';
    if (!formatted[path]) formatted[path] = err.msg;
  }
  res.status(422).json({ message: 'Validation failed', errors: formatted });
};

export const createProductValidator: (ValidationChain | RequestHandler)[] = [
  ...productValidationRules(),
  body('name').custom(async (value) => {
    const existing = await prisma.product.findFirst({ where: { name: String(value) } });
    if (existing) throw new Error('Product name already exists');
    return true;
  }),
  body('code').custom(async (value) => {
    const existing = await prisma.product.findFirst({ where: { code: String(value) } });
    if (existing) throw new Error('Product code already exists');
    return true;
  }),
  body('barcode').custom(async (value) => {
    const existing = await prisma.product.findFirst({ where: { barcode: String(value) } });
    if (existing) throw new Error('Barcode already exists');
    return true;
  }),
  // Product image is optional — products can be created without an image.
  commonErrorHandler,
];

export const updateProductValidator: (ValidationChain | RequestHandler)[] = [
  ...productValidationRules(true),
  param('id').notEmpty().withMessage('Product ID is required'),
  // Uniqueness checks only apply to fields actually present in a partial update.
  body('name').custom(async (value, { req }) => {
    if (value === undefined) return true;
    const id = req.params?.id as string | undefined;
    const existing = await prisma.product.findFirst({
      where: { name: String(value), NOT: id ? { id } : undefined },
    });
    if (existing) throw new Error('Product name already exists');
    return true;
  }),
  body('code').custom(async (value, { req }) => {
    if (value === undefined) return true;
    const id = req.params?.id as string | undefined;
    const existing = await prisma.product.findFirst({
      where: { code: String(value), NOT: id ? { id } : undefined },
    });
    if (existing) throw new Error('Product code already exists');
    return true;
  }),
  body('barcode').custom(async (value, { req }) => {
    if (value === undefined) return true;
    const id = req.params?.id as string | undefined;
    const existing = await prisma.product.findFirst({
      where: { barcode: String(value), NOT: id ? { id } : undefined },
    });
    if (existing) throw new Error('Barcode already exists');
    return true;
  }),
  commonErrorHandler,
];

// CommonJS interop for legacy JS routes
module.exports = { createProductValidator, updateProductValidator };
module.exports.createProductValidator = createProductValidator;
module.exports.updateProductValidator = updateProductValidator;
