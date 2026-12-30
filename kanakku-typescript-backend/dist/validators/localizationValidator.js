"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.saveLocalizationValidator = void 0;
const express_validator_1 = require("express-validator");
const client_1 = require("@prisma/client");
const prisma_1 = require("../lib/prisma");
const validate = (req, res, next) => {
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
const START_WEEK_VALUES = Object.values(client_1.LocalizationStartWeek);
exports.saveLocalizationValidator = [
    (0, express_validator_1.body)('dateFormatId')
        .notEmpty()
        .withMessage('Date format is required')
        .custom(async (value) => {
        const exists = await prisma_1.prisma.dateFormat.findFirst({
            where: { id: value, isDeleted: false },
        });
        if (!exists) {
            throw new Error('Date format not found');
        }
        return true;
    }),
    (0, express_validator_1.body)('timeFormatId')
        .notEmpty()
        .withMessage('Time format is required')
        .custom(async (value) => {
        const exists = await prisma_1.prisma.timeFormat.findFirst({
            where: { id: value, isDeleted: false },
        });
        if (!exists) {
            throw new Error('Time format not found');
        }
        return true;
    }),
    (0, express_validator_1.body)('timezoneId')
        .notEmpty()
        .withMessage('Timezone is required')
        .custom(async (value) => {
        const exists = await prisma_1.prisma.timezone.findUnique({ where: { id: value } });
        if (!exists) {
            throw new Error('Timezone not found');
        }
        return true;
    }),
    (0, express_validator_1.body)('startWeek')
        .optional()
        .isIn(START_WEEK_VALUES)
        .withMessage(`startWeek must be one of: ${START_WEEK_VALUES.join(', ')}`),
    validate,
];
module.exports = {
    saveLocalizationValidator: exports.saveLocalizationValidator,
};
module.exports.saveLocalizationValidator = exports.saveLocalizationValidator;
//# sourceMappingURL=localizationValidator.js.map