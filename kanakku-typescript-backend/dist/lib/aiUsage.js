"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.logAiUsage = logAiUsage;
const prisma_1 = require("./prisma");
function toDecimal(n) {
    return n;
}
async function logAiUsage(args) {
    try {
        await prisma_1.prisma.aiUsageLog.create({
            data: {
                userId: args.userId,
                feature: args.feature,
                provider: args.provider,
                model: args.model ?? null,
                inputTokens: args.inputTokens ?? null,
                outputTokens: args.outputTokens ?? null,
                costUsd: args.costUsd != null && Number.isFinite(args.costUsd)
                    ? toDecimal(args.costUsd)
                    : null,
            },
        });
    }
    catch (err) {
        console.error('logAiUsage failed (non-fatal):', err);
    }
}
module.exports = { logAiUsage };
module.exports.default = module.exports;
//# sourceMappingURL=aiUsage.js.map