"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.createStaffValidator = void 0;
const fs_1 = __importDefault(require("fs"));
const express_validator_1 = require("express-validator");
const validation_1 = require("../utils/validation");
const validateAndCheckImage = (req, res, next) => {
    if (req.file) {
        const allowedTypes = ['image/jpeg', 'image/png', 'image/jpg'];
        if (!allowedTypes.includes(req.file.mimetype)) {
            try {
                fs_1.default.unlinkSync(req.file.path);
            }
            catch {
            }
            res.status(422).json({
                message: 'Validation failed',
                errors: { profileImage: 'Only JPEG and PNG images are allowed' },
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
                message: 'Validation failed',
                errors: { profileImage: 'Image size must be less than 2MB' },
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
            message: 'Validation failed',
            errors: formattedErrors,
        });
        return;
    }
    next();
};
exports.createStaffValidator = [
    (0, express_validator_1.body)('firstName')
        .trim()
        .notEmpty()
        .withMessage('First name is required')
        .isLength({ min: 2 })
        .withMessage('First name must be at least 2 characters')
        .isLength({ max: 50 })
        .withMessage('First name cannot exceed 50 characters'),
    (0, express_validator_1.body)('lastName')
        .optional()
        .trim()
        .isLength({ max: 50 })
        .withMessage('Last name cannot exceed 50 characters'),
    (0, express_validator_1.body)('email')
        .trim()
        .notEmpty()
        .withMessage('Email is required')
        .isEmail()
        .withMessage('Invalid email format'),
    (0, express_validator_1.body)('phone')
        .optional()
        .trim()
        .matches(validation_1.PHONE_REGEX)
        .withMessage(validation_1.PHONE_ERROR),
    (0, express_validator_1.body)('gender')
        .optional()
        .isIn(['male', 'female', 'other'])
        .withMessage('Gender must be male, female, or other'),
    (0, express_validator_1.body)('dateOfBirth')
        .optional()
        .isDate()
        .withMessage('Invalid date of birth format (YYYY-MM-DD)'),
    (0, express_validator_1.body)('password')
        .notEmpty()
        .withMessage('Password is required')
        .isLength({ min: 6 })
        .withMessage('Password must be at least 6 characters long'),
    (0, express_validator_1.body)('address')
        .optional()
        .trim()
        .isLength({ max: 255 })
        .withMessage('Address cannot exceed 255 characters'),
    (0, express_validator_1.body)('country').optional().isString().withMessage('Invalid Country ID format'),
    (0, express_validator_1.body)('state').optional().isString().withMessage('Invalid State ID format'),
    (0, express_validator_1.body)('city').optional().isString().withMessage('Invalid City ID format'),
    (0, express_validator_1.body)('postalCode')
        .optional()
        .trim()
        .isLength({ max: 20 })
        .withMessage('Postal code cannot exceed 20 characters'),
    (0, express_validator_1.body)('roleId')
        .notEmpty()
        .withMessage('Role ID is required'),
    validateAndCheckImage,
];
module.exports = { createStaffValidator: exports.createStaffValidator };
module.exports.createStaffValidator = exports.createStaffValidator;
//# sourceMappingURL=staffValidator.js.map