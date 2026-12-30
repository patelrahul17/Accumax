"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createRoleValidator = void 0;
const express_validator_1 = require("express-validator");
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
exports.createRoleValidator = [
    (0, express_validator_1.body)('roleName')
        .trim()
        .notEmpty()
        .withMessage('Role name is required')
        .isLength({ min: 2 })
        .withMessage('Role name must be at least 2 characters')
        .isLength({ max: 255 })
        .withMessage('Role name cannot exceed 255 characters'),
    (0, express_validator_1.body)('status')
        .optional()
        .isBoolean()
        .withMessage('Status must be a boolean value'),
    validate,
];
module.exports = { createRoleValidator: exports.createRoleValidator };
module.exports.createRoleValidator = exports.createRoleValidator;
//# sourceMappingURL=roleValidator.js.map