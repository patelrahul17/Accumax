"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.updateInvoiceValidator = exports.createInvoiceValidator = void 0;
const express_validator_1 = require("express-validator");
const prisma_1 = require("../../../lib/prisma");
exports.createInvoiceValidator = [
    (0, express_validator_1.body)('invoiceDate')
        .notEmpty().withMessage('Invoice date is required')
        .isISO8601().withMessage('Invalid date format'),
    (0, express_validator_1.body)('items')
        .isArray({ min: 1 }).withMessage('At least one item is required'),
    (0, express_validator_1.body)('billFrom')
        .notEmpty().withMessage('Bill from is required'),
    (0, express_validator_1.body)('contactId').optional().isString(),
    (0, express_validator_1.body)('billTo').optional().isString(),
    (0, express_validator_1.body)().custom((_value, { req }) => {
        const b = req.body;
        if (!b.contactId && !b.billTo) {
            throw new Error('A contact (or billTo for legacy) is required');
        }
        return true;
    }),
];
exports.updateInvoiceValidator = [
    (0, express_validator_1.param)('id')
        .notEmpty().withMessage('Invoice ID is required')
        .custom(async (value) => {
        const invoice = await prisma_1.prisma.invoice.findUnique({ where: { id: value } });
        if (!invoice) {
            throw new Error('Invoice not found');
        }
        return true;
    }),
    ...exports.createInvoiceValidator,
];
module.exports = { createInvoiceValidator: exports.createInvoiceValidator, updateInvoiceValidator: exports.updateInvoiceValidator };
module.exports.createInvoiceValidator = exports.createInvoiceValidator;
module.exports.updateInvoiceValidator = exports.updateInvoiceValidator;
//# sourceMappingURL=invoiceValidator.js.map