"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.supplierPaymentValidator = void 0;
const express_validator_1 = require("express-validator");
const prisma_1 = require("../../../lib/prisma");
function getValidatorUserId(req) {
    return req.user;
}
exports.supplierPaymentValidator = [
    (0, express_validator_1.body)('purchaseId')
        .notEmpty()
        .withMessage('Purchase ID is required')
        .bail()
        .custom(async (value, { req }) => {
        const userId = getValidatorUserId(req);
        const where = userId
            ? { id: value, userId }
            : { id: value };
        const exists = await prisma_1.prisma.purchase.findFirst({
            where,
            select: { id: true },
        });
        if (!exists)
            throw new Error('Purchase not found');
        return true;
    }),
    (0, express_validator_1.body)('contactId')
        .optional({ checkFalsy: true })
        .custom(async (value, { req }) => {
        const userId = getValidatorUserId(req);
        const where = userId
            ? { id: value, userId, isDeleted: false }
            : { id: value, isDeleted: false };
        const exists = await prisma_1.prisma.contact.findFirst({
            where,
            select: { id: true },
        });
        if (!exists)
            throw new Error('Contact not found');
        return true;
    }),
    (0, express_validator_1.body)('paymentDate')
        .notEmpty()
        .withMessage('Payment date is required')
        .bail()
        .isISO8601()
        .withMessage('Invalid date format')
        .toDate(),
    (0, express_validator_1.body)('amount')
        .notEmpty()
        .withMessage('Amount is required')
        .bail()
        .isNumeric()
        .withMessage('Amount must be a number')
        .toFloat(),
    (0, express_validator_1.body)('paidAmount')
        .notEmpty()
        .withMessage('Paid amount is required')
        .bail()
        .isNumeric()
        .withMessage('Paid amount must be a number')
        .toFloat(),
    (0, express_validator_1.body)('dueAmount')
        .notEmpty()
        .withMessage('Due amount is required')
        .bail()
        .isNumeric()
        .withMessage('Due amount must be a number')
        .toFloat(),
    (0, express_validator_1.body)('referenceNumber').optional({ checkFalsy: true }).isString(),
    (0, express_validator_1.body)('notes').optional({ checkFalsy: true }).isString(),
    (0, express_validator_1.body)('attachment').optional({ checkFalsy: true }).isString(),
];
module.exports = {
    supplierPaymentValidator: exports.supplierPaymentValidator,
};
module.exports.supplierPaymentValidator = exports.supplierPaymentValidator;
//# sourceMappingURL=supplierPaymentValidator.js.map