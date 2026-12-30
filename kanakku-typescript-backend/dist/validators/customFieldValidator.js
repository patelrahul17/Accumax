"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.updateCustomFieldValidator = exports.createCustomFieldValidator = void 0;
const express_validator_1 = require("express-validator");
exports.createCustomFieldValidator = [
    (0, express_validator_1.body)('labelName')
        .notEmpty().withMessage('Label name is required')
        .isLength({ min: 2, max: 100 }).withMessage('Label name must be between 2 and 100 characters'),
    (0, express_validator_1.body)('moduleId').optional().isString().withMessage('Invalid Module ID'),
    (0, express_validator_1.body)('dataType').optional().isString().withMessage('Invalid Data Type ID'),
    (0, express_validator_1.body)('helpText').optional().isLength({ max: 500 }).withMessage('Help text must not exceed 500 characters'),
    (0, express_validator_1.body)('isMandatory').optional().isBoolean(),
    (0, express_validator_1.body)('showInTable').optional().isBoolean(),
];
exports.updateCustomFieldValidator = [
    (0, express_validator_1.body)('labelName').optional().isLength({ min: 2, max: 100 }),
    (0, express_validator_1.body)('moduleId').optional().isString(),
    (0, express_validator_1.body)('dataType').optional().isString(),
    (0, express_validator_1.body)('helpText').optional().isLength({ max: 500 }),
    (0, express_validator_1.body)('isMandatory').optional().isBoolean(),
    (0, express_validator_1.body)('showInTable').optional().isBoolean(),
];
module.exports = { createCustomFieldValidator: exports.createCustomFieldValidator, updateCustomFieldValidator: exports.updateCustomFieldValidator };
module.exports.createCustomFieldValidator = exports.createCustomFieldValidator;
module.exports.updateCustomFieldValidator = exports.updateCustomFieldValidator;
//# sourceMappingURL=customFieldValidator.js.map