"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.updateCustomFieldDataTypeValidator = exports.createCustomFieldDataTypeValidator = void 0;
const express_validator_1 = require("express-validator");
exports.createCustomFieldDataTypeValidator = [
    (0, express_validator_1.body)('type').notEmpty().withMessage('Type is required'),
    (0, express_validator_1.body)('description').optional().isString(),
    (0, express_validator_1.body)('isActive').optional().isBoolean(),
];
exports.updateCustomFieldDataTypeValidator = [
    (0, express_validator_1.body)('type').optional().isString(),
    (0, express_validator_1.body)('description').optional().isString(),
    (0, express_validator_1.body)('isActive').optional().isBoolean(),
];
module.exports = { createCustomFieldDataTypeValidator: exports.createCustomFieldDataTypeValidator, updateCustomFieldDataTypeValidator: exports.updateCustomFieldDataTypeValidator };
module.exports.createCustomFieldDataTypeValidator = exports.createCustomFieldDataTypeValidator;
module.exports.updateCustomFieldDataTypeValidator = exports.updateCustomFieldDataTypeValidator;
//# sourceMappingURL=customFieldDataTypeValidator.js.map