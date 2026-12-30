"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.updateCategoryValidator = exports.createCategoryValidator = void 0;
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
    (0, express_validator_1.body)('category_name')
        .notEmpty()
        .withMessage('Category name is required')
        .isLength({ min: 3 })
        .withMessage('Category name must be at least 3 characters')
        .custom(async (value) => {
        const existing = await prisma_1.prisma.category.findFirst({
            where: { category_name: { equals: value } },
        });
        if (existing) {
            throw new Error('Category name already exists');
        }
        return true;
    }),
    (0, express_validator_1.body)('slug')
        .notEmpty()
        .withMessage('Category slug is required')
        .isLength({ min: 3 })
        .withMessage('Category slug must be at least 3 characters')
        .custom(async (value) => {
        const existing = await prisma_1.prisma.category.findFirst({
            where: { slug: { equals: value } },
        });
        if (existing) {
            throw new Error('Category slug already exists');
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
    (0, express_validator_1.body)('category_image')
        .optional()
        .custom((value, { req }) => {
        if (!req.file && value === '') {
            throw new Error('Category image cannot be empty if provided');
        }
        return true;
    }),
    (0, express_validator_1.body)('category_name')
        .optional()
        .isLength({ min: 3 })
        .withMessage('Category name must be at least 3 characters')
        .custom(async (value, { req }) => {
        const id = req.params?.id;
        const existing = await prisma_1.prisma.category.findFirst({
            where: {
                category_name: { equals: value },
                NOT: id ? { id } : undefined,
            },
        });
        if (existing) {
            throw new Error('Category name already exists');
        }
        return true;
    }),
    (0, express_validator_1.body)('slug')
        .optional()
        .isLength({ min: 3 })
        .withMessage('Category slug must be at least 3 characters')
        .custom(async (value, { req }) => {
        const id = req.params?.id;
        const existing = await prisma_1.prisma.category.findFirst({
            where: {
                slug: { equals: value },
                NOT: id ? { id } : undefined,
            },
        });
        if (existing) {
            throw new Error('Category slug already exists');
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
exports.createCategoryValidator = [
    ...createChains,
    createFinaliser,
];
exports.updateCategoryValidator = [
    ...updateChains,
    updateFinaliser,
];
module.exports = {
    createCategoryValidator: exports.createCategoryValidator,
    updateCategoryValidator: exports.updateCategoryValidator,
};
module.exports.createCategoryValidator = exports.createCategoryValidator;
module.exports.updateCategoryValidator = exports.updateCategoryValidator;
//# sourceMappingURL=categoryValidator.js.map