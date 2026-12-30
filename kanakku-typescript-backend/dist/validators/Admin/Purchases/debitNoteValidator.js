"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.debitNoteValidator = void 0;
const express_validator_1 = require("express-validator");
const prisma_1 = require("../../../lib/prisma");
exports.debitNoteValidator = [
    (0, express_validator_1.body)('purchaseId')
        .notEmpty().withMessage('Purchase ID is required')
        .custom(async (value) => {
        const purchase = await prisma_1.prisma.purchase.findUnique({ where: { id: value } });
        if (!purchase)
            throw new Error('Purchase not found');
        return true;
    }),
    (0, express_validator_1.body)('debitNoteDate')
        .notEmpty().withMessage('Debit note date is required')
        .isISO8601().withMessage('Invalid date format')
        .toDate(),
    (0, express_validator_1.body)('items')
        .isArray({ min: 1 }).withMessage('At least one item is required'),
    (0, express_validator_1.body)('items.*.qty')
        .notEmpty().withMessage('Quantity is required')
        .isNumeric().withMessage('Quantity must be a number')
        .toFloat(),
    (0, express_validator_1.body)('items.*.rate')
        .notEmpty().withMessage('Rate is required')
        .isNumeric().withMessage('Rate must be a number')
        .toFloat(),
    (0, express_validator_1.body)('userId')
        .notEmpty().withMessage('User ID is required')
        .custom(async (value) => {
        const user = await prisma_1.prisma.user.findUnique({ where: { id: value } });
        if (!user)
            throw new Error('User not found');
        return true;
    }),
    (0, express_validator_1.body)('referenceNo').optional({ checkFalsy: true }).isString(),
    (0, express_validator_1.body)('notes').optional({ checkFalsy: true }).isString(),
    (0, express_validator_1.body)('termsAndCondition').optional({ checkFalsy: true }).isString(),
    (0, express_validator_1.body)('status')
        .optional({ checkFalsy: true })
        .isIn(['new', 'pending', 'completed', 'cancelled', 'partially_paid', 'paid']),
];
module.exports = { debitNoteValidator: exports.debitNoteValidator };
module.exports.debitNoteValidator = exports.debitNoteValidator;
//# sourceMappingURL=debitNoteValidator.js.map