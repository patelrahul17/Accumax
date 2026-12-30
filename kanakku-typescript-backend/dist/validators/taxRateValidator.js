"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.updateTaxRateValidator = exports.createTaxRateValidator = void 0;
const express_validator_1 = require("express-validator");
const prisma_1 = require("../lib/prisma");
const TAX_REGIMES = ['GST_INDIA', 'VAT_GENERIC', 'US_SALES_TAX', 'NONE'];
const TAX_KINDS = ['CGST', 'SGST', 'IGST', 'UTGST', 'CESS', 'VAT', 'SALES_TAX'];
const KIND_REQUIRED_REGIMES = new Set(['GST_INDIA', 'US_SALES_TAX']);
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
function getUserId(req) {
    return req.user;
}
const createChains = [
    (0, express_validator_1.body)('name')
        .trim()
        .notEmpty()
        .withMessage('Name is required')
        .isLength({ min: 2, max: 50 })
        .withMessage('Name must be between 2 and 50 characters')
        .custom(async (value, { req }) => {
        const userId = getUserId(req);
        if (!userId)
            throw new Error('Unauthorized');
        const existing = await prisma_1.prisma.taxRate.findFirst({
            where: { userId, isDeleted: false, name: { equals: value } },
            select: { id: true },
        });
        if (existing)
            throw new Error('A tax rate with this name already exists');
        return true;
    }),
    (0, express_validator_1.body)('rate')
        .notEmpty()
        .withMessage('Rate is required')
        .isFloat({ min: 0, max: 100 })
        .withMessage('Rate must be a number between 0 and 100'),
    (0, express_validator_1.body)('regime')
        .notEmpty()
        .withMessage('Regime is required')
        .isIn(TAX_REGIMES)
        .withMessage(`Regime must be one of: ${TAX_REGIMES.join(', ')}`),
    (0, express_validator_1.body)('taxKind')
        .optional({ nullable: true })
        .isIn(TAX_KINDS)
        .withMessage(`Tax kind must be one of: ${TAX_KINDS.join(', ')}`)
        .bail()
        .custom((value, { req }) => {
        const regime = req.body?.regime;
        if (regime && KIND_REQUIRED_REGIMES.has(regime) && !value) {
            throw new Error(`Tax kind is required for ${regime}`);
        }
        return true;
    }),
    (0, express_validator_1.body)('regime').custom((regime, { req }) => {
        const kind = req.body?.taxKind;
        if (KIND_REQUIRED_REGIMES.has(regime) && !kind) {
            throw new Error(`Tax kind is required for ${regime}`);
        }
        return true;
    }),
    (0, express_validator_1.body)('countryId')
        .optional({ nullable: true })
        .isString()
        .withMessage('Country id must be a valid string'),
    (0, express_validator_1.body)('stateId')
        .optional({ nullable: true })
        .isString()
        .withMessage('State id must be a valid string'),
    (0, express_validator_1.body)('isActive').optional().isBoolean().withMessage('isActive must be true or false'),
];
const updateChains = [
    (0, express_validator_1.body)('name')
        .optional()
        .trim()
        .isLength({ min: 2, max: 50 })
        .withMessage('Name must be between 2 and 50 characters')
        .custom(async (value, { req }) => {
        const userId = getUserId(req);
        if (!userId)
            throw new Error('Unauthorized');
        const id = req.params?.id;
        const existing = await prisma_1.prisma.taxRate.findFirst({
            where: {
                userId,
                isDeleted: false,
                name: { equals: value },
                NOT: id ? { id } : undefined,
            },
            select: { id: true },
        });
        if (existing)
            throw new Error('A tax rate with this name already exists');
        return true;
    }),
    (0, express_validator_1.body)('rate')
        .optional()
        .isFloat({ min: 0, max: 100 })
        .withMessage('Rate must be a number between 0 and 100'),
    (0, express_validator_1.body)('regime')
        .optional()
        .isIn(TAX_REGIMES)
        .withMessage(`Regime must be one of: ${TAX_REGIMES.join(', ')}`),
    (0, express_validator_1.body)('taxKind')
        .optional({ nullable: true })
        .isIn(TAX_KINDS)
        .withMessage(`Tax kind must be one of: ${TAX_KINDS.join(', ')}`),
    (0, express_validator_1.body)('countryId')
        .optional({ nullable: true })
        .isString()
        .withMessage('Country id must be a valid string'),
    (0, express_validator_1.body)('stateId')
        .optional({ nullable: true })
        .isString()
        .withMessage('State id must be a valid string'),
    (0, express_validator_1.body)('isActive').optional().isBoolean().withMessage('isActive must be true or false'),
];
exports.createTaxRateValidator = [
    ...createChains,
    handleValidationErrors,
];
exports.updateTaxRateValidator = [
    ...updateChains,
    handleValidationErrors,
];
module.exports = {
    createTaxRateValidator: exports.createTaxRateValidator,
    updateTaxRateValidator: exports.updateTaxRateValidator,
};
module.exports.createTaxRateValidator = exports.createTaxRateValidator;
module.exports.updateTaxRateValidator = exports.updateTaxRateValidator;
//# sourceMappingURL=taxRateValidator.js.map