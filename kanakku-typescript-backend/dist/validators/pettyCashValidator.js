"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.returnPettyCashValidator = exports.createPettyCashValidator = void 0;
const express_validator_1 = require("express-validator");
const createChains = [
    (0, express_validator_1.body)('bankAccountId')
        .trim()
        .notEmpty()
        .withMessage('bankAccountId is required'),
    (0, express_validator_1.body)('paymentModeId')
        .trim()
        .notEmpty()
        .withMessage('paymentModeId is required'),
    (0, express_validator_1.body)('amount')
        .notEmpty()
        .withMessage('Amount is required')
        .isFloat({ gt: 0 })
        .withMessage('Amount must be greater than 0'),
];
const returnChains = [
    (0, express_validator_1.body)('bankAccountId')
        .trim()
        .notEmpty()
        .withMessage('bankAccountId is required'),
    (0, express_validator_1.body)('paymentModeId')
        .trim()
        .notEmpty()
        .withMessage('paymentModeId is required'),
    (0, express_validator_1.body)('amount')
        .notEmpty()
        .withMessage('Amount is required')
        .isFloat({ gt: 0 })
        .withMessage('Amount must be greater than 0'),
    (0, express_validator_1.body)('remarks').optional({ checkFalsy: true }).isString().withMessage('Remarks must be a string'),
];
const finaliser = (req, res, next) => {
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
            success: false,
            message: 'Validation failed',
            errors: formattedErrors,
        });
        return;
    }
    next();
};
exports.createPettyCashValidator = [
    ...createChains,
    finaliser,
];
exports.returnPettyCashValidator = [
    ...returnChains,
    finaliser,
];
module.exports = {
    createPettyCashValidator: exports.createPettyCashValidator,
    returnPettyCashValidator: exports.returnPettyCashValidator,
};
module.exports.createPettyCashValidator = exports.createPettyCashValidator;
module.exports.returnPettyCashValidator = exports.returnPettyCashValidator;
//# sourceMappingURL=pettyCashValidator.js.map