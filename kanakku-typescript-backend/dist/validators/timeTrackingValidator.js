"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.rejectLeaveRequestValidator = exports.createLeaveRequestValidator = exports.upsertLeaveAllocationValidator = exports.updateLeaveTypeValidator = exports.createLeaveTypeValidator = exports.updateHolidayValidator = exports.createHolidayValidator = exports.rejectTimesheetValidator = exports.joinProjectValidator = exports.replaceEntriesValidator = exports.updateProjectSettingsValidator = exports.updateProjectMemberValidator = exports.createProjectMemberValidator = void 0;
const express_validator_1 = require("express-validator");
exports.createProjectMemberValidator = [
    (0, express_validator_1.body)('employeeUserId')
        .notEmpty()
        .withMessage('employeeUserId is required')
        .isString()
        .withMessage('employeeUserId must be a string'),
    (0, express_validator_1.body)('role')
        .optional()
        .isIn(['MEMBER', 'MANAGER'])
        .withMessage('role must be MEMBER or MANAGER'),
    (0, express_validator_1.body)('billingRate')
        .optional({ nullable: true })
        .isFloat({ min: 0 })
        .withMessage('billingRate must be a non-negative number'),
];
exports.updateProjectMemberValidator = [
    (0, express_validator_1.body)('role')
        .optional()
        .isIn(['MEMBER', 'MANAGER'])
        .withMessage('role must be MEMBER or MANAGER'),
    (0, express_validator_1.body)('billingRate')
        .optional({ nullable: true })
        .isFloat({ min: 0 })
        .withMessage('billingRate must be a non-negative number'),
    (0, express_validator_1.body)('isActive')
        .optional()
        .isBoolean()
        .withMessage('isActive must be a boolean'),
];
exports.updateProjectSettingsValidator = [
    (0, express_validator_1.body)('billingRate')
        .optional({ nullable: true })
        .isFloat({ min: 0 })
        .withMessage('billingRate must be a non-negative number'),
    (0, express_validator_1.body)('startDate')
        .optional({ nullable: true })
        .isISO8601()
        .withMessage('startDate must be a valid date'),
    (0, express_validator_1.body)('endDate')
        .optional({ nullable: true })
        .isISO8601()
        .withMessage('endDate must be a valid date'),
    (0, express_validator_1.body)('contactId')
        .optional({ nullable: true })
        .isUUID()
        .withMessage('contactId must be a valid UUID'),
];
exports.replaceEntriesValidator = [
    (0, express_validator_1.body)('entries')
        .isArray()
        .withMessage('entries must be an array'),
    (0, express_validator_1.body)('entries.*.projectId')
        .notEmpty()
        .withMessage('each entry requires a projectId')
        .isString()
        .withMessage('projectId must be a string'),
    (0, express_validator_1.body)('entries.*.date')
        .notEmpty()
        .withMessage('each entry requires a date')
        .isISO8601()
        .withMessage('date must be a valid date'),
    (0, express_validator_1.body)('entries.*.hours')
        .optional({ checkFalsy: true })
        .isFloat({ min: 0, max: 24 })
        .withMessage('hours must be a number between 0 and 24'),
    (0, express_validator_1.body)('entries.*.billable')
        .optional()
        .isBoolean()
        .withMessage('billable must be a boolean'),
    (0, express_validator_1.body)('entries.*.note')
        .optional({ nullable: true })
        .isString()
        .withMessage('note must be a string'),
];
exports.joinProjectValidator = [
    (0, express_validator_1.body)('projectId')
        .notEmpty()
        .withMessage('projectId is required')
        .isString()
        .withMessage('projectId must be a string'),
];
exports.rejectTimesheetValidator = [
    (0, express_validator_1.body)('rejectionNote')
        .optional({ nullable: true })
        .isString()
        .withMessage('rejectionNote must be a string'),
];
exports.createHolidayValidator = [
    (0, express_validator_1.body)('name').notEmpty().withMessage('name is required').isString().withMessage('name must be a string'),
    (0, express_validator_1.body)('date').notEmpty().withMessage('date is required').isISO8601().withMessage('date must be a valid date'),
    (0, express_validator_1.body)('recurringYearly').optional().isBoolean().withMessage('recurringYearly must be a boolean'),
];
exports.updateHolidayValidator = [
    (0, express_validator_1.body)('name').optional().isString().withMessage('name must be a string'),
    (0, express_validator_1.body)('date').optional().isISO8601().withMessage('date must be a valid date'),
    (0, express_validator_1.body)('recurringYearly').optional().isBoolean().withMessage('recurringYearly must be a boolean'),
];
exports.createLeaveTypeValidator = [
    (0, express_validator_1.body)('name').notEmpty().withMessage('name is required').isString().withMessage('name must be a string'),
    (0, express_validator_1.body)('paid').optional().isBoolean().withMessage('paid must be a boolean'),
    (0, express_validator_1.body)('defaultAllocationDays')
        .optional({ nullable: true })
        .isFloat({ min: 0 })
        .withMessage('defaultAllocationDays must be a non-negative number'),
    (0, express_validator_1.body)('isActive').optional().isBoolean().withMessage('isActive must be a boolean'),
];
exports.updateLeaveTypeValidator = [
    (0, express_validator_1.body)('name').optional().isString().withMessage('name must be a string'),
    (0, express_validator_1.body)('paid').optional().isBoolean().withMessage('paid must be a boolean'),
    (0, express_validator_1.body)('defaultAllocationDays')
        .optional({ nullable: true })
        .isFloat({ min: 0 })
        .withMessage('defaultAllocationDays must be a non-negative number'),
    (0, express_validator_1.body)('isActive').optional().isBoolean().withMessage('isActive must be a boolean'),
];
exports.upsertLeaveAllocationValidator = [
    (0, express_validator_1.body)('employeeUserId')
        .notEmpty()
        .withMessage('employeeUserId is required')
        .isString()
        .withMessage('employeeUserId must be a string'),
    (0, express_validator_1.body)('leaveTypeId')
        .notEmpty()
        .withMessage('leaveTypeId is required')
        .isString()
        .withMessage('leaveTypeId must be a string'),
    (0, express_validator_1.body)('year')
        .notEmpty()
        .withMessage('year is required')
        .isInt({ min: 1970, max: 9999 })
        .withMessage('year must be a valid year'),
    (0, express_validator_1.body)('allocatedDays')
        .notEmpty()
        .withMessage('allocatedDays is required')
        .isFloat({ min: 0 })
        .withMessage('allocatedDays must be a non-negative number'),
    (0, express_validator_1.body)('carriedOverDays')
        .optional()
        .isFloat({ min: 0 })
        .withMessage('carriedOverDays must be a non-negative number'),
];
exports.createLeaveRequestValidator = [
    (0, express_validator_1.body)('leaveTypeId')
        .notEmpty()
        .withMessage('leaveTypeId is required')
        .isString()
        .withMessage('leaveTypeId must be a string'),
    (0, express_validator_1.body)('startDate')
        .notEmpty()
        .withMessage('startDate is required')
        .isISO8601()
        .withMessage('startDate must be a valid date'),
    (0, express_validator_1.body)('endDate')
        .notEmpty()
        .withMessage('endDate is required')
        .isISO8601()
        .withMessage('endDate must be a valid date'),
    (0, express_validator_1.body)('defaultPortion')
        .optional()
        .isIn(['FULL', 'AM', 'PM'])
        .withMessage('defaultPortion must be FULL, AM or PM'),
    (0, express_validator_1.body)('perDay').optional().isObject().withMessage('perDay must be an object'),
    (0, express_validator_1.body)('reason').optional({ nullable: true }).isString().withMessage('reason must be a string'),
];
exports.rejectLeaveRequestValidator = [
    (0, express_validator_1.body)('rejectionNote')
        .optional({ nullable: true })
        .isString()
        .withMessage('rejectionNote must be a string'),
];
module.exports = {
    createProjectMemberValidator: exports.createProjectMemberValidator,
    updateProjectMemberValidator: exports.updateProjectMemberValidator,
    updateProjectSettingsValidator: exports.updateProjectSettingsValidator,
    replaceEntriesValidator: exports.replaceEntriesValidator,
    joinProjectValidator: exports.joinProjectValidator,
    rejectTimesheetValidator: exports.rejectTimesheetValidator,
    createHolidayValidator: exports.createHolidayValidator,
    updateHolidayValidator: exports.updateHolidayValidator,
    createLeaveTypeValidator: exports.createLeaveTypeValidator,
    updateLeaveTypeValidator: exports.updateLeaveTypeValidator,
    upsertLeaveAllocationValidator: exports.upsertLeaveAllocationValidator,
    createLeaveRequestValidator: exports.createLeaveRequestValidator,
    rejectLeaveRequestValidator: exports.rejectLeaveRequestValidator,
};
module.exports.joinProjectValidator = exports.joinProjectValidator;
module.exports.createProjectMemberValidator = exports.createProjectMemberValidator;
module.exports.updateProjectMemberValidator = exports.updateProjectMemberValidator;
module.exports.updateProjectSettingsValidator = exports.updateProjectSettingsValidator;
module.exports.replaceEntriesValidator = exports.replaceEntriesValidator;
module.exports.rejectTimesheetValidator = exports.rejectTimesheetValidator;
module.exports.createHolidayValidator = exports.createHolidayValidator;
module.exports.updateHolidayValidator = exports.updateHolidayValidator;
module.exports.createLeaveTypeValidator = exports.createLeaveTypeValidator;
module.exports.updateLeaveTypeValidator = exports.updateLeaveTypeValidator;
module.exports.upsertLeaveAllocationValidator = exports.upsertLeaveAllocationValidator;
module.exports.createLeaveRequestValidator = exports.createLeaveRequestValidator;
module.exports.rejectLeaveRequestValidator = exports.rejectLeaveRequestValidator;
//# sourceMappingURL=timeTrackingValidator.js.map