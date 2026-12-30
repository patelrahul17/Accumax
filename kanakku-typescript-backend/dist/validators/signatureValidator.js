"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.updateSignatureValidator = exports.createSignatureValidator = void 0;
const fs_1 = __importDefault(require("fs"));
const express_validator_1 = require("express-validator");
function tryUnlink(filePath) {
    if (!filePath)
        return;
    try {
        fs_1.default.unlinkSync(filePath);
    }
    catch {
    }
}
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
const createChains = [
    (0, express_validator_1.body)('signatureName')
        .trim()
        .notEmpty()
        .withMessage('Signature name is required')
        .isLength({ min: 2 })
        .withMessage('Signature name must be at least 2 characters')
        .isLength({ max: 50 })
        .withMessage('Signature name cannot exceed 50 characters'),
    (0, express_validator_1.body)('markAsDefault')
        .optional()
        .isBoolean()
        .withMessage('markAsDefault must be a boolean value'),
];
const createFinaliser = (req, res, next) => {
    if (!req.file) {
        res.status(422).json({
            message: 'Validation failed',
            errors: { signatureImage: 'Signature image is required' },
        });
        return;
    }
    const allowedTypes = ['image/jpeg', 'image/png', 'image/gif'];
    if (!allowedTypes.includes(req.file.mimetype)) {
        tryUnlink(req.file.path);
        res.status(422).json({
            message: 'Validation failed',
            errors: { signatureImage: 'Only JPEG, PNG, and GIF images are allowed' },
        });
        return;
    }
    if (req.file.size > 2 * 1024 * 1024) {
        tryUnlink(req.file.path);
        res.status(422).json({
            message: 'Validation failed',
            errors: { signatureImage: 'Image size must be less than 2MB' },
        });
        return;
    }
    const errors = (0, express_validator_1.validationResult)(req);
    if (!errors.isEmpty()) {
        tryUnlink(req.file?.path);
        res.status(422).json({
            message: 'Validation failed',
            errors: formatValidationErrors(errors.array()),
        });
        return;
    }
    next();
};
const updateChains = [
    (0, express_validator_1.body)('signatureName')
        .optional()
        .trim()
        .notEmpty()
        .withMessage('Signature name cannot be empty')
        .isLength({ min: 2 })
        .withMessage('Signature name must be at least 2 characters')
        .isLength({ max: 50 })
        .withMessage('Signature name cannot exceed 50 characters'),
    (0, express_validator_1.body)('markAsDefault')
        .optional()
        .isBoolean()
        .withMessage('markAsDefault must be a boolean value'),
    (0, express_validator_1.body)('status')
        .optional()
        .isBoolean()
        .withMessage('status must be a boolean value'),
];
const updateFinaliser = (req, res, next) => {
    if (req.file) {
        const allowedTypes = ['image/jpeg', 'image/png', 'image/gif'];
        if (!allowedTypes.includes(req.file.mimetype)) {
            tryUnlink(req.file.path);
            res.status(422).json({
                message: 'Validation failed',
                errors: { signatureImage: 'Only JPEG, PNG, and GIF images are allowed' },
            });
            return;
        }
        if (req.file.size > 2 * 1024 * 1024) {
            tryUnlink(req.file.path);
            res.status(422).json({
                message: 'Validation failed',
                errors: { signatureImage: 'Image size must be less than 2MB' },
            });
            return;
        }
    }
    const errors = (0, express_validator_1.validationResult)(req);
    if (!errors.isEmpty()) {
        tryUnlink(req.file?.path);
        res.status(422).json({
            message: 'Validation failed',
            errors: formatValidationErrors(errors.array()),
        });
        return;
    }
    next();
};
exports.createSignatureValidator = [
    ...createChains,
    createFinaliser,
];
exports.updateSignatureValidator = [
    ...updateChains,
    updateFinaliser,
];
module.exports = {
    createSignatureValidator: exports.createSignatureValidator,
    updateSignatureValidator: exports.updateSignatureValidator,
};
module.exports.createSignatureValidator = exports.createSignatureValidator;
module.exports.updateSignatureValidator = exports.updateSignatureValidator;
//# sourceMappingURL=signatureValidator.js.map