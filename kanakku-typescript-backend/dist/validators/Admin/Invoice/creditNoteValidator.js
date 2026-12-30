"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.applyCreditNoteValidator = exports.createCreditNoteValidator = void 0;
const express_validator_1 = require("express-validator");
const prisma_1 = require("../../../lib/prisma");
exports.createCreditNoteValidator = [
    (0, express_validator_1.body)('invoiceId')
        .notEmpty().withMessage('Invoice ID is required')
        .custom(async (value) => {
        const invoice = await prisma_1.prisma.invoice.findUnique({ where: { id: value } });
        if (!invoice)
            throw new Error('Invoice not found');
        return true;
    }),
    (0, express_validator_1.body)('creditNoteDate')
        .notEmpty().withMessage('Credit note date is required')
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
    (0, express_validator_1.body)('billFrom')
        .notEmpty().withMessage('Bill from is required')
        .custom(async (value) => {
        const user = await prisma_1.prisma.user.findUnique({ where: { id: value } });
        if (!user)
            throw new Error('Bill From user not found');
        return true;
    }),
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
exports.applyCreditNoteValidator = [
    (0, express_validator_1.param)('id').notEmpty().withMessage('Credit Note ID is required'),
    (0, express_validator_1.body)('invoiceId')
        .notEmpty().withMessage('Invoice ID is required'),
];
module.exports = { createCreditNoteValidator: exports.createCreditNoteValidator, applyCreditNoteValidator: exports.applyCreditNoteValidator };
module.exports.createCreditNoteValidator = exports.createCreditNoteValidator;
module.exports.applyCreditNoteValidator = exports.applyCreditNoteValidator;
//# sourceMappingURL=creditNoteValidator.js.map