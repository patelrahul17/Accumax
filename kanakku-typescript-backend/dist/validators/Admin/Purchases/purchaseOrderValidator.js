"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.updatePurchaseOrderValidator = exports.purchaseOrderValidator = void 0;
const express_validator_1 = require("express-validator");
exports.purchaseOrderValidator = [
    (0, express_validator_1.body)('orderDate')
        .notEmpty().withMessage('order date is required')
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
    (0, express_validator_1.body)('userId')
        .notEmpty().withMessage('User ID is required'),
    (0, express_validator_1.body)('billFrom')
        .notEmpty().withMessage('Bill from user ID is required'),
    (0, express_validator_1.body)('contactId').optional({ checkFalsy: true }).isString(),
    (0, express_validator_1.body)('supplierId').optional({ checkFalsy: true }).isString(),
    (0, express_validator_1.body)('billTo').optional({ checkFalsy: true }).isString(),
    (0, express_validator_1.body)().custom((_value, { req }) => {
        const b = req.body;
        if (!b.contactId && !b.supplierId && !b.billTo) {
            throw new Error('A contact (or supplierId/billTo for legacy) is required');
        }
        return true;
    }),
    (0, express_validator_1.body)('referenceNo').optional({ checkFalsy: true }).isString(),
    (0, express_validator_1.body)('notes').optional({ checkFalsy: true }).isString(),
    (0, express_validator_1.body)('termsAndCondition').optional({ checkFalsy: true }).isString(),
    (0, express_validator_1.body)('sign_type').optional({ checkFalsy: true }).isIn(['manualSignature', 'digitalSignature', 'none']),
    (0, express_validator_1.body)('signatureId').optional({ checkFalsy: true }).isString(),
    (0, express_validator_1.body)('bank').optional({ checkFalsy: true }).isString(),
    (0, express_validator_1.body)('convert_type').optional({ checkFalsy: true }).isIn(['purchase', 'estimate', 'invoice']),
];
exports.updatePurchaseOrderValidator = [
    (0, express_validator_1.body)('vendorId')
        .optional({ checkFalsy: true })
        .isString().withMessage('Invalid Vendor ID format'),
    (0, express_validator_1.body)('dueDate')
        .optional({ checkFalsy: true })
        .isISO8601().withMessage('Invalid date format')
        .toDate(),
    (0, express_validator_1.body)('items')
        .optional()
        .isArray({ min: 1 }).withMessage('At least one item is required'),
    (0, express_validator_1.body)('items.*.name')
        .optional({ checkFalsy: true })
        .isString().withMessage('Item name must be a string'),
    (0, express_validator_1.body)('items.*.productId')
        .optional({ checkFalsy: true })
        .isString().withMessage('Invalid Product ID format'),
    (0, express_validator_1.body)('items.*.quantity')
        .optional()
        .isNumeric().withMessage('Quantity must be a number')
        .toFloat(),
    (0, express_validator_1.body)('items.*.rate')
        .optional()
        .isNumeric().withMessage('Rate must be a number')
        .toFloat(),
    (0, express_validator_1.body)('items.*.discount')
        .optional()
        .isNumeric().withMessage('Discount must be a number')
        .toFloat(),
    (0, express_validator_1.body)('items.*.tax')
        .optional()
        .isNumeric().withMessage('Tax must be a number')
        .toFloat(),
    (0, express_validator_1.body)('paymentMode')
        .optional({ checkFalsy: true })
        .isIn(['CASH', 'CREDIT', 'CHECK', 'BANK_TRANSFER', 'OTHER'])
        .withMessage('Invalid payment mode'),
    (0, express_validator_1.body)('status')
        .optional({ checkFalsy: true })
        .isIn(['new', 'pending', 'completed', 'cancelled'])
        .withMessage('Invalid status'),
    (0, express_validator_1.body)('billFrom')
        .optional({ checkFalsy: true })
        .isString().withMessage('Invalid Bill from user ID format'),
    (0, express_validator_1.body)('billTo')
        .optional({ checkFalsy: true })
        .isString().withMessage('Invalid Bill to user ID format'),
    (0, express_validator_1.body)('supplierId').optional({ checkFalsy: true }).isString(),
    (0, express_validator_1.body)('referenceNo').optional({ checkFalsy: true }).isString(),
    (0, express_validator_1.body)('notes').optional({ checkFalsy: true }).isString(),
    (0, express_validator_1.body)('termsAndCondition').optional({ checkFalsy: true }).isString(),
    (0, express_validator_1.body)('sign_type').optional({ checkFalsy: true }).isIn(['manualSignature', 'digitalSignature', 'none']),
    (0, express_validator_1.body)('signatureId').optional({ checkFalsy: true }).isString(),
    (0, express_validator_1.body)('bank').optional({ checkFalsy: true }).isString(),
    (0, express_validator_1.body)('convert_type').optional({ checkFalsy: true }).isIn(['purchase', 'estimate', 'invoice']),
    (0, express_validator_1.body)('roundOff').optional().isBoolean(),
    (0, express_validator_1.body)('taxableAmount').optional().isNumeric(),
    (0, express_validator_1.body)('totalDiscount').optional().isNumeric(),
    (0, express_validator_1.body)('vat').optional().isNumeric(),
    (0, express_validator_1.body)('TotalAmount').optional().isNumeric(),
];
module.exports = { purchaseOrderValidator: exports.purchaseOrderValidator, updatePurchaseOrderValidator: exports.updatePurchaseOrderValidator };
module.exports.purchaseOrderValidator = exports.purchaseOrderValidator;
module.exports.updatePurchaseOrderValidator = exports.updatePurchaseOrderValidator;
//# sourceMappingURL=purchaseOrderValidator.js.map