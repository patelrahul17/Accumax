"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.updateTransactionCategoryValidator = exports.createTransactionCategoryValidator = void 0;
const express_validator_1 = require("express-validator");
const CATEGORY_GROUPS = [
    'ADMIN_EXPENSES',
    'GENERAL_OVERHEADS',
    'COST_OF_SALES',
    'PAYROLL',
    'TAXES',
    'INCOME',
    'CAPITAL',
    'OWNER_FUNDS',
    'USER_PAYMENTS',
];
const CATEGORY_APPLIES_TO = [
    'MONEY_IN',
    'MONEY_OUT',
    'MONEY_IN_USER',
    'MONEY_OUT_USER',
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
const createChains = [
    (0, express_validator_1.body)('name')
        .trim()
        .notEmpty()
        .withMessage('name is required'),
    (0, express_validator_1.body)('group')
        .notEmpty()
        .withMessage('group is required')
        .isIn(CATEGORY_GROUPS)
        .withMessage(`group must be one of: ${CATEGORY_GROUPS.join(', ')}`),
    (0, express_validator_1.body)('appliesTo')
        .notEmpty()
        .withMessage('appliesTo is required')
        .isIn(CATEGORY_APPLIES_TO)
        .withMessage(`appliesTo must be one of: ${CATEGORY_APPLIES_TO.join(', ')}`),
    (0, express_validator_1.body)('accountId')
        .trim()
        .notEmpty()
        .withMessage('accountId is required'),
    (0, express_validator_1.body)('taxApplicable')
        .optional()
        .isBoolean()
        .withMessage('taxApplicable must be a boolean'),
    (0, express_validator_1.body)('defaultTaxRateId')
        .optional({ nullable: true })
        .isString()
        .withMessage('defaultTaxRateId must be a string'),
    (0, express_validator_1.body)('code')
        .optional()
        .isString()
        .withMessage('code must be a string'),
    (0, express_validator_1.body)('status')
        .optional()
        .isBoolean()
        .withMessage('status must be a boolean'),
];
exports.createTransactionCategoryValidator = [
    ...createChains,
    finaliser,
];
const updateChains = [
    (0, express_validator_1.body)('name')
        .optional()
        .trim()
        .notEmpty()
        .withMessage('name cannot be empty'),
    (0, express_validator_1.body)('group')
        .optional()
        .isIn(CATEGORY_GROUPS)
        .withMessage(`group must be one of: ${CATEGORY_GROUPS.join(', ')}`),
    (0, express_validator_1.body)('appliesTo')
        .optional()
        .isIn(CATEGORY_APPLIES_TO)
        .withMessage(`appliesTo must be one of: ${CATEGORY_APPLIES_TO.join(', ')}`),
    (0, express_validator_1.body)('accountId')
        .optional()
        .trim()
        .notEmpty()
        .withMessage('accountId cannot be empty'),
    (0, express_validator_1.body)('taxApplicable')
        .optional()
        .isBoolean()
        .withMessage('taxApplicable must be a boolean'),
    (0, express_validator_1.body)('defaultTaxRateId')
        .optional({ nullable: true })
        .isString()
        .withMessage('defaultTaxRateId must be a string'),
    (0, express_validator_1.body)('code')
        .optional()
        .isString()
        .withMessage('code must be a string'),
    (0, express_validator_1.body)('status')
        .optional()
        .isBoolean()
        .withMessage('status must be a boolean'),
];
exports.updateTransactionCategoryValidator = [
    ...updateChains,
    finaliser,
];
module.exports = {
    createTransactionCategoryValidator: exports.createTransactionCategoryValidator,
    updateTransactionCategoryValidator: exports.updateTransactionCategoryValidator,
};
module.exports.createTransactionCategoryValidator = exports.createTransactionCategoryValidator;
module.exports.updateTransactionCategoryValidator = exports.updateTransactionCategoryValidator;
//# sourceMappingURL=transactionCategoryValidator.js.map