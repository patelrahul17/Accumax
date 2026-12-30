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
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.OpenAIProvider = exports.OPENAI_DEFAULT_CHAT_MODEL = exports.OPENAI_DEFAULT_EXTRACTION_MODEL = void 0;
const openai_1 = __importDefault(require("openai"));
const billExtraction_1 = require("../aiPrompts/billExtraction");
const chatSystemPrompt_1 = require("../aiPrompts/chatSystemPrompt");
exports.OPENAI_DEFAULT_EXTRACTION_MODEL = 'gpt-4o-mini';
exports.OPENAI_DEFAULT_CHAT_MODEL = 'gpt-4o';
class OpenAIProvider {
    client;
    extractionModel;
    chatModel;
    constructor(opts) {
        this.client = new openai_1.default({ apiKey: opts.apiKey });
        this.extractionModel = opts.extractionModel || exports.OPENAI_DEFAULT_EXTRACTION_MODEL;
        this.chatModel = opts.chatModel || exports.OPENAI_DEFAULT_CHAT_MODEL;
    }
    async ping() {
        try {
            await this.client.chat.completions.create({
                model: this.extractionModel,
                max_tokens: 1,
                messages: [{ role: 'user', content: 'ping' }],
            });
            return { ok: true };
        }
        catch (err) {
            const message = err instanceof Error
                ? err.message
                : typeof err === 'string'
                    ? err
                    : 'Unknown OpenAI API error';
            return { ok: false, error: message };
        }
    }
    async extractDocument(file, mimeType) {
        let imageBuffer = file;
        let imageMime = mimeType;
        if (mimeType === 'application/pdf') {
            const { pdfToPng } = await Promise.resolve().then(() => __importStar(require('pdf-to-png-converter')));
            const pages = await pdfToPng(file, { pagesToProcess: [1] });
            const firstPage = pages?.[0];
            if (!firstPage || !firstPage.content) {
                throw new Error('Could not convert PDF page 1 to image');
            }
            imageBuffer = firstPage.content;
            imageMime = 'image/png';
        }
        const dataUri = `data:${imageMime};base64,${imageBuffer.toString('base64')}`;
        const response = await this.client.chat.completions.create({
            model: this.extractionModel,
            max_tokens: 2048,
            response_format: { type: 'json_object' },
            messages: [
                { role: 'system', content: billExtraction_1.BILL_EXTRACTION_SYSTEM_PROMPT },
                {
                    role: 'user',
                    content: [
                        {
                            type: 'text',
                            text: 'Extract the bill data and return JSON only.',
                        },
                        {
                            type: 'image_url',
                            image_url: { url: dataUri },
                        },
                    ],
                },
            ],
        });
        const rawText = response.choices?.[0]?.message?.content ?? '';
        const fields = (0, billExtraction_1.parseBillExtractionResponse)(rawText);
        const inputTokens = response.usage?.prompt_tokens ?? 0;
        const outputTokens = response.usage?.completion_tokens ?? 0;
        const costUsd = (inputTokens / 1_000_000) * 0.15 + (outputTokens / 1_000_000) * 0.6;
        return {
            fields: fields,
            rawResponse: rawText,
            confidence: fields._confidence,
            costUsd,
        };
    }
    async *chatStream(messages, tools, _ctx) {
        const openaiMessages = toOpenAiMessages(messages);
        const openaiTools = tools.map((t) => ({
            type: 'function',
            function: {
                name: t.name,
                description: t.description,
                parameters: t.parameters,
            },
        }));
        const stream = await this.client.chat.completions.create({
            model: this.chatModel,
            max_tokens: 1536,
            stream: true,
            stream_options: { include_usage: true },
            messages: openaiMessages,
            ...(openaiTools.length ? { tools: openaiTools } : {}),
        });
        const toolAcc = new Map();
        let stopReason = 'stop';
        let inputTokens = 0;
        let outputTokens = 0;
        for await (const chunk of stream) {
            const choice = chunk.choices?.[0];
            if (choice) {
                const delta = choice.delta;
                if (delta?.content) {
                    yield { type: 'token', data: { delta: delta.content } };
                }
                if (delta?.tool_calls) {
                    for (const tc of delta.tool_calls) {
                        const idx = tc.index ?? 0;
                        const existing = toolAcc.get(idx) ?? { id: '', name: '', args: '' };
                        if (tc.id)
                            existing.id = tc.id;
                        if (tc.function?.name)
                            existing.name = tc.function.name;
                        if (tc.function?.arguments)
                            existing.args += tc.function.arguments;
                        toolAcc.set(idx, existing);
                    }
                }
                if (choice.finish_reason)
                    stopReason = choice.finish_reason;
            }
            if (chunk.usage) {
                inputTokens = chunk.usage.prompt_tokens ?? 0;
                outputTokens = chunk.usage.completion_tokens ?? 0;
            }
        }
        for (const [, tc] of [...toolAcc.entries()].sort((a, b) => a[0] - b[0])) {
            if (!tc.name)
                continue;
            let input = {};
            try {
                input = tc.args ? JSON.parse(tc.args) : {};
            }
            catch {
                input = {};
            }
            yield { type: 'tool_call', data: { name: tc.name, input, toolUseId: tc.id } };
        }
        yield {
            type: 'done',
            data: { stopReason, usage: { inputTokens, outputTokens } },
        };
    }
    chatStreamContinue(messages, tools, ctx) {
        return this.chatStream(messages, tools, ctx);
    }
}
exports.OpenAIProvider = OpenAIProvider;
function toOpenAiMessages(messages) {
    const out = [
        { role: 'system', content: (0, chatSystemPrompt_1.buildChatSystemPrompt)() },
    ];
    for (const m of messages) {
        if (m.role === 'user') {
            out.push({ role: 'user', content: m.content });
        }
        else if (m.role === 'assistant') {
            if (m.toolName && m.toolCallId) {
                out.push({
                    role: 'assistant',
                    content: null,
                    tool_calls: [
                        {
                            id: m.toolCallId,
                            type: 'function',
                            function: { name: m.toolName, arguments: m.content || '{}' },
                        },
                    ],
                });
            }
            else {
                out.push({ role: 'assistant', content: m.content });
            }
        }
        else if (m.role === 'tool') {
            out.push({ role: 'tool', tool_call_id: m.toolCallId ?? '', content: m.content });
        }
    }
    return out;
}
//# sourceMappingURL=openaiProvider.js.map