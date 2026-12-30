"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.updateQuotationValidator = exports.quotationValidator = void 0;
const express_validator_1 = require("express-validator");
exports.quotationValidator = [
    (0, express_validator_1.body)('quotationDate')
        .notEmpty().withMessage('Quotation date is required')
        .isISO8601().withMessage('Invalid date format')
        .toDate(),
    (0, express_validator_1.body)('expiryDate')
        .notEmpty().withMessage('Expiry date is required')
        .isISO8601().withMessage('Invalid date format')
        .toDate(),
    (0, express_validator_1.body)('items')
        .isArray({ min: 1 }).withMessage('At least one item is required'),
    (0, express_validator_1.body)('items.*.id')
        .notEmpty().withMessage('Product ID is required'),
    (0, express_validator_1.body)('items.*.qty')
        .notEmpty().withMessage('Quantity is required')
        .isNumeric().withMessage('Quantity must be a number')
        .toFloat(),
    (0, express_validator_1.body)('items.*.rate')
        .notEmpty().withMessage('Rate is required')
        .isNumeric().withMessage('Rate must be a number')
        .toFloat(),
    (0, express_validator_1.body)('billFrom')
        .notEmpty().withMessage('Bill from user ID is required'),
    (0, express_validator_1.body)('contactId').optional().isString(),
    (0, express_validator_1.body)('billTo').optional().isString(),
    (0, express_validator_1.body)().custom((_value, { req }) => {
        const b = req.body;
        if (!b.contactId && !b.billTo) {
            throw new Error('A contact (or billTo for legacy) is required');
        }
        return true;
    }),
    (0, express_validator_1.body)('referenceNo').optional().isString(),
    (0, express_validator_1.body)('notes').optional().isString(),
    (0, express_validator_1.body)('termsAndCondition').optional().isString(),
    (0, express_validator_1.body)('paymentTerms').optional().isString(),
    (0, express_validator_1.body)('sign_type').optional().isIn(['eSignature', 'digitalSignature', 'none']),
    (0, express_validator_1.body)('signatureId').optional().isString(),
    (0, express_validator_1.body)('convert_type').optional().isIn(['quotation', 'invoice', 'purchase']),
];
exports.updateQuotationValidator = [
    (0, express_validator_1.body)('customerId').optional().isString().withMessage('Invalid Customer ID format'),
    (0, express_validator_1.body)('quotationDate').optional().isISO8601().withMessage('Invalid date format').toDate(),
    (0, express_validator_1.body)('expiryDate').optional().isISO8601().withMessage('Invalid date format').toDate(),
    (0, express_validator_1.body)('items').optional().isArray({ min: 1 }).withMessage('At least one item is required'),
    (0, express_validator_1.body)('items.*.name').optional().isString().withMessage('Item name must be a string'),
    (0, express_validator_1.body)('items.*.productId').optional().isString().withMessage('Invalid Product ID format'),
    (0, express_validator_1.body)('items.*.quantity').optional().isNumeric().withMessage('Quantity must be a number').toFloat(),
    (0, express_validator_1.body)('items.*.rate').optional().isNumeric().withMessage('Rate must be a number').toFloat(),
    (0, express_validator_1.body)('items.*.discount').optional().isNumeric().withMessage('Discount must be a number').toFloat(),
    (0, express_validator_1.body)('items.*.tax').optional().isNumeric().withMessage('Tax must be a number').toFloat(),
    (0, express_validator_1.body)('status')
        .optional()
        .isIn(['draft', 'sent', 'accepted', 'declined'])
        .withMessage('Invalid status'),
    (0, express_validator_1.body)('billFrom').optional().isString().withMessage('Invalid Bill from user ID format'),
    (0, express_validator_1.body)('billTo').optional().isString().withMessage('Invalid Bill to user ID format'),
    (0, express_validator_1.body)('referenceNo').optional().isString(),
    (0, express_validator_1.body)('notes').optional().isString(),
    (0, express_validator_1.body)('termsAndCondition').optional().isString(),
    (0, express_validator_1.body)('paymentTerms').optional().isString(),
    (0, express_validator_1.body)('sign_type').optional().isIn(['eSignature', 'digitalSignature', 'none']),
    (0, express_validator_1.body)('signatureId').optional().isString(),
    (0, express_validator_1.body)('convert_type').optional().isIn(['quotation', 'invoice', 'purchase']),
    (0, express_validator_1.body)('roundOff').optional().isBoolean(),
    (0, express_validator_1.body)('taxableAmount').optional().isNumeric(),
    (0, express_validator_1.body)('totalDiscount').optional().isNumeric(),
    (0, express_validator_1.body)('vat').optional().isNumeric(),
    (0, express_validator_1.body)('TotalAmount').optional().isNumeric(),
];
module.exports = { quotationValidator: exports.quotationValidator, updateQuotationValidator: exports.updateQuotationValidator };
module.exports.quotationValidator = exports.quotationValidator;
module.exports.updateQuotationValidator = exports.updateQuotationValidator;
//# sourceMappingURL=quotationValidator.js.map