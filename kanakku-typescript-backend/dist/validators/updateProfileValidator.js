"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.updateProfileValidator = void 0;
const express_validator_1 = require("express-validator");
const prisma_1 = require("../lib/prisma");
const validation_1 = require("../utils/validation");
const handleValidationResult = (req, res, next) => {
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
exports.updateProfileValidator = [
    (0, express_validator_1.body)('firstName')
        .optional({ checkFalsy: true })
        .isLength({ min: 3 })
        .withMessage('First name must be at least 3 characters')
        .isLength({ max: 30 })
        .withMessage('First name cannot exceed 30 characters'),
    (0, express_validator_1.body)('lastName')
        .optional({ checkFalsy: true })
        .isLength({ min: 2 })
        .withMessage('Last name must be at least 2 characters')
        .isLength({ max: 30 })
        .withMessage('Last name cannot exceed 30 characters'),
    (0, express_validator_1.body)('email')
        .optional({ checkFalsy: true })
        .isEmail()
        .withMessage('Must be a valid email')
        .custom(async (value, { req }) => {
        const user = await prisma_1.prisma.user.findUnique({ where: { email: value } });
        const currentUserId = typeof req.user === 'string' ? req.user : '';
        if (user && user.id !== currentUserId) {
            throw new Error('Email already exists');
        }
        return true;
    }),
    (0, express_validator_1.body)('phone')
        .optional({ checkFalsy: true })
        .trim()
        .matches(validation_1.PHONE_REGEX)
        .withMessage(validation_1.PHONE_ERROR),
    (0, express_validator_1.body)('gender')
        .optional({ checkFalsy: true })
        .isIn(['male', 'female', 'other'])
        .withMessage('Gender must be male, female, or other'),
    (0, express_validator_1.body)('dateOfBirth')
        .optional({ checkFalsy: true })
        .isDate()
        .withMessage('Invalid date format'),
    (0, express_validator_1.body)('profileImage')
        .optional()
        .custom((value, { req }) => {
        if (!req.file && value === '') {
            throw new Error('Profile image cannot be empty if provided');
        }
        return true;
    }),
    (0, express_validator_1.body)('address')
        .optional({ checkFalsy: true })
        .isLength({ max: 100 })
        .withMessage('Address cannot exceed 100 characters'),
    (0, express_validator_1.body)('country').optional({ checkFalsy: true }),
    (0, express_validator_1.body)('state').optional({ checkFalsy: true }),
    (0, express_validator_1.body)('city').optional({ checkFalsy: true }),
    (0, express_validator_1.body)('postalCode')
        .optional({ checkFalsy: true })
        .trim()
        .matches(validation_1.POSTAL_CODE_REGEX)
        .withMessage(validation_1.POSTAL_CODE_ERROR),
    handleValidationResult,
];
module.exports = { updateProfileValidator: exports.updateProfileValidator };
module.exports.updateProfileValidator = exports.updateProfileValidator;
//# sourceMappingURL=updateProfileValidator.js.map