"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.inventoryHistoryValidator = exports.updateStockValidator = void 0;
const express_validator_1 = require("express-validator");
exports.updateStockValidator = [
    (0, express_validator_1.body)('productId')
        .notEmpty().withMessage('Product ID is required'),
    (0, express_validator_1.body)('quantity')
        .notEmpty().withMessage('Quantity is required')
        .isNumeric().withMessage('Quantity must be a number')
        .toFloat()
        .custom((value) => value > 0)
        .withMessage('Quantity must be greater than 0'),
    (0, express_validator_1.body)('type')
        .notEmpty().withMessage('Stock update type is required')
        .isIn(['stock_in', 'stock_out', 'adjustment'])
        .withMessage('Invalid stock update type'),
    (0, express_validator_1.body)('notes').optional().isString(),
];
exports.inventoryHistoryValidator = [
    (0, express_validator_1.param)('id')
        .notEmpty().withMessage('Inventory ID is required'),
];
module.exports = { updateStockValidator: exports.updateStockValidator, inventoryHistoryValidator: exports.inventoryHistoryValidator };
module.exports.updateStockValidator = exports.updateStockValidator;
module.exports.inventoryHistoryValidator = exports.inventoryHistoryValidator;
//# sourceMappingURL=inventoryValidator.js.map