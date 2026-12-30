"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ClaudeProvider = exports.CLAUDE_DEFAULT_CHAT_MODEL = exports.CLAUDE_DEFAULT_EXTRACTION_MODEL = void 0;
const sdk_1 = __importDefault(require("@anthropic-ai/sdk"));
const billExtraction_1 = require("../aiPrompts/billExtraction");
const chatSystemPrompt_1 = require("../aiPrompts/chatSystemPrompt");
exports.CLAUDE_DEFAULT_EXTRACTION_MODEL = 'claude-haiku-4-5-20251001';
exports.CLAUDE_DEFAULT_CHAT_MODEL = 'claude-sonnet-4-6';
class ClaudeProvider {
    client;
    extractionModel;
    chatModel;
    constructor(opts) {
        this.client = new sdk_1.default({ apiKey: opts.apiKey });
        this.extractionModel = opts.extractionModel || exports.CLAUDE_DEFAULT_EXTRACTION_MODEL;
        this.chatModel = opts.chatModel || exports.CLAUDE_DEFAULT_CHAT_MODEL;
    }
    async ping() {
        try {
            await this.client.messages.create({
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
                    : 'Unknown Claude API error';
            return { ok: false, error: message };
        }
    }
    async extractDocument(file, mimeType) {
        const base64 = file.toString('base64');
        const isPdf = mimeType === 'application/pdf';
        const imageMime = mimeType === 'image/png'
            ? 'image/png'
            : mimeType === 'image/webp'
                ? 'image/webp'
                : mimeType === 'image/gif'
                    ? 'image/gif'
                    : 'image/jpeg';
        const contentBlock = isPdf
            ? ({
                type: 'document',
                source: {
                    type: 'base64',
                    media_type: 'application/pdf',
                    data: base64,
                },
            })
            : ({
                type: 'image',
                source: {
                    type: 'base64',
                    media_type: imageMime,
                    data: base64,
                },
            });
        const response = await this.client.messages.create({
            model: this.extractionModel,
            max_tokens: 2048,
            system: billExtraction_1.BILL_EXTRACTION_SYSTEM_PROMPT,
            messages: [
                {
                    role: 'user',
                    content: [
                        contentBlock,
                        {
                            type: 'text',
                            text: 'Extract the bill data and return JSON only.',
                        },
                    ],
                },
            ],
        });
        const textBlock = response.content.find((b) => b.type === 'text');
        const rawText = textBlock && textBlock.type === 'text' ? textBlock.text : '';
        const fields = (0, billExtraction_1.parseBillExtractionResponse)(rawText);
        const inputTokens = response.usage?.input_tokens ?? 0;
        const outputTokens = response.usage?.output_tokens ?? 0;
        const costUsd = (inputTokens / 1_000_000) * 1 + (outputTokens / 1_000_000) * 5;
        return {
            fields: fields,
            rawResponse: rawText,
            confidence: fields._confidence,
            costUsd,
        };
    }
    async *chatStream(messages, tools, _ctx) {
        const anthropicMessages = toAnthropicMessages(messages);
        const anthropicTools = tools.map((t) => ({
            name: t.name,
            description: t.description,
            input_schema: t.parameters,
        }));
        const stream = this.client.messages.stream({
            model: this.chatModel,
            max_tokens: 1536,
            system: (0, chatSystemPrompt_1.buildChatSystemPrompt)(),
            messages: anthropicMessages,
            ...(anthropicTools.length ? { tools: anthropicTools } : {}),
        });
        const toolBlocks = new Map();
        for await (const event of stream) {
            if (event.type === 'content_block_start') {
                const block = event.content_block;
                if (block.type === 'tool_use') {
                    toolBlocks.set(event.index, { id: block.id, name: block.name, partialJson: '' });
                }
            }
            else if (event.type === 'content_block_delta') {
                const delta = event.delta;
                if (delta.type === 'text_delta') {
                    yield { type: 'token', data: { delta: delta.text } };
                }
                else if (delta.type === 'input_json_delta') {
                    const tb = toolBlocks.get(event.index);
                    if (tb)
                        tb.partialJson += delta.partial_json;
                }
            }
            else if (event.type === 'content_block_stop') {
                const tb = toolBlocks.get(event.index);
                if (tb) {
                    let input = {};
                    try {
                        input = tb.partialJson ? JSON.parse(tb.partialJson) : {};
                    }
                    catch {
                        input = {};
                    }
                    yield {
                        type: 'tool_call',
                        data: { name: tb.name, input, toolUseId: tb.id },
                    };
                    toolBlocks.delete(event.index);
                }
            }
        }
        const finalMessage = await stream.finalMessage();
        yield {
            type: 'done',
            data: {
                stopReason: finalMessage.stop_reason ?? 'end_turn',
                usage: {
                    inputTokens: finalMessage.usage?.input_tokens ?? 0,
                    outputTokens: finalMessage.usage?.output_tokens ?? 0,
                },
            },
        };
    }
    chatStreamContinue(messages, tools, ctx) {
        return this.chatStream(messages, tools, ctx);
    }
}
exports.ClaudeProvider = ClaudeProvider;
function toAnthropicMessages(messages) {
    const out = [];
    for (const m of messages) {
        if (m.role === 'user') {
            out.push({ role: 'user', content: m.content });
        }
        else if (m.role === 'assistant') {
            if (m.toolName && m.toolCallId) {
                let input = {};
                try {
                    input = m.content ? JSON.parse(m.content) : {};
                }
                catch {
                    input = {};
                }
                out.push({
                    role: 'assistant',
                    content: [
                        { type: 'tool_use', id: m.toolCallId, name: m.toolName, input: input },
                    ],
                });
            }
            else {
                out.push({ role: 'assistant', content: m.content });
            }
        }
        else if (m.role === 'tool') {
            out.push({
                role: 'user',
                content: [
                    {
                        type: 'tool_result',
                        tool_use_id: m.toolCallId ?? '',
                        content: m.content,
                    },
                ],
            });
        }
    }
    return out;
}
//# sourceMappingURL=claudeProvider.js.map