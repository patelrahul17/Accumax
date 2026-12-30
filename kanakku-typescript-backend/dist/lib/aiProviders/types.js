"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.AiDisabledError = void 0;
class AiDisabledError extends Error {
    status = 412;
    constructor(message = 'AI features are disabled. Configure in Settings → AI.') {
        super(message);
        this.name = 'AiDisabledError';
    }
}
exports.AiDisabledError = AiDisabledError;
//# sourceMappingURL=types.js.map