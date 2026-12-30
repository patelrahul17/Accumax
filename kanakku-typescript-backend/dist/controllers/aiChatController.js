"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.streamChat = streamChat;
exports.listSessions = listSessions;
exports.getSession = getSession;
exports.renameSession = renameSession;
exports.deleteSession = deleteSession;
const prisma_1 = require("../lib/prisma");
const tenantScope_1 = require("../lib/tenantScope");
const registry_1 = require("../lib/aiProviders/registry");
const financialTools_1 = require("../lib/aiTools/financialTools");
const aiUsage_1 = require("../lib/aiUsage");
const MAX_TOOL_HOPS = 4;
function toDecimal(n) {
    return n;
}
function autoTitle(message) {
    const trimmed = message.trim().replace(/\s+/g, ' ');
    return trimmed.length > 60 ? `${trimmed.slice(0, 60).trimEnd()}…` : trimmed || 'New chat';
}
async function streamChat(req, res) {
    let userId;
    try {
        userId = (0, tenantScope_1.requireUserId)(req);
    }
    catch {
        res.status(401).json({ success: false, message: 'Not authorized' });
        return;
    }
    const body = (req.body ?? {});
    const message = (body.message ?? '').trim();
    if (!message) {
        res.status(400).json({ success: false, message: 'A non-empty "message" is required' });
        return;
    }
    let session;
    try {
        if (body.sessionId) {
            session = await prisma_1.prisma.aiChatSession.findFirst({
                where: { id: body.sessionId, userId, isDeleted: false },
            });
            if (!session) {
                res.status(404).json({ success: false, message: 'Chat session not found' });
                return;
            }
        }
        else {
            session = await prisma_1.prisma.aiChatSession.create({
                data: { userId, title: autoTitle(message) },
            });
        }
    }
    catch (err) {
        console.error('aiChat.streamChat session error:', err);
        res.status(500).json({ success: false, message: 'Failed to open chat session' });
        return;
    }
    const userMessageRow = await prisma_1.prisma.aiChatMessage.create({
        data: { sessionId: session.id, role: 'USER', content: message },
    });
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    if (typeof res.flushHeaders === 'function')
        res.flushHeaders();
    const sse = (event, data) => {
        res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };
    sse('meta', { sessionId: session.id, messageId: userMessageRow.id });
    try {
        const provider = req.aiProvider ?? (await (0, registry_1.getProviderForUser)(userId, { requireEnabled: true }));
        const history = await prisma_1.prisma.aiChatMessage.findMany({
            where: { sessionId: session.id, id: { not: userMessageRow.id } },
            orderBy: { createdAt: 'asc' },
        });
        const conversation = [];
        let lastToolUseId;
        for (const row of history) {
            if (row.role === 'USER') {
                conversation.push({ role: 'user', content: row.content });
            }
            else if (row.role === 'ASSISTANT') {
                if (row.toolName) {
                    lastToolUseId = row.id;
                    conversation.push({
                        role: 'assistant',
                        content: JSON.stringify(row.toolInput ?? {}),
                        toolName: row.toolName,
                        toolCallId: row.id,
                    });
                }
                else {
                    conversation.push({ role: 'assistant', content: row.content });
                }
            }
            else if (row.role === 'TOOL') {
                conversation.push({
                    role: 'tool',
                    content: JSON.stringify(row.toolResult ?? {}),
                    toolName: row.toolName ?? undefined,
                    toolCallId: lastToolUseId,
                });
            }
        }
        conversation.push({ role: 'user', content: message });
        let totalCostUsd = 0;
        let totalInputTokens = 0;
        let totalOutputTokens = 0;
        let finalAssistantText = '';
        for (let hop = 0; hop < MAX_TOOL_HOPS; hop++) {
            let turnText = '';
            const turnToolCalls = [];
            const inlineToolResults = [];
            let stopReason = 'end_turn';
            const iter = provider.chatStream(conversation, financialTools_1.financialTools, { userId });
            for await (const evt of iter) {
                if (evt.type === 'token') {
                    const delta = String(evt.data.delta ?? '');
                    turnText += delta;
                    sse('token', { delta });
                }
                else if (evt.type === 'tool_call') {
                    turnToolCalls.push({
                        name: String(evt.data.name ?? ''),
                        input: evt.data.input ?? {},
                        toolUseId: String(evt.data.toolUseId ?? `tool-${hop}-${turnToolCalls.length}`),
                    });
                }
                else if (evt.type === 'tool_result') {
                    inlineToolResults.push({
                        name: String(evt.data.name ?? ''),
                        result: evt.data.result,
                    });
                    sse('tool_result', evt.data);
                }
                else if (evt.type === 'done') {
                    stopReason = String(evt.data.stopReason ?? 'end_turn');
                    const usage = evt.data.usage;
                    if (usage) {
                        totalInputTokens += usage.inputTokens ?? 0;
                        totalOutputTokens += usage.outputTokens ?? 0;
                        totalCostUsd +=
                            ((usage.inputTokens ?? 0) / 1_000_000) * 3 +
                                ((usage.outputTokens ?? 0) / 1_000_000) * 15;
                    }
                }
                else if (evt.type === 'error') {
                    throw new Error(String(evt.data.message ?? 'Provider stream error'));
                }
            }
            if (stopReason !== 'tool_use' || turnToolCalls.length === 0) {
                finalAssistantText = turnText;
                for (let i = 0; i < turnToolCalls.length; i++) {
                    const call = turnToolCalls[i];
                    const inline = inlineToolResults[i] ?? inlineToolResults.find((r) => r.name === call.name);
                    await prisma_1.prisma.aiChatMessage.create({
                        data: {
                            sessionId: session.id,
                            role: 'ASSISTANT',
                            content: '',
                            toolName: call.name,
                            toolInput: call.input,
                        },
                    });
                    await prisma_1.prisma.aiChatMessage.create({
                        data: {
                            sessionId: session.id,
                            role: 'TOOL',
                            content: '',
                            toolName: call.name,
                            toolResult: (inline?.result ?? {}),
                        },
                    });
                }
                break;
            }
            for (const call of turnToolCalls) {
                sse('tool_call', { name: call.name, input: call.input });
                const tool = financialTools_1.financialToolRegistry[call.name];
                let result;
                if (!tool) {
                    result = { error: `Unknown tool: ${call.name}` };
                }
                else {
                    try {
                        result = await tool.handler(call.input, { userId });
                    }
                    catch (toolErr) {
                        console.error(`aiChat tool "${call.name}" error:`, toolErr);
                        result = { error: toolErr instanceof Error ? toolErr.message : 'Tool failed' };
                    }
                }
                sse('tool_result', { name: call.name, result });
                const assistantToolRow = await prisma_1.prisma.aiChatMessage.create({
                    data: {
                        sessionId: session.id,
                        role: 'ASSISTANT',
                        content: '',
                        toolName: call.name,
                        toolInput: call.input,
                    },
                });
                await prisma_1.prisma.aiChatMessage.create({
                    data: {
                        sessionId: session.id,
                        role: 'TOOL',
                        content: '',
                        toolName: call.name,
                        toolResult: (result ?? {}),
                    },
                });
                conversation.push({
                    role: 'assistant',
                    content: JSON.stringify(call.input),
                    toolName: call.name,
                    toolCallId: assistantToolRow.id,
                });
                conversation.push({
                    role: 'tool',
                    content: JSON.stringify(result ?? {}),
                    toolName: call.name,
                    toolCallId: assistantToolRow.id,
                });
            }
            if (turnText)
                finalAssistantText = turnText;
            if (hop === MAX_TOOL_HOPS - 1 && stopReason === 'tool_use') {
                break;
            }
        }
        const assistantRow = await prisma_1.prisma.aiChatMessage.create({
            data: {
                sessionId: session.id,
                role: 'ASSISTANT',
                content: finalAssistantText,
                costUsd: totalCostUsd > 0 ? toDecimal(totalCostUsd) : null,
            },
        });
        await prisma_1.prisma.aiChatSession.update({
            where: { id: session.id },
            data: {
                ...(session.title ? {} : { title: autoTitle(message) }),
                updatedAt: new Date(),
            },
        });
        await (0, aiUsage_1.logAiUsage)({
            userId,
            feature: 'chat',
            provider: req.aiConfig?.provider ?? 'MOCK',
            model: req.aiConfig?.chatModel ?? null,
            inputTokens: totalInputTokens || null,
            outputTokens: totalOutputTokens || null,
            costUsd: totalCostUsd,
        });
        sse('done', { messageId: assistantRow.id, totalCostUsd });
        res.end();
    }
    catch (err) {
        console.error('aiChat.streamChat error:', err);
        sse('error', { message: err instanceof Error ? err.message : 'Chat failed' });
        res.end();
    }
}
async function listSessions(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit ?? '20'), 10) || 20));
        const sessions = await prisma_1.prisma.aiChatSession.findMany({
            where: { userId, isDeleted: false },
            orderBy: { updatedAt: 'desc' },
            take: limit,
            select: {
                id: true,
                title: true,
                createdAt: true,
                updatedAt: true,
                _count: { select: { messages: true } },
            },
        });
        res.json({
            success: true,
            data: {
                sessions: sessions.map((s) => ({
                    id: s.id,
                    title: s.title,
                    messageCount: s._count.messages,
                    createdAt: s.createdAt,
                    updatedAt: s.updatedAt,
                })),
            },
        });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('aiChat.listSessions error:', err);
        res.status(500).json({ success: false, message: 'Failed to list chat sessions' });
    }
}
async function getSession(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const session = await prisma_1.prisma.aiChatSession.findFirst({
            where: { id, userId, isDeleted: false },
            include: { messages: { orderBy: { createdAt: 'asc' } } },
        });
        if (!session) {
            res.status(404).json({ success: false, message: 'Chat session not found' });
            return;
        }
        res.json({
            success: true,
            data: {
                session: {
                    id: session.id,
                    title: session.title,
                    createdAt: session.createdAt,
                    updatedAt: session.updatedAt,
                    messages: session.messages.map((m) => ({
                        id: m.id,
                        role: m.role,
                        content: m.content,
                        toolName: m.toolName,
                        toolInput: m.toolInput,
                        toolResult: m.toolResult,
                        createdAt: m.createdAt,
                    })),
                },
            },
        });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('aiChat.getSession error:', err);
        res.status(500).json({ success: false, message: 'Failed to load chat session' });
    }
}
async function renameSession(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const title = (req.body ?? {}).title?.trim();
        if (!title) {
            res.status(400).json({ success: false, message: 'A non-empty "title" is required' });
            return;
        }
        const existing = await prisma_1.prisma.aiChatSession.findFirst({
            where: { id, userId, isDeleted: false },
        });
        if (!existing) {
            res.status(404).json({ success: false, message: 'Chat session not found' });
            return;
        }
        const updated = await prisma_1.prisma.aiChatSession.update({
            where: { id },
            data: { title: title.slice(0, 200) },
            select: { id: true, title: true, updatedAt: true },
        });
        res.json({ success: true, message: 'Session renamed', data: { session: updated } });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('aiChat.renameSession error:', err);
        res.status(500).json({ success: false, message: 'Failed to rename chat session' });
    }
}
async function deleteSession(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const existing = await prisma_1.prisma.aiChatSession.findFirst({
            where: { id, userId, isDeleted: false },
        });
        if (!existing) {
            res.status(404).json({ success: false, message: 'Chat session not found' });
            return;
        }
        await prisma_1.prisma.aiChatSession.update({ where: { id }, data: { isDeleted: true } });
        res.json({ success: true, message: 'Chat session deleted', data: { id } });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('aiChat.deleteSession error:', err);
        res.status(500).json({ success: false, message: 'Failed to delete chat session' });
    }
}
const handlers = { streamChat, listSessions, getSession, renameSession, deleteSession };
module.exports = handlers;
module.exports.default = handlers;
//# sourceMappingURL=aiChatController.js.map