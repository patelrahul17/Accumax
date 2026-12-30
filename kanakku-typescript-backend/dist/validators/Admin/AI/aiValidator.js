"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.updateConfigValidator = exports.confirmDocumentValidator = exports.processPromptValidator = void 0;
const express_validator_1 = require("express-validator");
const handleValidationResult = (req, res, next) => {
    const errors = (0, express_validator_1.validationResult)(req);
    if (!errors.isEmpty()) {
        const formattedErrors = {};
        errors.array().forEach((err) => {
            const path = 'path' in err ? err.path : err.param || '';
            if (path && !formattedErrors[path]) {
                formattedErrors[path] = err.msg;
            }
        });
        res.status(422).json({
            message: 'Validation failed',
            errors: formattedErrors,
        });
        return;
    }
    next();
};
exports.processPromptValidator = [
    (0, express_validator_1.body)('prompt')
        .notEmpty()
        .withMessage('Prompt is required')
        .isString()
        .withMessage('Prompt must be a string')
        .isLength({ min: 5 })
        .withMessage('Prompt must be at least 5 characters')
        .isLength({ max: 2000 })
        .withMessage('Prompt must not exceed 2000 characters'),
    handleValidationResult,
];
exports.confirmDocumentValidator = [
    (0, express_validator_1.body)('promptLogId')
        .notEmpty()
        .withMessage('Prompt log ID is required')
        .isString()
        .withMessage('Invalid prompt log ID'),
    (0, express_validator_1.body)('documentType')
        .notEmpty()
        .withMessage('Document type is required')
        .isIn(['invoice', 'purchase_order', 'quotation', 'expense'])
        .withMessage('Document type must be invoice, purchase_order, quotation, or expense'),
    (0, express_validator_1.body)('payload').notEmpty().withMessage('Document payload is required'),
    handleValidationResult,
];
exports.updateConfigValidator = [
    (0, express_validator_1.body)('aiEnabled').optional().isBoolean().withMessage('aiEnabled must be a boolean'),
    (0, express_validator_1.body)('enabledModules').optional().isObject().withMessage('enabledModules must be an object'),
    (0, express_validator_1.body)('defaultCurrency')
        .optional()
        .isString()
        .withMessage('defaultCurrency must be a string'),
    (0, express_validator_1.body)('defaultTaxType')
        .optional()
        .isIn(['GST', 'CGST_SGST', 'IGST', 'VAT', 'none'])
        .withMessage('Invalid tax type'),
    (0, express_validator_1.body)('autoApplyTax').optional().isBoolean().withMessage('autoApplyTax must be a boolean'),
    (0, express_validator_1.body)('defaultPaymentTermsDays')
        .optional()
        .isInt({ min: 0, max: 365 })
        .withMessage('Payment terms must be between 0 and 365 days'),
    (0, express_validator_1.body)('maxPromptsPerDay')
        .optional()
        .isInt({ min: 1, max: 10000 })
        .withMessage('Max prompts per day must be between 1 and 10000'),
    handleValidationResult,
];
module.exports = {
    processPromptValidator: exports.processPromptValidator,
    confirmDocumentValidator: exports.confirmDocumentValidator,
    updateConfigValidator: exports.updateConfigValidator,
};
module.exports.processPromptValidator = exports.processPromptValidator;
module.exports.confirmDocumentValidator = exports.confirmDocumentValidator;
module.exports.updateConfigValidator = exports.updateConfigValidator;
//# sourceMappingURL=aiValidator.js.map