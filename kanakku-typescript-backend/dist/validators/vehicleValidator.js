"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.updateVehicleValidator = exports.createVehicleValidator = void 0;
const express_validator_1 = require("express-validator");
const prisma_1 = require("../lib/prisma");
async function assertCustomerOwnedByUser(value, req) {
    const userId = req.user;
    if (!userId)
        throw new Error('Unauthorized');
    const exists = await prisma_1.prisma.customer.findFirst({
        where: { id: value, userId, isDeleted: false },
        select: { id: true },
    });
    if (!exists)
        throw new Error('Customer not found for current user');
    return true;
}
const optionalFieldChains = [
    (0, express_validator_1.body)('name').optional({ nullable: true }).trim().isLength({ max: 100 }).withMessage('Name max 100 chars'),
    (0, express_validator_1.body)('make').optional({ nullable: true }).trim().isLength({ max: 50 }).withMessage('Make max 50 chars'),
    (0, express_validator_1.body)('model').optional({ nullable: true }).trim().isLength({ max: 50 }).withMessage('Model max 50 chars'),
    (0, express_validator_1.body)('year')
        .optional({ nullable: true })
        .isInt({ min: 1900, max: 2100 })
        .withMessage('Year must be between 1900 and 2100'),
    (0, express_validator_1.body)('registrationNumber')
        .optional({ nullable: true })
        .trim()
        .toUpperCase()
        .isLength({ max: 50 })
        .withMessage('Registration number max 50 chars'),
    (0, express_validator_1.body)('vin')
        .optional({ nullable: true })
        .trim()
        .isLength({ max: 17 })
        .withMessage('VIN max 17 chars')
        .matches(/^[A-HJ-NPR-Z0-9]*$/i)
        .withMessage('VIN must be alphanumeric (no I/O/Q)'),
    (0, express_validator_1.body)('mileage').optional({ nullable: true }).isInt({ min: 0 }).withMessage('Mileage must be >= 0'),
    (0, express_validator_1.body)('notes').optional({ nullable: true }).trim().isLength({ max: 500 }).withMessage('Notes max 500 chars'),
];
function runValidation() {
    return (req, res, next) => {
        const errors = (0, express_validator_1.validationResult)(req);
        if (!errors.isEmpty()) {
            res.status(400).json({ success: false, errors: errors.array() });
            return;
        }
        next();
    };
}
exports.createVehicleValidator = [
    (0, express_validator_1.body)('customerId')
        .trim()
        .notEmpty()
        .withMessage('Customer is required')
        .bail()
        .custom(async (value, { req }) => assertCustomerOwnedByUser(value, req)),
    ...optionalFieldChains,
    runValidation(),
];
exports.updateVehicleValidator = [
    (0, express_validator_1.body)('customerId')
        .optional({ nullable: true })
        .trim()
        .isString()
        .withMessage('Customer id must be a valid string')
        .bail()
        .custom(async (value, { req }) => assertCustomerOwnedByUser(value, req)),
    ...optionalFieldChains,
    runValidation(),
];
module.exports = { createVehicleValidator: exports.createVehicleValidator, updateVehicleValidator: exports.updateVehicleValidator };
module.exports.createVehicleValidator = exports.createVehicleValidator;
module.exports.updateVehicleValidator = exports.updateVehicleValidator;
//# sourceMappingURL=vehicleValidator.js.map