"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createExpenseValidator = void 0;
const express_validator_1 = require("express-validator");
exports.createExpenseValidator = [
    (0, express_validator_1.body)('amount')
        .notEmpty()
        .withMessage('Amount is required')
        .isFloat({ gt: 0 })
        .withMessage('Amount must be greater than 0'),
    (0, express_validator_1.body)('expenseDate')
        .notEmpty()
        .withMessage('Expense date is required')
        .isISO8601()
        .withMessage('Invalid date format'),
    (0, express_validator_1.body)('paymentStatus')
        .optional({ checkFalsy: true })
        .isIn(['PAID', 'CANCELLED', 'PENDING'])
        .withMessage('Invalid payment status'),
    (0, express_validator_1.body)('description').optional({ checkFalsy: true }).isString(),
    (0, express_validator_1.body)('currencyCode')
        .optional({ checkFalsy: true })
        .isString()
        .isLength({ min: 3, max: 3 })
        .withMessage('currencyCode must be a 3-character ISO currency code'),
    (0, express_validator_1.body)('exchangeRate')
        .optional()
        .isFloat({ gt: 0 })
        .withMessage('exchangeRate must be a positive number'),
];
module.exports = { createExpenseValidator: exports.createExpenseValidator };
module.exports.createExpenseValidator = exports.createExpenseValidator;
//# sourceMappingURL=expenseValidator.js.map