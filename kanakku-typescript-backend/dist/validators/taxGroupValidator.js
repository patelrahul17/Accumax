"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.updateTaxGroupValidator = exports.createTaxGroupValidator = void 0;
const express_validator_1 = require("express-validator");
const prisma_1 = require("../lib/prisma");
const handleValidationErrors = (req, res, next) => {
    const errors = (0, express_validator_1.validationResult)(req);
    if (!errors.isEmpty()) {
        const formattedErrors = {};
        for (const err of errors.array()) {
            const e = err;
            const path = e.path || 'general';
            formattedErrors[path] = e.msg;
        }
        res.status(422).json({
            message: 'Validation failed',
            errors: formattedErrors,
        });
        return;
    }
    next();
};
const createChains = [
    (0, express_validator_1.body)('tax_name')
        .notEmpty()
        .withMessage('Tax name is required')
        .isLength({ min: 2, max: 30 })
        .withMessage('Tax name must be between 2 and 30 characters')
        .custom(async (value) => {
        const existing = await prisma_1.prisma.taxGroup.findFirst({
            where: { tax_name: { equals: value } },
        });
        if (existing) {
            throw new Error('Tax name already exists');
        }
        return true;
    }),
    (0, express_validator_1.body)('tax_rate_ids')
        .isArray({ min: 1 })
        .withMessage('At least one tax rate must be selected'),
];
const updateChains = [
    (0, express_validator_1.body)('tax_name')
        .optional()
        .isLength({ min: 2, max: 30 })
        .withMessage('Tax name must be between 2 and 30 characters')
        .custom(async (value, { req }) => {
        if (!value)
            return true;
        const id = req.params?.id;
        const existing = await prisma_1.prisma.taxGroup.findFirst({
            where: {
                tax_name: { equals: value },
                NOT: id ? { id } : undefined,
            },
        });
        if (existing) {
            throw new Error('Tax name already exists');
        }
        return true;
    }),
    (0, express_validator_1.body)('tax_rate_ids').optional().isArray().withMessage('Tax rate IDs must be an array'),
];
exports.createTaxGroupValidator = [
    ...createChains,
    handleValidationErrors,
];
exports.updateTaxGroupValidator = [
    ...updateChains,
    handleValidationErrors,
];
module.exports = {
    createTaxGroupValidator: exports.createTaxGroupValidator,
    updateTaxGroupValidator: exports.updateTaxGroupValidator,
};
module.exports.createTaxGroupValidator = exports.createTaxGroupValidator;
module.exports.updateTaxGroupValidator = exports.updateTaxGroupValidator;
//# sourceMappingURL=taxGroupValidator.js.map