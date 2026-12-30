"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.updateCompanySettingsValidator = void 0;
const express_validator_1 = require("express-validator");
const validation_1 = require("../utils/validation");
const euVat_1 = require("../lib/euVat");
function formatValidationErrors(errorsArr) {
    const formatted = {};
    for (const err of errorsArr) {
        const e = err;
        if (!formatted[e.path]) {
            formatted[e.path] = e.msg;
        }
    }
    return formatted;
}
const validate = (req, res, next) => {
    const errors = (0, express_validator_1.validationResult)(req);
    if (!errors.isEmpty()) {
        res.status(422).json({
            message: 'Validation failed',
            errors: formatValidationErrors(errors.array()),
        });
        return;
    }
    next();
};
const updateChains = [
    (0, express_validator_1.body)('companyName')
        .trim()
        .notEmpty()
        .withMessage('Company name is required')
        .isLength({ max: 100 })
        .withMessage('Company name cannot exceed 100 characters'),
    (0, express_validator_1.body)('email')
        .trim()
        .notEmpty()
        .withMessage('Email is required')
        .isEmail()
        .withMessage('Invalid email address'),
    (0, express_validator_1.body)('phone')
        .optional({ checkFalsy: true })
        .trim()
        .matches(validation_1.PHONE_REGEX)
        .withMessage(validation_1.PHONE_ERROR),
    (0, express_validator_1.body)('address').optional({ checkFalsy: true }).trim(),
    (0, express_validator_1.body)('city').optional({ checkFalsy: true }),
    (0, express_validator_1.body)('state').optional({ checkFalsy: true }),
    (0, express_validator_1.body)('country').optional({ checkFalsy: true }),
    (0, express_validator_1.body)('pincode').optional({ checkFalsy: true }).trim(),
    (0, express_validator_1.body)('gstin').optional({ checkFalsy: true }).trim(),
    (0, express_validator_1.body)('vatNumber')
        .optional({ checkFalsy: true })
        .trim()
        .custom((value) => (0, euVat_1.parseVatNumber)(value).valid)
        .withMessage('Invalid VAT number format'),
    (0, express_validator_1.body)('abn')
        .optional({ checkFalsy: true })
        .trim()
        .custom((value) => /^[0-9]{11}$/.test(String(value).replace(/[\s-]/g, '')))
        .withMessage('Invalid ABN format (expected 11 digits)'),
    (0, express_validator_1.body)('nzGstNumber')
        .optional({ checkFalsy: true })
        .trim()
        .custom((value) => /^[0-9]{8,9}$/.test(String(value).replace(/[\s-]/g, '')))
        .withMessage('Invalid NZ GST number format (expected 8-9 digits)'),
];
exports.updateCompanySettingsValidator = [
    ...updateChains,
    validate,
];
module.exports = { updateCompanySettingsValidator: exports.updateCompanySettingsValidator };
module.exports.updateCompanySettingsValidator = exports.updateCompanySettingsValidator;
//# sourceMappingURL=companySettingsValidator.js.map