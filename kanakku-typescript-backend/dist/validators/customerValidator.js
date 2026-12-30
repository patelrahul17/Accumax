"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.createCustomerValidator = void 0;
const fs_1 = __importDefault(require("fs"));
const express_validator_1 = require("express-validator");
const validation_1 = require("../utils/validation");
function isPlainObject(value) {
    if (value === null || value === undefined)
        return false;
    if (typeof value !== 'object')
        return false;
    if (Array.isArray(value))
        return false;
    return true;
}
function objectShapeValidator(message) {
    return (() => message);
}
const chains = [
    (0, express_validator_1.body)('name')
        .trim()
        .notEmpty()
        .withMessage('Customer name is required')
        .isLength({ min: 2 })
        .withMessage('Customer name must be at least 2 characters')
        .isLength({ max: 100 })
        .withMessage('Customer name cannot exceed 100 characters'),
    (0, express_validator_1.body)('email')
        .trim()
        .notEmpty()
        .withMessage('Email is required')
        .isEmail()
        .withMessage('Please provide a valid email address'),
    (0, express_validator_1.body)('phone')
        .optional()
        .trim()
        .matches(validation_1.PHONE_REGEX)
        .withMessage(validation_1.PHONE_ERROR),
    (0, express_validator_1.body)('status')
        .optional()
        .isIn(['Active', 'Inactive'])
        .withMessage('Status must be either Active or Inactive'),
    (0, express_validator_1.body)('billingAddress')
        .optional()
        .custom((value) => {
        try {
            const parsed = typeof value === 'string' ? JSON.parse(value) : value;
            return isPlainObject(parsed);
        }
        catch {
            return false;
        }
    })
        .withMessage('Billing address must be a valid object'),
    (0, express_validator_1.body)('shippingAddress')
        .optional()
        .custom((value) => {
        try {
            const parsed = typeof value === 'string' ? JSON.parse(value) : value;
            return isPlainObject(parsed);
        }
        catch {
            return false;
        }
    })
        .withMessage('Shipping address must be a valid object'),
    (0, express_validator_1.body)('bankDetails')
        .optional()
        .custom((value) => {
        try {
            const parsed = typeof value === 'string' ? JSON.parse(value) : value;
            return isPlainObject(parsed);
        }
        catch {
            return false;
        }
    })
        .withMessage('Bank details must be a valid object'),
    (0, express_validator_1.body)('profile_image_removed')
        .optional()
        .isBoolean()
        .withMessage('profile_image_removed must be a boolean'),
];
const finaliser = (req, res, next) => {
    if (req.file) {
        const allowedTypes = ['image/jpeg', 'image/png', 'image/gif'];
        if (!allowedTypes.includes(req.file.mimetype)) {
            try {
                fs_1.default.unlinkSync(req.file.path);
            }
            catch {
            }
            res.status(422).json({
                success: false,
                message: 'Validation failed',
                errors: { image: 'Only JPEG, PNG, and GIF images are allowed' },
            });
            return;
        }
        if (req.file.size > 2 * 1024 * 1024) {
            try {
                fs_1.default.unlinkSync(req.file.path);
            }
            catch {
            }
            res.status(422).json({
                success: false,
                message: 'Validation failed',
                errors: { image: 'Image size must be less than 2MB' },
            });
            return;
        }
    }
    const errors = (0, express_validator_1.validationResult)(req);
    if (!errors.isEmpty()) {
        if (req.file?.path) {
            try {
                fs_1.default.unlinkSync(req.file.path);
            }
            catch {
            }
        }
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
    for (const field of ['billingAddress', 'shippingAddress', 'bankDetails']) {
        if (req.body[field] && typeof req.body[field] === 'string') {
            try {
                req.body[field] = JSON.parse(req.body[field]);
            }
            catch {
            }
        }
    }
    next();
};
exports.createCustomerValidator = [
    ...chains,
    finaliser,
];
void objectShapeValidator;
module.exports = { createCustomerValidator: exports.createCustomerValidator };
module.exports.createCustomerValidator = exports.createCustomerValidator;
//# sourceMappingURL=customerValidator.js.map