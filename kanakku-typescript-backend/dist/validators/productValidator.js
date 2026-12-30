"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.updateProductValidator = exports.createProductValidator = void 0;
const express_validator_1 = require("express-validator");
const prisma_1 = require("../lib/prisma");
const productValidationRules = (isUpdate = false) => {
    const requiredOrOptional = (chain, message) => isUpdate ? chain.optional() : chain.notEmpty().withMessage(message);
    return [
        requiredOrOptional((0, express_validator_1.body)('item_type'), 'Item type is required')
            .isIn(['Product', 'Service']).withMessage('Invalid item type'),
        requiredOrOptional((0, express_validator_1.body)('name'), 'Product name is required')
            .isLength({ min: 2 }).withMessage('Product name must be at least 2 characters')
            .isLength({ max: 50 }).withMessage('Product name cannot exceed 50 characters'),
        requiredOrOptional((0, express_validator_1.body)('code'), 'Product code is required'),
        requiredOrOptional((0, express_validator_1.body)('category'), 'Category is required'),
        requiredOrOptional((0, express_validator_1.body)('brand'), 'Brand is required'),
        requiredOrOptional((0, express_validator_1.body)('unit'), 'Unit is required'),
        requiredOrOptional((0, express_validator_1.body)('selling_price'), 'Selling price is required')
            .isFloat({ gt: 0 }).withMessage('Selling price must be greater than 0'),
        requiredOrOptional((0, express_validator_1.body)('purchase_price'), 'Purchase price is required')
            .isFloat({ gt: 0 }).withMessage('Purchase price must be greater than 0'),
        (0, express_validator_1.body)('selling_price').custom((value, { req }) => {
            if (value === undefined || req.body.purchase_price === undefined)
                return true;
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
        requiredOrOptional((0, express_validator_1.body)('discount_type'), 'Discount type is required')
            .isIn(['Percentage', 'Fixed']).withMessage('Invalid discount type'),
        requiredOrOptional((0, express_validator_1.body)('discount_value'), 'Discount value is required')
            .isFloat({ min: 0 }).withMessage('Discount value must be a non-negative number'),
        requiredOrOptional((0, express_validator_1.body)('tax'), 'Tax group is required'),
        requiredOrOptional((0, express_validator_1.body)('barcode'), 'Barcode is required'),
        requiredOrOptional((0, express_validator_1.body)('alert_quantity'), 'Alert quantity is required')
            .isInt({ min: 0 }).withMessage('Alert quantity must be a non-negative integer'),
        requiredOrOptional((0, express_validator_1.body)('description'), 'Product description is required')
            .isLength({ max: 500 }).withMessage('Product description cannot exceed 500 characters'),
    ];
};
const commonErrorHandler = (req, res, next) => {
    const errors = (0, express_validator_1.validationResult)(req);
    if (errors.isEmpty()) {
        next();
        return;
    }
    const formatted = {};
    for (const err of errors.array()) {
        const path = err.path
            ?? err.param
            ?? 'general';
        if (!formatted[path])
            formatted[path] = err.msg;
    }
    res.status(422).json({ message: 'Validation failed', errors: formatted });
};
exports.createProductValidator = [
    ...productValidationRules(),
    (0, express_validator_1.body)('name').custom(async (value) => {
        const existing = await prisma_1.prisma.product.findFirst({ where: { name: String(value) } });
        if (existing)
            throw new Error('Product name already exists');
        return true;
    }),
    (0, express_validator_1.body)('code').custom(async (value) => {
        const existing = await prisma_1.prisma.product.findFirst({ where: { code: String(value) } });
        if (existing)
            throw new Error('Product code already exists');
        return true;
    }),
    (0, express_validator_1.body)('barcode').custom(async (value) => {
        const existing = await prisma_1.prisma.product.findFirst({ where: { barcode: String(value) } });
        if (existing)
            throw new Error('Barcode already exists');
        return true;
    }),
    commonErrorHandler,
];
exports.updateProductValidator = [
    ...productValidationRules(true),
    (0, express_validator_1.param)('id').notEmpty().withMessage('Product ID is required'),
    (0, express_validator_1.body)('name').custom(async (value, { req }) => {
        if (value === undefined)
            return true;
        const id = req.params?.id;
        const existing = await prisma_1.prisma.product.findFirst({
            where: { name: String(value), NOT: id ? { id } : undefined },
        });
        if (existing)
            throw new Error('Product name already exists');
        return true;
    }),
    (0, express_validator_1.body)('code').custom(async (value, { req }) => {
        if (value === undefined)
            return true;
        const id = req.params?.id;
        const existing = await prisma_1.prisma.product.findFirst({
            where: { code: String(value), NOT: id ? { id } : undefined },
        });
        if (existing)
            throw new Error('Product code already exists');
        return true;
    }),
    (0, express_validator_1.body)('barcode').custom(async (value, { req }) => {
        if (value === undefined)
            return true;
        const id = req.params?.id;
        const existing = await prisma_1.prisma.product.findFirst({
            where: { barcode: String(value), NOT: id ? { id } : undefined },
        });
        if (existing)
            throw new Error('Barcode already exists');
        return true;
    }),
    commonErrorHandler,
];
module.exports = { createProductValidator: exports.createProductValidator, updateProductValidator: exports.updateProductValidator };
module.exports.createProductValidator = exports.createProductValidator;
module.exports.updateProductValidator = exports.updateProductValidator;
//# sourceMappingURL=productValidator.js.map