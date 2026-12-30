"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.POSTAL_CODE_ERROR = exports.PHONE_ERROR = exports.POSTAL_CODE_REGEX = exports.PHONE_REGEX = void 0;
exports.PHONE_REGEX = /^[+()\d\s.-]{6,20}$/;
exports.POSTAL_CODE_REGEX = /^[A-Za-z0-9\s-]{2,12}$/;
exports.PHONE_ERROR = 'Please provide a valid phone number';
exports.POSTAL_CODE_ERROR = 'Please provide a valid postal/zip code';
module.exports = { PHONE_REGEX: exports.PHONE_REGEX, POSTAL_CODE_REGEX: exports.POSTAL_CODE_REGEX, PHONE_ERROR: exports.PHONE_ERROR, POSTAL_CODE_ERROR: exports.POSTAL_CODE_ERROR };
module.exports.PHONE_REGEX = exports.PHONE_REGEX;
module.exports.POSTAL_CODE_REGEX = exports.POSTAL_CODE_REGEX;
module.exports.PHONE_ERROR = exports.PHONE_ERROR;
module.exports.POSTAL_CODE_ERROR = exports.POSTAL_CODE_ERROR;
//# sourceMappingURL=validation.js.map