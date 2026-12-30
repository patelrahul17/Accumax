"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.updateBankDetailStatusValidator = exports.idValidator = exports.updateBankDetailValidator = exports.createBankDetailValidator = void 0;
const express_validator_1 = require("express-validator");
const prisma_1 = require("../lib/prisma");
const validate = (req, res, next) => {
    const errors = (0, express_validator_1.validationResult)(req);
    if (!errors.isEmpty()) {
        const formattedErrors = {};
        for (const err of errors.array()) {
            const field = err.path;
            if (!formattedErrors[field]) {
                formattedErrors[field] = err.msg;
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
exports.createBankDetailValidator = [
    (0, express_validator_1.body)('accountHoldername')
        .trim()
        .notEmpty()
        .withMessage('Account holder name is required')
        .isLength({ min: 2 })
        .withMessage('Account holder name must be at least 2 characters')
        .isLength({ max: 100 })
        .withMessage('Account holder name cannot exceed 100 characters'),
    (0, express_validator_1.body)('bankName')
        .trim()
        .notEmpty()
        .withMessage('Bank name is required')
        .isLength({ min: 2 })
        .withMessage('Bank name must be at least 2 characters')
        .isLength({ max: 100 })
        .withMessage('Bank name cannot exceed 100 characters'),
    (0, express_validator_1.body)('branchName')
        .trim()
        .notEmpty()
        .withMessage('Branch name is required')
        .isLength({ min: 2 })
        .withMessage('Branch name must be at least 2 characters')
        .isLength({ max: 100 })
        .withMessage('Branch name cannot exceed 100 characters'),
    (0, express_validator_1.body)('accountNumber')
        .trim()
        .notEmpty()
        .withMessage('Account number is required')
        .isLength({ min: 5 })
        .withMessage('Account number must be at least 5 characters')
        .isLength({ max: 20 })
        .withMessage('Account number cannot exceed 20 characters')
        .custom(async (value) => {
        const existingAccount = await prisma_1.prisma.bankDetail.findFirst({
            where: { accountNumber: value, isDeleted: false },
        });
        if (existingAccount) {
            throw new Error('Account number already exists');
        }
        return true;
    }),
    (0, express_validator_1.body)('IFSCCode')
        .trim()
        .notEmpty()
        .withMessage('Bank code is required')
        .isLength({ min: 4 })
        .withMessage('Bank code must be at least 4 characters')
        .isLength({ max: 40 })
        .withMessage('Bank code cannot exceed 40 characters'),
    (0, express_validator_1.body)('bankCodeType')
        .optional({ nullable: true })
        .trim()
        .isLength({ max: 20 })
        .withMessage('Invalid bank code type'),
    (0, express_validator_1.body)('userId')
        .notEmpty()
        .withMessage('User ID is required')
        .custom(async (value) => {
        const user = await prisma_1.prisma.user.findUnique({ where: { id: value } });
        if (!user) {
            throw new Error('User not found');
        }
        return true;
    }),
    (0, express_validator_1.body)('status')
        .optional()
        .isBoolean()
        .withMessage('Status must be a boolean value'),
    (0, express_validator_1.body)('currencyCode')
        .optional({ checkFalsy: true })
        .trim()
        .isLength({ min: 3, max: 3 })
        .withMessage('Currency code must be a 3-letter ISO code'),
    validate,
];
exports.updateBankDetailValidator = [
    (0, express_validator_1.param)('id')
        .notEmpty()
        .withMessage('Bank detail ID is required')
        .custom(async (value) => {
        const bankDetail = await prisma_1.prisma.bankDetail.findFirst({
            where: { id: value, isDeleted: false },
        });
        if (!bankDetail) {
            throw new Error('Bank detail not found');
        }
        return true;
    }),
    (0, express_validator_1.body)('accountHoldername')
        .optional()
        .trim()
        .isLength({ min: 2 })
        .withMessage('Account holder name must be at least 2 characters')
        .isLength({ max: 100 })
        .withMessage('Account holder name cannot exceed 100 characters'),
    (0, express_validator_1.body)('bankName')
        .optional()
        .trim()
        .isLength({ min: 2 })
        .withMessage('Bank name must be at least 2 characters')
        .isLength({ max: 100 })
        .withMessage('Bank name cannot exceed 100 characters'),
    (0, express_validator_1.body)('branchName')
        .optional()
        .trim()
        .isLength({ min: 2 })
        .withMessage('Branch name must be at least 2 characters')
        .isLength({ max: 100 })
        .withMessage('Branch name cannot exceed 100 characters'),
    (0, express_validator_1.body)('accountNumber')
        .optional()
        .trim()
        .isLength({ min: 5 })
        .withMessage('Account number must be at least 5 characters')
        .isLength({ max: 20 })
        .withMessage('Account number cannot exceed 20 characters')
        .custom(async (value, { req }) => {
        const id = req.params?.id;
        const existingAccount = await prisma_1.prisma.bankDetail.findFirst({
            where: {
                accountNumber: value,
                isDeleted: false,
                NOT: { id },
            },
        });
        if (existingAccount) {
            throw new Error('Account number already exists');
        }
        return true;
    }),
    (0, express_validator_1.body)('IFSCCode')
        .optional()
        .trim()
        .isLength({ min: 4 })
        .withMessage('Bank code must be at least 4 characters')
        .isLength({ max: 40 })
        .withMessage('Bank code cannot exceed 40 characters'),
    (0, express_validator_1.body)('bankCodeType')
        .optional({ nullable: true })
        .trim()
        .isLength({ max: 20 })
        .withMessage('Invalid bank code type'),
    (0, express_validator_1.body)('status')
        .optional()
        .isBoolean()
        .withMessage('Status must be a boolean value'),
    (0, express_validator_1.body)('currencyCode')
        .optional({ checkFalsy: true })
        .trim()
        .isLength({ min: 3, max: 3 })
        .withMessage('Currency code must be a 3-letter ISO code'),
    validate,
];
exports.idValidator = [
    (0, express_validator_1.param)('id')
        .notEmpty()
        .withMessage('Bank detail ID is required'),
    validate,
];
exports.updateBankDetailStatusValidator = [
    (0, express_validator_1.param)('id')
        .notEmpty()
        .withMessage('Bank detail ID is required')
        .custom(async (value) => {
        const bankDetail = await prisma_1.prisma.bankDetail.findFirst({
            where: { id: value, isDeleted: false },
        });
        if (!bankDetail) {
            throw new Error('Bank detail not found');
        }
        return true;
    }),
    (0, express_validator_1.body)('status')
        .notEmpty()
        .withMessage('Status is required')
        .isBoolean()
        .withMessage('Status must be a boolean value'),
    validate,
];
module.exports = {
    createBankDetailValidator: exports.createBankDetailValidator,
    updateBankDetailValidator: exports.updateBankDetailValidator,
    idValidator: exports.idValidator,
    updateBankDetailStatusValidator: exports.updateBankDetailStatusValidator,
};
module.exports.createBankDetailValidator = exports.createBankDetailValidator;
module.exports.updateBankDetailValidator = exports.updateBankDetailValidator;
module.exports.idValidator = exports.idValidator;
module.exports.updateBankDetailStatusValidator = exports.updateBankDetailStatusValidator;
//# sourceMappingURL=bankDetailValidator.js.map