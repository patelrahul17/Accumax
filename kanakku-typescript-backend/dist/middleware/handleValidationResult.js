"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.handleValidationResult = void 0;
const express_validator_1 = require("express-validator");
const handleValidationResult = (req, res, next) => {
    const errors = (0, express_validator_1.validationResult)(req);
    if (!errors.isEmpty()) {
        const formattedErrors = {};
        for (const err of errors.array()) {
            const field = err.path ?? 'general';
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
exports.handleValidationResult = handleValidationResult;
module.exports = { handleValidationResult: exports.handleValidationResult };
module.exports.handleValidationResult = exports.handleValidationResult;
//# sourceMappingURL=handleValidationResult.js.map