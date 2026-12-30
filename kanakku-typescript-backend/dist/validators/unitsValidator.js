"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.updateUnitValidator = exports.createUnitValidator = void 0;
const express_validator_1 = require("express-validator");
const prisma_1 = require("../lib/prisma");
const handleValidationResult = (req, res, next) => {
    const errors = (0, express_validator_1.validationResult)(req);
    if (!errors.isEmpty()) {
        const formattedErrors = {};
        for (const err of errors.array()) {
            const e = err;
            const path = e.path || 'general';
            if (!formattedErrors[path]) {
                formattedErrors[path] = e.msg;
            }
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
    (0, express_validator_1.body)('unit_name')
        .notEmpty()
        .withMessage('Unit name is required')
        .matches(/^[A-Za-z\s]+$/)
        .withMessage('Unit name must contain only letters and spaces')
        .isLength({ min: 2 })
        .withMessage('Unit name must be at least 2 characters')
        .custom(async (value) => {
        const existing = await prisma_1.prisma.unit.findFirst({
            where: { unit_name: { equals: value } },
        });
        if (existing) {
            throw new Error('Unit name already exists');
        }
        return true;
    }),
    (0, express_validator_1.body)('short_name')
        .notEmpty()
        .withMessage('Short name is required')
        .isAlpha()
        .withMessage('Short name must contain only letters')
        .isLength({ min: 1 })
        .withMessage('Short name must be at least 1 characters'),
    (0, express_validator_1.body)('status')
        .notEmpty()
        .withMessage('Status is required')
        .isBoolean()
        .withMessage('Status must be a boolean value'),
];
const updateChains = [
    (0, express_validator_1.body)('unit_name')
        .optional()
        .matches(/^[A-Za-z\s]+$/)
        .withMessage('Unit name must contain only letters and spaces')
        .isLength({ min: 2 })
        .withMessage('Unit name must be at least 2 characters')
        .custom(async (value, { req }) => {
        if (typeof value === 'undefined')
            return true;
        const unitId = req.params?.id;
        if (!unitId)
            throw new Error('Unit ID is required for update');
        const existing = await prisma_1.prisma.unit.findFirst({
            where: { unit_name: { equals: value } },
        });
        if (existing && existing.id !== unitId) {
            throw new Error('Unit name already exists');
        }
        return true;
    }),
    (0, express_validator_1.body)('short_name')
        .optional()
        .isAlpha()
        .withMessage('Short name must contain only letters')
        .isLength({ min: 1 })
        .withMessage('Short name must be at least 1 characters'),
    (0, express_validator_1.body)('status').optional().isBoolean().withMessage('Status must be a boolean value'),
];
exports.createUnitValidator = [
    ...createChains,
    handleValidationResult,
];
exports.updateUnitValidator = [
    ...updateChains,
    handleValidationResult,
];
module.exports = {
    createUnitValidator: exports.createUnitValidator,
    updateUnitValidator: exports.updateUnitValidator,
};
module.exports.createUnitValidator = exports.createUnitValidator;
module.exports.updateUnitValidator = exports.updateUnitValidator;
//# sourceMappingURL=unitsValidator.js.map