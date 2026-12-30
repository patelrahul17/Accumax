"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getProviderForUser = getProviderForUser;
exports.getProviderAndConfig = getProviderAndConfig;
const prisma_1 = require("../prisma");
const aiCrypto_1 = require("../aiCrypto");
const claudeProvider_1 = require("./claudeProvider");
const openaiProvider_1 = require("./openaiProvider");
const mockProvider_1 = require("./mockProvider");
const types_1 = require("./types");
async function getProviderForUser(userId, opts = {}) {
    const config = await prisma_1.prisma.aiConfig.findUnique({ where: { userId } });
    if (opts.requireEnabled && (!config || !config.enabled)) {
        throw new types_1.AiDisabledError();
    }
    if (!config)
        return new mockProvider_1.MockProvider();
    if (config.provider === 'MOCK')
        return new mockProvider_1.MockProvider();
    if (!config.encryptedApiKey)
        return new mockProvider_1.MockProvider();
    const apiKey = (0, aiCrypto_1.decrypt)(config.encryptedApiKey);
    if (config.provider === 'CLAUDE') {
        return new claudeProvider_1.ClaudeProvider({
            apiKey,
            extractionModel: config.extractionModel ?? undefined,
            chatModel: config.chatModel ?? undefined,
        });
    }
    if (config.provider === 'OPENAI') {
        return new openaiProvider_1.OpenAIProvider({
            apiKey,
            extractionModel: config.extractionModel ?? undefined,
            chatModel: config.chatModel ?? undefined,
        });
    }
    return new mockProvider_1.MockProvider();
}
async function getProviderAndConfig(userId, opts = {}) {
    const config = await prisma_1.prisma.aiConfig.findUnique({ where: { userId } });
    if (opts.requireEnabled && (!config || !config.enabled)) {
        throw new types_1.AiDisabledError();
    }
    const provider = await getProviderForUser(userId, opts);
    return { provider, config };
}
//# sourceMappingURL=registry.js.map