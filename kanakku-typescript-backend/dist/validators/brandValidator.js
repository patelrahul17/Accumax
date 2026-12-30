"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.updateBrandValidator = exports.createBrandValidator = void 0;
const express_validator_1 = require("express-validator");
const prisma_1 = require("../lib/prisma");
function formatValidationErrors(errorsArr) {
    const formatted = {};
    for (const err of errorsArr) {
        const e = err;
        const path = e.path || 'general';
        if (!formatted[path]) {
            formatted[path] = '';
        }
        formatted[path] = e.msg;
    }
    return formatted;
}
const createChains = [
    (0, express_validator_1.body)('brand_name')
        .notEmpty()
        .withMessage('Brand name is required')
        .isLength({ min: 3 })
        .withMessage('Brand name must be at least 3 characters')
        .custom(async (value) => {
        const existing = await prisma_1.prisma.brand.findFirst({
            where: { brand_name: { equals: value } },
        });
        if (existing) {
            throw new Error('Brand name already exists');
        }
        return true;
    }),
];
const createFinaliser = (req, res, next) => {
    const errors = (0, express_validator_1.validationResult)(req);
    if (!errors.isEmpty()) {
        res.status(422).json({
            message: 'Validation failed',
            errors: formatValidationErrors(errors.array()),
        });
        return;
    }
    next();
};
const updateChains = [
    (0, express_validator_1.body)('brand_image')
        .optional()
        .custom((value, { req }) => {
        if (value === '' && !req.file) {
            throw new Error('Brand image cannot be empty if provided');
        }
        return true;
    }),
    (0, express_validator_1.body)('brand_name')
        .optional()
        .isLength({ min: 3 })
        .withMessage('Brand name must be at least 3 characters')
        .custom(async (value, { req }) => {
        const id = req.params?.id;
        const existing = await prisma_1.prisma.brand.findFirst({
            where: {
                brand_name: { equals: value },
                NOT: id ? { id } : undefined,
            },
        });
        if (existing) {
            throw new Error('Brand name already exists');
        }
        return true;
    }),
];
const updateFinaliser = (req, res, next) => {
    const errors = (0, express_validator_1.validationResult)(req);
    if (!errors.isEmpty()) {
        res.status(422).json({
            message: 'Validation failed',
            errors: formatValidationErrors(errors.array()),
        });
        return;
    }
    next();
};
exports.createBrandValidator = [
    ...createChains,
    createFinaliser,
];
exports.updateBrandValidator = [
    ...updateChains,
    updateFinaliser,
];
module.exports = {
    createBrandValidator: exports.createBrandValidator,
    updateBrandValidator: exports.updateBrandValidator,
};
module.exports.createBrandValidator = exports.createBrandValidator;
module.exports.updateBrandValidator = exports.updateBrandValidator;
//# sourceMappingURL=brandValidator.js.map