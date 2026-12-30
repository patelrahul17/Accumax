"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.updateDeliveryStatusValidator = exports.createDeliveryChallanValidator = void 0;
const express_validator_1 = require("express-validator");
exports.createDeliveryChallanValidator = [
    (0, express_validator_1.body)('challanDate')
        .notEmpty().withMessage('Challan date is required')
        .isISO8601().withMessage('Invalid date format'),
    (0, express_validator_1.body)('items')
        .isArray({ min: 1 }).withMessage('At least one item is required'),
    (0, express_validator_1.body)('items.*.name').notEmpty().withMessage('Item name is required'),
    (0, express_validator_1.body)('items.*.rate')
        .isNumeric().withMessage('Item rate must be a number')
        .isFloat({ min: 0 }).withMessage('Item rate must be positive'),
    (0, express_validator_1.body)('items.*.qty')
        .isNumeric().withMessage('Item quantity must be a number')
        .isFloat({ min: 0 }).withMessage('Item quantity must be positive'),
];
exports.updateDeliveryStatusValidator = [
    (0, express_validator_1.param)('id').notEmpty().withMessage('Delivery Challan ID is required'),
    (0, express_validator_1.body)('status')
        .notEmpty().withMessage('Status is required')
        .isIn(['PENDING', 'DELIVERED', 'CANCELLED', 'DRAFT'])
        .withMessage('Invalid status'),
    (0, express_validator_1.body)('receivedBy')
        .if((0, express_validator_1.body)('status').equals('DELIVERED'))
        .notEmpty().withMessage('Received by is required for delivered status')
        .isString().withMessage('Received by must be a string'),
    (0, express_validator_1.body)('receivedDate')
        .if((0, express_validator_1.body)('status').equals('DELIVERED'))
        .notEmpty().withMessage('Received date is required for delivered status')
        .isISO8601().withMessage('Invalid date format'),
];
module.exports = { createDeliveryChallanValidator: exports.createDeliveryChallanValidator, updateDeliveryStatusValidator: exports.updateDeliveryStatusValidator };
module.exports.createDeliveryChallanValidator = exports.createDeliveryChallanValidator;
module.exports.updateDeliveryStatusValidator = exports.updateDeliveryStatusValidator;
//# sourceMappingURL=deliveryChallanValidator.js.map