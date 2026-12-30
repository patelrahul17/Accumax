"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.deleteReminderValidator = exports.getReminderByIdValidator = exports.getRemindersByTypeValidator = exports.sendManualReminderValidator = exports.toggleReminderStatusValidator = exports.updateReminderValidator = exports.createReminderValidator = void 0;
const express_validator_1 = require("express-validator");
const prisma_1 = require("../lib/prisma");
function handleValidationErrors(req, res, next) {
    const errors = (0, express_validator_1.validationResult)(req);
    if (!errors.isEmpty()) {
        res.status(422).json({
            success: false,
            message: 'Validation failed',
            errors: errors.array().reduce((acc, error) => {
                const key = error.path ?? '';
                acc[key] = error.msg;
                return acc;
            }, {}),
        });
        return;
    }
    next();
}
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
exports.createReminderValidator = [
    (0, express_validator_1.body)('name')
        .trim()
        .notEmpty()
        .withMessage('Reminder name is required')
        .isLength({ min: 2, max: 100 })
        .withMessage('Reminder name must be between 2 and 100 characters'),
    (0, express_validator_1.body)('type')
        .notEmpty()
        .withMessage('Reminder type is required')
        .isIn(['automatic', 'manual', 'automatic_Purchase', 'manual_purchase'])
        .withMessage('Reminder type must be either automatic or manual or automatic_Purchase or manual_purchase'),
    (0, express_validator_1.body)('isEnabled')
        .optional()
        .isBoolean()
        .withMessage('isEnabled must be a boolean value'),
    (0, express_validator_1.body)('emailConfig.remindTo').optional(),
    (0, express_validator_1.body)('emailConfig.fromEmail')
        .optional()
        .isEmail()
        .withMessage('From email must be a valid email address'),
    (0, express_validator_1.body)('emailConfig.cc')
        .optional()
        .isArray()
        .withMessage('CC must be an array')
        .custom((cc) => {
        if (Array.isArray(cc) && cc.length > 0) {
            return cc.every((email) => EMAIL_REGEX.test(email));
        }
        return true;
    })
        .withMessage('All CC emails must be valid email addresses'),
    (0, express_validator_1.body)('emailConfig.bcc')
        .optional()
        .isArray()
        .withMessage('BCC must be an array')
        .custom((bcc) => {
        if (Array.isArray(bcc) && bcc.length > 0) {
            return bcc.every((email) => EMAIL_REGEX.test(email));
        }
        return true;
    })
        .withMessage('All BCC emails must be valid email addresses'),
    (0, express_validator_1.body)('emailConfig.subject')
        .notEmpty()
        .withMessage('Email subject is required'),
    (0, express_validator_1.body)('emailConfig.body')
        .notEmpty()
        .withMessage('Email body is required')
        .isLength({ min: 1 })
        .withMessage('Email body cannot be empty'),
    (0, express_validator_1.body)('remindDays')
        .if((0, express_validator_1.body)('type').isIn(['automatic', 'automatic_Purchase']))
        .notEmpty()
        .withMessage('Remind days is required for automatic reminders')
        .isInt({ min: 0 })
        .withMessage('Remind days must be a non-negative integer'),
    (0, express_validator_1.body)('remindTiming')
        .if((0, express_validator_1.body)('type').isIn(['automatic', 'automatic_Purchase']))
        .notEmpty()
        .withMessage('Remind timing is required for automatic reminders')
        .isIn(['before', 'after', 'duedate'])
        .withMessage('Remind timing must be either before or after'),
    (0, express_validator_1.body)('targetInvoice')
        .optional()
        .isString()
        .withMessage('Target invoice must be a valid string')
        .custom(async (value) => {
        if (!value)
            return true;
        const invoice = await prisma_1.prisma.invoice.findUnique({ where: { id: value } });
        if (!invoice)
            throw new Error('Target invoice not found');
        return true;
    }),
    (0, express_validator_1.body)('targetCustomer')
        .optional()
        .isString()
        .withMessage('Target customer must be a valid string')
        .custom(async (value) => {
        if (!value)
            return true;
        const customer = await prisma_1.prisma.customer.findUnique({ where: { id: value } });
        if (!customer)
            throw new Error('Target customer not found');
        return true;
    }),
    (0, express_validator_1.body)('manualReminderData.scheduledDate')
        .optional()
        .isISO8601()
        .withMessage('Scheduled date must be a valid ISO 8601 date')
        .custom((value) => {
        if (value) {
            const scheduledDate = new Date(value);
            const now = new Date();
            if (scheduledDate <= now) {
                throw new Error('Scheduled date must be in the future');
            }
        }
        return true;
    }),
    (0, express_validator_1.body)('manualReminderData.customSubject')
        .optional()
        .isLength({ max: 200 })
        .withMessage('Custom subject cannot exceed 200 characters'),
    (0, express_validator_1.body)('manualReminderData.customBody')
        .optional()
        .isLength({ min: 1 })
        .withMessage('Custom body cannot be empty if provided'),
    handleValidationErrors,
];
exports.updateReminderValidator = [
    (0, express_validator_1.param)('id').notEmpty().withMessage('Reminder ID is required'),
    (0, express_validator_1.body)('name')
        .optional()
        .trim()
        .isLength({ min: 2, max: 100 })
        .withMessage('Reminder name must be between 2 and 100 characters'),
    (0, express_validator_1.body)('type')
        .optional()
        .isIn(['automatic', 'manual', 'automatic_Purchase', 'manual_purchase'])
        .withMessage('Reminder type must be either automatic or manual or automatic_Purchase or manual_purchase'),
    (0, express_validator_1.body)('isEnabled')
        .optional()
        .isBoolean()
        .withMessage('isEnabled must be a boolean value'),
    (0, express_validator_1.body)('emailConfig.remindTo').optional(),
    (0, express_validator_1.body)('emailConfig.fromEmail')
        .optional()
        .isEmail()
        .withMessage('From email must be a valid email address'),
    (0, express_validator_1.body)('emailConfig.cc')
        .optional()
        .isArray()
        .withMessage('CC must be an array')
        .custom((cc) => {
        if (Array.isArray(cc) && cc.length > 0) {
            return cc.every((email) => EMAIL_REGEX.test(email));
        }
        return true;
    })
        .withMessage('All CC emails must be valid email addresses'),
    (0, express_validator_1.body)('emailConfig.bcc')
        .optional()
        .isArray()
        .withMessage('BCC must be an array')
        .custom((bcc) => {
        if (Array.isArray(bcc) && bcc.length > 0) {
            return bcc.every((email) => EMAIL_REGEX.test(email));
        }
        return true;
    })
        .withMessage('All BCC emails must be valid email addresses'),
    (0, express_validator_1.body)('emailConfig.subject').optional(),
    (0, express_validator_1.body)('emailConfig.body')
        .optional()
        .isLength({ min: 1 })
        .withMessage('Email body cannot be empty'),
    (0, express_validator_1.body)('remindDays')
        .optional()
        .isInt({ min: 0 })
        .withMessage('Remind days must be a non-negative integer'),
    (0, express_validator_1.body)('remindTiming')
        .optional()
        .isIn(['before', 'after', 'duedate'])
        .withMessage('Remind timing must be either before or after'),
    (0, express_validator_1.body)('targetInvoice')
        .optional()
        .isString()
        .withMessage('Target invoice must be a valid string')
        .custom(async (value) => {
        if (!value)
            return true;
        const invoice = await prisma_1.prisma.invoice.findUnique({ where: { id: value } });
        if (!invoice)
            throw new Error('Target invoice not found');
        return true;
    }),
    (0, express_validator_1.body)('targetCustomer')
        .optional()
        .isString()
        .withMessage('Target customer must be a valid string')
        .custom(async (value) => {
        if (!value)
            return true;
        const customer = await prisma_1.prisma.customer.findUnique({ where: { id: value } });
        if (!customer)
            throw new Error('Target customer not found');
        return true;
    }),
    (0, express_validator_1.body)('manualReminderData.scheduledDate')
        .optional()
        .isISO8601()
        .withMessage('Scheduled date must be a valid ISO 8601 date')
        .custom((value) => {
        if (value) {
            const scheduledDate = new Date(value);
            const now = new Date();
            if (scheduledDate <= now) {
                throw new Error('Scheduled date must be in the future');
            }
        }
        return true;
    }),
    (0, express_validator_1.body)('manualReminderData.customSubject')
        .optional()
        .isLength({ max: 200 })
        .withMessage('Custom subject cannot exceed 200 characters'),
    (0, express_validator_1.body)('manualReminderData.customBody')
        .optional()
        .isLength({ min: 1 })
        .withMessage('Custom body cannot be empty if provided'),
    handleValidationErrors,
];
exports.toggleReminderStatusValidator = [
    (0, express_validator_1.param)('id').notEmpty().withMessage('Reminder ID is required'),
    (0, express_validator_1.body)('isEnabled')
        .notEmpty()
        .withMessage('isEnabled is required')
        .isBoolean()
        .withMessage('isEnabled must be a boolean value'),
    handleValidationErrors,
];
exports.sendManualReminderValidator = [
    (0, express_validator_1.param)('id').notEmpty().withMessage('Reminder ID is required'),
    handleValidationErrors,
];
exports.getRemindersByTypeValidator = [
    (0, express_validator_1.param)('type')
        .isIn(['automatic', 'manual', 'automatic_Purchase', 'manual_purchase'])
        .withMessage('Reminder type must be either automatic or manual or automatic_Purchase or manual_purchase'),
    handleValidationErrors,
];
exports.getReminderByIdValidator = [
    (0, express_validator_1.param)('id').notEmpty().withMessage('Reminder ID is required'),
    handleValidationErrors,
];
exports.deleteReminderValidator = [
    (0, express_validator_1.param)('id').notEmpty().withMessage('Reminder ID is required'),
    handleValidationErrors,
];
module.exports = {
    createReminderValidator: exports.createReminderValidator,
    updateReminderValidator: exports.updateReminderValidator,
    toggleReminderStatusValidator: exports.toggleReminderStatusValidator,
    sendManualReminderValidator: exports.sendManualReminderValidator,
    getRemindersByTypeValidator: exports.getRemindersByTypeValidator,
    getReminderByIdValidator: exports.getReminderByIdValidator,
    deleteReminderValidator: exports.deleteReminderValidator,
};
module.exports.createReminderValidator = exports.createReminderValidator;
module.exports.updateReminderValidator = exports.updateReminderValidator;
module.exports.toggleReminderStatusValidator = exports.toggleReminderStatusValidator;
module.exports.sendManualReminderValidator = exports.sendManualReminderValidator;
module.exports.getRemindersByTypeValidator = exports.getRemindersByTypeValidator;
module.exports.getReminderByIdValidator = exports.getReminderByIdValidator;
module.exports.deleteReminderValidator = exports.deleteReminderValidator;
//# sourceMappingURL=reminderValidator.js.map