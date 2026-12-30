"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createCurrencyValidator = void 0;
const express_validator_1 = require("express-validator");
const prisma_1 = require("../lib/prisma");
const validate = (req, res, next) => {
    const errors = (0, express_validator_1.validationResult)(req);
    if (!errors.isEmpty()) {
        const formattedErrors = {};
        for (const err of errors.array()) {
            const field = err.path ?? 'general';
            if (!formattedErrors[field]) {
                formattedErrors[field] = err.msg;
            }
        }
        res.status(422).json({
            success: false,
            message: 'Validation failed',
            errors: formattedErrors,
        });
        return;
    }
    next();
};
exports.createCurrencyValidator = [
    (0, express_validator_1.body)('name')
        .trim()
        .notEmpty()
        .withMessage('Currency name is required')
        .isLength({ min: 2 })
        .withMessage('Currency name must be at least 2 characters')
        .isLength({ max: 50 })
        .withMessage('Currency name cannot exceed 50 characters')
        .custom(async (value) => {
        const existing = await prisma_1.prisma.currency.findFirst({
            where: {
                name: { equals: value },
                isDeleted: false,
            },
        });
        if (existing) {
            throw new Error('Currency name already exists');
        }
        return true;
    }),
    (0, express_validator_1.body)('code')
        .trim()
        .notEmpty()
        .withMessage('Currency code is required')
        .isLength({ min: 3, max: 3 })
        .withMessage('Currency code must be exactly 3 characters')
        .isUppercase()
        .withMessage('Currency code must be uppercase')
        .custom(async (value) => {
        const existing = await prisma_1.prisma.currency.findFirst({
            where: {
                code: { equals: value },
                isDeleted: false,
            },
        });
        if (existing) {
            throw new Error('Currency code already exists');
        }
        return true;
    }),
    (0, express_validator_1.body)('symbol')
        .trim()
        .notEmpty()
        .withMessage('Currency symbol is required')
        .isLength({ max: 5 })
        .withMessage('Currency symbol cannot exceed 5 characters'),
    (0, express_validator_1.body)('isDefault')
        .optional()
        .isBoolean()
        .withMessage('isDefault must be a boolean value'),
    (0, express_validator_1.body)('status')
        .optional()
        .isBoolean()
        .withMessage('status must be a boolean value'),
    validate,
];
module.exports = {
    createCurrencyValidator: exports.createCurrencyValidator,
};
module.exports.createCurrencyValidator = exports.createCurrencyValidator;
//# sourceMappingURL=currencyValidator.js.map