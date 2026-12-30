"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || function (mod) {
    if (mod && mod.__esModule) return mod;
    var result = {};
    if (mod != null) for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
    __setModuleDefault(result, mod);
    return result;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.getAiConfig = getAiConfig;
exports.updateAiConfig = updateAiConfig;
exports.testAiConfig = testAiConfig;
exports.deleteAiConfig = deleteAiConfig;
const prisma_1 = require("../lib/prisma");
const aiCrypto_1 = require("../lib/aiCrypto");
const claudeProvider_1 = require("../lib/aiProviders/claudeProvider");
const openaiProvider_1 = require("../lib/aiProviders/openaiProvider");
const mockProvider_1 = require("../lib/aiProviders/mockProvider");
const tenantScope_1 = require("../lib/tenantScope");
const PROVIDERS = ['CLAUDE', 'OPENAI', 'MOCK'];
function toPublic(config) {
    if (!config) {
        return {
            provider: 'MOCK',
            enabled: false,
            apiKeyHint: null,
            extractionModel: null,
            chatModel: null,
            monthlyBudgetUsd: 0,
            hasApiKey: false,
        };
    }
    return {
        provider: config.provider,
        enabled: config.enabled,
        apiKeyHint: config.apiKeyHint,
        extractionModel: config.extractionModel,
        chatModel: config.chatModel,
        monthlyBudgetUsd: config.monthlyBudgetUsd ? Number(config.monthlyBudgetUsd) : 0,
        hasApiKey: !!config.encryptedApiKey,
    };
}
async function getAiConfig(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const config = await prisma_1.prisma.aiConfig.findUnique({ where: { userId } });
        res.json({ success: true, data: { config: toPublic(config) } });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('aiConfig.get error:', err);
        res.status(500).json({ success: false, message: 'Failed to load AI config' });
    }
}
function defaultModelsFor(provider) {
    if (provider === 'CLAUDE') {
        return {
            extractionModel: claudeProvider_1.CLAUDE_DEFAULT_EXTRACTION_MODEL,
            chatModel: claudeProvider_1.CLAUDE_DEFAULT_CHAT_MODEL,
        };
    }
    if (provider === 'OPENAI') {
        return {
            extractionModel: openaiProvider_1.OPENAI_DEFAULT_EXTRACTION_MODEL,
            chatModel: openaiProvider_1.OPENAI_DEFAULT_CHAT_MODEL,
        };
    }
    return { extractionModel: 'mock-extract-v1', chatModel: 'mock-chat-v1' };
}
async function updateAiConfig(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const body = (req.body ?? {});
        if (body.provider !== undefined && !PROVIDERS.includes(body.provider)) {
            res.status(400).json({ success: false, message: 'Invalid provider' });
            return;
        }
        const existing = await prisma_1.prisma.aiConfig.findUnique({ where: { userId } });
        const providerForDefaults = body.provider ?? existing?.provider ?? 'MOCK';
        const defaults = defaultModelsFor(providerForDefaults);
        const baseData = {
            userId,
            provider: providerForDefaults,
            enabled: body.enabled ?? existing?.enabled ?? false,
            extractionModel: body.extractionModel !== undefined
                ? body.extractionModel
                : (existing?.extractionModel ?? defaults.extractionModel),
            chatModel: body.chatModel !== undefined ? body.chatModel : (existing?.chatModel ?? defaults.chatModel),
            monthlyBudgetUsd: body.monthlyBudgetUsd === null || body.monthlyBudgetUsd === undefined
                ? (existing?.monthlyBudgetUsd ?? 0)
                : Number(body.monthlyBudgetUsd),
            encryptedApiKey: existing?.encryptedApiKey ?? null,
            apiKeyHint: existing?.apiKeyHint ?? null,
        };
        if (body.apiKey === null) {
            baseData.encryptedApiKey = null;
            baseData.apiKeyHint = null;
        }
        else if (typeof body.apiKey === 'string' && body.apiKey.length > 0) {
            baseData.encryptedApiKey = (0, aiCrypto_1.encrypt)(body.apiKey);
            baseData.apiKeyHint = (0, aiCrypto_1.maskApiKey)(body.apiKey);
        }
        const saved = await prisma_1.prisma.aiConfig.upsert({
            where: { userId },
            create: baseData,
            update: {
                provider: baseData.provider,
                enabled: baseData.enabled,
                extractionModel: baseData.extractionModel,
                chatModel: baseData.chatModel,
                monthlyBudgetUsd: baseData.monthlyBudgetUsd,
                encryptedApiKey: baseData.encryptedApiKey,
                apiKeyHint: baseData.apiKeyHint,
            },
        });
        res.json({
            success: true,
            message: 'AI configuration saved',
            data: { config: toPublic(saved) },
        });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('aiConfig.update error:', err);
        res.status(500).json({ success: false, message: 'Failed to save AI config' });
    }
}
async function testAiConfig(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const config = await prisma_1.prisma.aiConfig.findUnique({ where: { userId } });
        if (!config) {
            res.json({ success: true, data: { ok: false, error: 'No AI configuration saved yet.' } });
            return;
        }
        let provider;
        try {
            if (config.provider === 'MOCK') {
                provider = new mockProvider_1.MockProvider();
            }
            else if (!config.encryptedApiKey) {
                res.json({
                    success: true,
                    data: { ok: false, error: 'No API key stored. Save a key before testing.' },
                });
                return;
            }
            else {
                const { getProviderForUser } = await Promise.resolve().then(() => __importStar(require('../lib/aiProviders/registry')));
                provider = await getProviderForUser(userId);
            }
        }
        catch (decryptErr) {
            res.json({
                success: true,
                data: {
                    ok: false,
                    error: decryptErr instanceof Error ? decryptErr.message : 'Failed to decrypt stored API key',
                },
            });
            return;
        }
        const result = await provider.ping();
        res.json({ success: true, data: result });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('aiConfig.test error:', err);
        res.status(500).json({ success: false, message: 'Failed to test AI config' });
    }
}
async function deleteAiConfig(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const existing = await prisma_1.prisma.aiConfig.findUnique({ where: { userId } });
        if (!existing) {
            res.json({ success: true, message: 'No AI configuration to disable', data: { config: toPublic(null) } });
            return;
        }
        const updated = await prisma_1.prisma.aiConfig.update({
            where: { userId },
            data: { enabled: false, encryptedApiKey: null, apiKeyHint: null },
        });
        res.json({
            success: true,
            message: 'AI features disabled and key cleared',
            data: { config: toPublic(updated) },
        });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('aiConfig.delete error:', err);
        res.status(500).json({ success: false, message: 'Failed to disable AI' });
    }
}
const handlers = { getAiConfig, updateAiConfig, testAiConfig, deleteAiConfig };
module.exports = handlers;
module.exports.default = handlers;
//# sourceMappingURL=aiConfigController.js.map