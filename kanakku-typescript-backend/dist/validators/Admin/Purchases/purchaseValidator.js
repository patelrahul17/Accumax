"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.supplierPaymentValidator = exports.purchaseValidator = void 0;
const express_validator_1 = require("express-validator");
const prisma_1 = require("../../../lib/prisma");
exports.purchaseValidator = [
    (0, express_validator_1.body)('purchaseDate')
        .notEmpty().withMessage('Purchase date is required')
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
        .notEmpty().withMessage('User ID is required'),
    (0, express_validator_1.body)('billFrom')
        .notEmpty().withMessage('Bill from user ID is required'),
    (0, express_validator_1.body)('contactId').optional().isString(),
    (0, express_validator_1.body)('supplierId').optional().isString(),
    (0, express_validator_1.body)('billTo').optional().isString(),
    (0, express_validator_1.body)().custom((_value, { req }) => {
        const b = req.body;
        if (!b.contactId && !b.supplierId && !b.billTo) {
            throw new Error('A contact (or supplierId/billTo for legacy) is required');
        }
        return true;
    }),
    (0, express_validator_1.body)('referenceNo').optional().isString(),
    (0, express_validator_1.body)('notes').optional().isString(),
    (0, express_validator_1.body)('termsAndCondition').optional().isString(),
    (0, express_validator_1.body)('paidAmount').optional().isNumeric().toFloat(),
    (0, express_validator_1.body)('bank').optional().isString(),
];
exports.supplierPaymentValidator = [
    (0, express_validator_1.body)('purchaseId')
        .notEmpty().withMessage('Purchase ID is required')
        .custom(async (value) => {
        const purchase = await prisma_1.prisma.purchase.findUnique({ where: { id: value } });
        if (!purchase) {
            throw new Error('Purchase not found');
        }
        return true;
    }),
    (0, express_validator_1.body)('amount')
        .notEmpty().withMessage('Amount is required')
        .isNumeric().withMessage('Amount must be a number')
        .toFloat(),
    (0, express_validator_1.body)('paymentDate')
        .notEmpty().withMessage('Payment date is required')
        .isISO8601().withMessage('Invalid date format')
        .toDate(),
    (0, express_validator_1.body)('userId')
        .notEmpty().withMessage('User ID is required')
        .custom(async (value) => {
        const user = await prisma_1.prisma.user.findUnique({ where: { id: value } });
        if (!user) {
            throw new Error('User not found');
        }
        return true;
    }),
    (0, express_validator_1.body)('paymentMode').optional().isString(),
    (0, express_validator_1.body)('referenceNumber').optional().isString(),
    (0, express_validator_1.body)('notes').optional().isString(),
];
module.exports = { purchaseValidator: exports.purchaseValidator, supplierPaymentValidator: exports.supplierPaymentValidator };
module.exports.purchaseValidator = exports.purchaseValidator;
module.exports.supplierPaymentValidator = exports.supplierPaymentValidator;
//# sourceMappingURL=purchaseValidator.js.map