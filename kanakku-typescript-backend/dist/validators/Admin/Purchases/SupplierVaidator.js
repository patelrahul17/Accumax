"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createSupplierValidator = void 0;
const express_validator_1 = require("express-validator");
const prisma_1 = require("../../../lib/prisma");
exports.createSupplierValidator = [
    (0, express_validator_1.body)('supplier_name')
        .trim()
        .notEmpty()
        .withMessage('Supplier name is required')
        .isLength({ min: 2 })
        .withMessage('Supplier name must be at least 2 characters')
        .isLength({ max: 50 })
        .withMessage('Supplier name cannot exceed 50 characters'),
    (0, express_validator_1.body)('supplier_email')
        .trim()
        .notEmpty()
        .withMessage('Supplier email is required')
        .isEmail()
        .withMessage('Invalid email address')
        .custom(async (value) => {
        const existing = await prisma_1.prisma.supplier.findFirst({
            where: { supplier_email: value, isDeleted: false },
        });
        if (existing) {
            throw new Error('Supplier email already exists');
        }
        return true;
    }),
    (0, express_validator_1.body)('supplier_phone')
        .trim()
        .notEmpty()
        .withMessage('Supplier phone is required')
        .withMessage('Invalid phone number'),
    (0, express_validator_1.body)('balance')
        .trim()
        .optional()
        .isNumeric()
        .withMessage('Balance must be a valid number')
        .custom((value, { req }) => {
        if (value == 0) {
            req.body.balance_type = null;
        }
        return true;
    }),
    (0, express_validator_1.body)('balance_type')
        .trim()
        .optional()
        .custom((value, { req }) => {
        const balance = req.body.balance;
        if (balance && balance != 0) {
            if (!['credit', 'debit'].includes(value)) {
                throw new Error("Balance type must be either 'credit' or 'debit'");
            }
        }
        return true;
    }),
    (0, express_validator_1.body)('password')
        .optional()
        .isLength({ min: 6 })
        .withMessage('Password must be at least 6 characters long'),
    (req, res, next) => {
        const errors = (0, express_validator_1.validationResult)(req);
        if (!errors.isEmpty()) {
            const formattedErrors = {};
            errors.array().forEach((err) => {
                const e = err;
                const key = e.path ?? e.param ?? 'unknown';
                if (!formattedErrors[key]) {
                    formattedErrors[key] = e.msg;
                }
            });
            res.status(422).json({
                message: 'Validation failed',
                errors: formattedErrors,
            });
            return;
        }
        next();
    },
];
module.exports = {
    createSupplierValidator: exports.createSupplierValidator,
};
module.exports.createSupplierValidator = exports.createSupplierValidator;
//# sourceMappingURL=SupplierVaidator.js.map