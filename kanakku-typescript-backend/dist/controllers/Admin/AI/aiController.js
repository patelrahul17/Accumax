"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.processAIPrompt = processAIPrompt;
exports.confirmAIDocument = confirmAIDocument;
exports.getAIHistory = getAIHistory;
exports.getAIPromptDetail = getAIPromptDetail;
exports.getAIConfig = getAIConfig;
exports.updateAIConfig = updateAIConfig;
exports.deleteAIPromptLog = deleteAIPromptLog;
exports.getAIStats = getAIStats;
exports.getSuggestions = getSuggestions;
exports.processBatch = processBatch;
exports.getInsights = getInsights;
exports.startChatSession = startChatSession;
exports.sendChatMessage = sendChatMessage;
exports.getChatSession = getChatSession;
exports.listChatSessions = listChatSessions;
exports.checkDuplicates = checkDuplicates;
exports.getOverdueInvoices = getOverdueInvoices;
exports.generateFollowup = generateFollowup;
exports.sendFollowup = sendFollowup;
exports.createTemplate = createTemplate;
exports.getTemplates = getTemplates;
exports.updateTemplate = updateTemplate;
exports.deleteTemplate = deleteTemplate;
exports.useTemplate = useTemplate;
const prisma_1 = require("../../../lib/prisma");
const tenantScope_1 = require("../../../lib/tenantScope");
const contactIdentity_1 = require("../../../lib/contacts/contactIdentity");
const { processPrompt } = require('../../../services/ai/promptProcessor');
const { loadContext, resolveEntities, } = require('../../../services/ai/entityResolver');
const { formatForController } = require('../../../services/ai/responseFormatter');
const { checkDuplicates: checkDuplicatesService } = require('../../../services/ai/duplicateDetector');
const { processChatMessage } = require('../../../services/ai/chatService');
const { getFinancialData, generateInsightNarrative, } = require('../../../services/ai/insightsService');
const { getOverdueInvoices: getOverdueInvoicesService, generateFollowupEmail, } = require('../../../services/ai/paymentFollowup');
const mailerModule = require('../../../utils/mailer');
const sendMail = mailerModule.sendMail;
function handleUnauthorized(res, err) {
    if (err instanceof tenantScope_1.UnauthorizedError) {
        res.status(err.status).json({ success: false, message: err.message });
        return true;
    }
    return false;
}
function errorMessage(err) {
    return err instanceof Error ? err.message : String(err);
}
function enabledModuleFor(cfg, docType) {
    switch (docType) {
        case 'invoice':
            return cfg.enabledModulesInvoice;
        case 'purchase_order':
            return cfg.enabledModulesPurchaseOrder;
        case 'quotation':
            return cfg.enabledModulesQuotation;
        case 'expense':
            return cfg.enabledModulesExpense;
        default:
            return false;
    }
}
async function getOrCreateConfig(userId) {
    let config = await prisma_1.prisma.aIConfiguration.findUnique({ where: { userId } });
    if (!config) {
        config = await prisma_1.prisma.aIConfiguration.create({ data: { userId } });
    }
    return config;
}
async function processAIPrompt(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { prompt } = req.body;
        if (!prompt || prompt.trim().length === 0) {
            res.status(400).json({ success: false, message: 'Prompt is required' });
            return;
        }
        const aiConfig = await getOrCreateConfig(userId);
        if (!aiConfig.aiEnabled) {
            res.status(403).json({
                success: false,
                message: 'AI features are disabled. Enable them in AI Settings.',
            });
            return;
        }
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const dailyCount = await prisma_1.prisma.aIPromptLog.count({
            where: { userId, createdAt: { gte: today } },
        });
        if (dailyCount >= aiConfig.maxPromptsPerDay) {
            res.status(429).json({
                success: false,
                message: `Daily AI prompt limit reached (${aiConfig.maxPromptsPerDay}). Try again tomorrow.`,
            });
            return;
        }
        const context = await loadContext(userId);
        const aiResult = await processPrompt(prompt, context);
        if (!aiResult.success || !aiResult.result) {
            const log = await prisma_1.prisma.aIPromptLog.create({
                data: {
                    prompt,
                    documentType: 'invoice',
                    status: 'failed',
                    errorMessage: 'AI processing failed',
                    userId,
                    processingTimeMs: aiResult.processingTimeMs || 0,
                    inputTokens: aiResult.tokensUsed?.inputTokens || 0,
                    outputTokens: aiResult.tokensUsed?.outputTokens || 0,
                },
            });
            res.status(422).json({
                success: false,
                message: 'Could not process the prompt. Please try rephrasing.',
                promptId: log.promptId,
            });
            return;
        }
        const { documentType, data, confidence, summary } = aiResult.result;
        if (!enabledModuleFor(aiConfig, documentType)) {
            res.status(403).json({
                success: false,
                message: `AI ${documentType} generation is disabled in settings.`,
            });
            return;
        }
        const { resolved, matchDetails, ambiguities } = resolveEntities(data, documentType, context);
        const hasAmbiguities = ambiguities.customer ||
            (ambiguities.vendor && !ambiguities.vendor.optional) ||
            (ambiguities.products && ambiguities.products.length > 0) ||
            ambiguities.expenseCategory ||
            ambiguities.bank ||
            ambiguities.paymentMode;
        if (hasAmbiguities) {
            const clarifications = [];
            if (ambiguities.customer) {
                if (ambiguities.customer.matches.length > 1) {
                    clarifications.push(`Multiple customers match "${ambiguities.customer.searchTerm}":\n` +
                        ambiguities.customer.matches.map((m) => `• ${m.name}`).join('\n') +
                        `\nWhich one did you mean?`);
                }
                else {
                    clarifications.push(`Customer "${ambiguities.customer.searchTerm}" was not found. Please check the name and try again.`);
                }
            }
            if (documentType !== 'expense') {
                if (ambiguities.vendor) {
                    if (ambiguities.vendor.matches.length > 1) {
                        clarifications.push(`Multiple vendors match "${ambiguities.vendor.searchTerm}":\n` +
                            ambiguities.vendor.matches.map((m) => `• ${m.name}`).join('\n') +
                            `\nWhich one did you mean?`);
                    }
                    else if (ambiguities.vendor.matches.length === 0 &&
                        !ambiguities.vendor.optional) {
                        clarifications.push(`Vendor "${ambiguities.vendor.searchTerm}" was not found. Please check the name and try again.`);
                    }
                }
            }
            for (const productAmbiguity of ambiguities.products || []) {
                if (productAmbiguity.matches.length > 1) {
                    clarifications.push(`Multiple products match "${productAmbiguity.searchTerm}":\n` +
                        productAmbiguity.matches.map((m) => `• ${m.name} — ₹${m.price}`).join('\n') +
                        `\nWhich one did you mean?`);
                }
                else {
                    clarifications.push(`Product "${productAmbiguity.searchTerm}" was not found. Please check the name and try again.`);
                }
            }
            if (ambiguities.expenseCategory) {
                if (ambiguities.expenseCategory.matches.length > 1) {
                    clarifications.push(`Multiple expense categories match "${ambiguities.expenseCategory.searchTerm}":\n` +
                        ambiguities.expenseCategory.matches.map((m) => `• ${m.name}`).join('\n') +
                        `\nWhich one did you mean?`);
                }
                else {
                    clarifications.push(`Expense category "${ambiguities.expenseCategory.searchTerm}" was not found. Please check the category name and try again.`);
                }
            }
            if (ambiguities.bank) {
                if (ambiguities.bank.matches.length > 1) {
                    clarifications.push(`Multiple bank accounts found${ambiguities.bank.searchTerm ? ` matching "${ambiguities.bank.searchTerm}"` : ''}:\n` +
                        ambiguities.bank.matches
                            .map((b) => `• ${b.name} (...${b.accountNumber?.slice(-4)})`)
                            .join('\n') +
                        `\nWhich bank account should this expense be charged to?`);
                }
                else if (ambiguities.bank.matches.length === 0 &&
                    ambiguities.bank.searchTerm) {
                    clarifications.push(`Bank "${ambiguities.bank.searchTerm}" was not found. Please check the bank name and try again.`);
                }
                else {
                    clarifications.push(`Multiple bank accounts available:\n` +
                        ambiguities.bank.matches
                            .map((b) => `• ${b.name} (...${b.accountNumber?.slice(-4)})`)
                            .join('\n') +
                        `\nWhich bank account should this expense be charged to?`);
                }
            }
            if (ambiguities.paymentMode) {
                if (ambiguities.paymentMode.matches.length > 1) {
                    clarifications.push(`Multiple payment modes available:\n` +
                        ambiguities.paymentMode.matches.map((m) => `• ${m.name}`).join('\n') +
                        `\nWhich payment mode was used?`);
                }
                else if (ambiguities.paymentMode.matches.length === 0 &&
                    ambiguities.paymentMode.searchTerm) {
                    clarifications.push(`Payment mode "${ambiguities.paymentMode.searchTerm}" was not found. Please check and try again.`);
                }
            }
            res.status(200).json({
                success: true,
                data: {
                    message: clarifications.join('\n\n'),
                    isComplete: false,
                    missingFields: [
                        ambiguities.customer ? 'customer' : null,
                        ambiguities.vendor ? 'vendor' : null,
                        ...(ambiguities.products?.map(() => 'product') || []),
                        ambiguities.expenseCategory ? 'expenseCategory' : null,
                        ambiguities.bank ? 'petty_cash' : null,
                        ambiguities.paymentMode ? 'paymentMode' : null,
                    ].filter(Boolean),
                    documentType,
                    preview: null,
                    matchDetails: null,
                },
            });
            return;
        }
        const formattedPayload = formatForController(documentType, resolved, { userId });
        if (['purchase_order', 'invoice', 'quotation'].includes(documentType) &&
            (!resolved.items || resolved.items.length === 0)) {
            await prisma_1.prisma.aIPromptLog.create({
                data: {
                    prompt,
                    documentType,
                    status: 'failed',
                    errorMessage: 'No items provided',
                    userId,
                    processingTimeMs: aiResult.processingTimeMs || 0,
                    inputTokens: aiResult.tokensUsed?.inputTokens || 0,
                    outputTokens: aiResult.tokensUsed?.outputTokens || 0,
                },
            });
            res.status(200).json({
                success: true,
                data: {
                    message: `Please specify at least one product with quantity and rate to create a ${documentType.replace('_', ' ')}.`,
                    isComplete: false,
                    missingFields: ['items'],
                    documentType,
                    preview: null,
                    matchDetails: null,
                },
            });
            return;
        }
        const promptLog = await prisma_1.prisma.aIPromptLog.create({
            data: {
                prompt,
                documentType,
                extractedData: {
                    raw: data,
                    resolved,
                    matchDetails,
                    formatted: formattedPayload,
                },
                status: 'processed',
                userId,
                processingTimeMs: aiResult.processingTimeMs || 0,
                inputTokens: aiResult.tokensUsed?.inputTokens || 0,
                outputTokens: aiResult.tokensUsed?.outputTokens || 0,
            },
        });
        res.status(200).json({
            success: true,
            message: 'Prompt processed successfully',
            data: {
                promptId: promptLog.promptId,
                promptLogId: promptLog.id,
                documentType,
                confidence,
                summary,
                preview: formattedPayload,
                extracted: data,
                matchDetails,
                missingFields: [],
            },
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('AI prompt processing error:', err);
        res.status(500).json({
            success: false,
            message: 'Error processing AI prompt',
            error: errorMessage(err),
        });
    }
}
async function confirmAIDocument(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { promptLogId, documentType, payload } = req.body;
        if (!promptLogId || !documentType || !payload) {
            res.status(400).json({
                success: false,
                message: 'promptLogId, documentType, and payload are required',
            });
            return;
        }
        const promptLog = await prisma_1.prisma.aIPromptLog.findFirst({
            where: { id: promptLogId, userId, status: 'processed' },
        });
        if (!promptLog) {
            res.status(404).json({
                success: false,
                message: 'Prompt log not found or already confirmed',
            });
            return;
        }
        const result = await prisma_1.prisma.$transaction(async (tx) => {
            let createdDocument;
            let createdDocumentType;
            let documentNumber = null;
            switch (documentType) {
                case 'invoice': {
                    if (!payload.customerId && !payload.billTo) {
                        throw new Error('Cannot create invoice: customer not found in database. Please add the customer first.');
                    }
                    const customerId = (payload.customerId || payload.billTo);
                    const billTo = (payload.billTo || payload.customerId);
                    const billFrom = (payload.billFrom || userId);
                    const invoiceData = {
                        ...payload,
                        customerId,
                        billTo,
                        billFrom,
                        userId,
                    };
                    const invoice = await tx.invoice.create({ data: invoiceData });
                    const items = Array.isArray(payload.items) ? payload.items : [];
                    for (const item of items) {
                        const productId = item.productId || item.id;
                        if (!productId)
                            continue;
                        const inventory = await tx.inventory.findFirst({
                            where: { productId, isDeleted: false },
                        });
                        if (inventory) {
                            const previousQty = inventory.quantity;
                            const reduceBy = item.qty || 0;
                            const historyEntry = {
                                quantity: previousQty,
                                notes: `Stock reduced by AI Invoice #${invoice.invoiceNumber}`,
                                type: 'stock_out',
                                adjustment: -reduceBy,
                                referenceId: invoice.id,
                                referenceType: 'invoice',
                                createdBy: userId,
                                createdAt: new Date().toISOString(),
                                updatedAt: new Date().toISOString(),
                            };
                            const existingHistory = Array.isArray(inventory.inventory_history)
                                ? inventory.inventory_history
                                : [];
                            await tx.inventory.update({
                                where: { id: inventory.id },
                                data: {
                                    quantity: previousQty - reduceBy,
                                    inventory_history: [...existingHistory, historyEntry],
                                },
                            });
                        }
                    }
                    createdDocument = invoice;
                    createdDocumentType = 'Invoice';
                    documentNumber = invoice.invoiceNumber || null;
                    break;
                }
                case 'purchase_order': {
                    if (!payload.vendorId && !payload.billTo) {
                        throw new Error('Cannot create purchase order: vendor not found. Please add the vendor first.');
                    }
                    if (!payload.items || payload.items.length === 0) {
                        throw new Error('Cannot create purchase order: at least one item is required.');
                    }
                    const billTo = (payload.billTo || payload.vendorId || userId);
                    const billFrom = (payload.billFrom || userId);
                    const poData = {
                        ...payload,
                        billTo,
                        billFrom,
                        userId,
                    };
                    const po = await tx.purchaseOrder.create({ data: poData });
                    createdDocument = po;
                    createdDocumentType = 'PurchaseOrder';
                    documentNumber = po.purchaseOrderId || null;
                    break;
                }
                case 'quotation': {
                    const billTo = (payload.billTo || payload.customerId || userId);
                    const billFrom = (payload.billFrom || userId);
                    const quotationData = {
                        ...payload,
                        billTo,
                        billFrom,
                        userId,
                    };
                    const quotation = await tx.quotation.create({ data: quotationData });
                    createdDocument = quotation;
                    createdDocumentType = 'Quotation';
                    documentNumber = quotation.quotationId || null;
                    break;
                }
                case 'expense': {
                    const expenseData = {
                        ...payload,
                        userId,
                    };
                    const expense = await tx.expense.create({ data: expenseData });
                    createdDocument = expense;
                    createdDocumentType = 'Expense';
                    documentNumber = expense.expenseId || null;
                    break;
                }
                default:
                    throw new Error(`Unsupported document type: ${documentType}`);
            }
            const existingExtracted = (promptLog.extractedData ?? {});
            await tx.aIPromptLog.update({
                where: { id: promptLog.id },
                data: {
                    status: 'confirmed',
                    createdDocumentId: createdDocument.id,
                    createdDocumentType,
                    extractedData: {
                        ...existingExtracted,
                        finalPayload: payload,
                    },
                },
            });
            return { createdDocument, createdDocumentType, documentNumber };
        });
        res.status(201).json({
            success: true,
            message: `${result.createdDocumentType} created successfully via AI`,
            data: {
                documentType: result.createdDocumentType,
                documentId: result.createdDocument.id,
                documentNumber: result.documentNumber,
                promptId: promptLog.promptId,
            },
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        const msg = errorMessage(err);
        if (msg.startsWith('Cannot create invoice') ||
            msg.startsWith('Cannot create purchase order') ||
            msg.startsWith('Unsupported document type')) {
            res.status(400).json({ success: false, message: msg });
            return;
        }
        console.error('AI confirm error:', err);
        res.status(500).json({
            success: false,
            message: 'Error creating document from AI data',
            error: msg,
        });
    }
}
async function getAIHistory(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { page = '1', limit = '20', status, documentType, } = req.query;
        const pageNum = Number(page) || 1;
        const limitNum = Number(limit) || 20;
        const skip = (pageNum - 1) * limitNum;
        const where = { userId, isDeleted: false };
        if (status)
            where.status = status;
        if (documentType)
            where.documentType = documentType;
        const [total, logs] = await Promise.all([
            prisma_1.prisma.aIPromptLog.count({ where }),
            prisma_1.prisma.aIPromptLog.findMany({
                where,
                select: {
                    id: true,
                    promptId: true,
                    prompt: true,
                    documentType: true,
                    status: true,
                    createdDocumentType: true,
                    createdDocumentId: true,
                    processingTimeMs: true,
                    createdAt: true,
                },
                orderBy: { createdAt: 'desc' },
                skip,
                take: limitNum,
            }),
        ]);
        res.status(200).json({
            success: true,
            message: 'AI history fetched successfully',
            data: {
                logs,
                pagination: {
                    total,
                    page: pageNum,
                    limit: limitNum,
                    totalPages: Math.ceil(total / limitNum),
                },
            },
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('AI history error:', err);
        res.status(500).json({
            success: false,
            message: 'Error fetching AI history',
            error: errorMessage(err),
        });
    }
}
async function getAIPromptDetail(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const log = await prisma_1.prisma.aIPromptLog.findFirst({ where: { id, userId } });
        if (!log) {
            res.status(404).json({ success: false, message: 'AI prompt log not found' });
            return;
        }
        res.status(200).json({
            success: true,
            message: 'AI prompt detail fetched successfully',
            data: log,
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('AI prompt detail error:', err);
        res.status(500).json({
            success: false,
            message: 'Error fetching AI prompt detail',
            error: errorMessage(err),
        });
    }
}
async function getAIConfig(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const config = await getOrCreateConfig(userId);
        res.status(200).json({
            success: true,
            message: 'AI configuration fetched successfully',
            data: config,
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('AI config error:', err);
        res.status(500).json({
            success: false,
            message: 'Error fetching AI configuration',
            error: errorMessage(err),
        });
    }
}
async function updateAIConfig(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const updates = req.body;
        const filtered = {};
        if (updates.aiEnabled !== undefined)
            filtered.aiEnabled = Boolean(updates.aiEnabled);
        if (updates.defaultCurrency !== undefined)
            filtered.defaultCurrency = String(updates.defaultCurrency);
        if (updates.defaultTaxType !== undefined) {
            filtered.defaultTaxType = updates.defaultTaxType;
        }
        if (updates.autoApplyTax !== undefined)
            filtered.autoApplyTax = Boolean(updates.autoApplyTax);
        if (updates.defaultPaymentTermsDays !== undefined) {
            filtered.defaultPaymentTermsDays = Number(updates.defaultPaymentTermsDays);
        }
        if (updates.maxPromptsPerDay !== undefined) {
            filtered.maxPromptsPerDay = Number(updates.maxPromptsPerDay);
        }
        if (updates.enabledModules && typeof updates.enabledModules === 'object') {
            const em = updates.enabledModules;
            if (em.invoice !== undefined)
                filtered.enabledModulesInvoice = Boolean(em.invoice);
            if (em.purchase_order !== undefined)
                filtered.enabledModulesPurchaseOrder = Boolean(em.purchase_order);
            if (em.quotation !== undefined)
                filtered.enabledModulesQuotation = Boolean(em.quotation);
            if (em.expense !== undefined)
                filtered.enabledModulesExpense = Boolean(em.expense);
        }
        const createPayload = { userId };
        if (filtered.aiEnabled !== undefined)
            createPayload.aiEnabled = filtered.aiEnabled;
        if (filtered.defaultCurrency !== undefined)
            createPayload.defaultCurrency = filtered.defaultCurrency;
        if (filtered.defaultTaxType !== undefined)
            createPayload.defaultTaxType = filtered.defaultTaxType;
        if (filtered.autoApplyTax !== undefined)
            createPayload.autoApplyTax = filtered.autoApplyTax;
        if (filtered.defaultPaymentTermsDays !== undefined)
            createPayload.defaultPaymentTermsDays = filtered.defaultPaymentTermsDays;
        if (filtered.maxPromptsPerDay !== undefined)
            createPayload.maxPromptsPerDay = filtered.maxPromptsPerDay;
        if (filtered.enabledModulesInvoice !== undefined)
            createPayload.enabledModulesInvoice = filtered.enabledModulesInvoice;
        if (filtered.enabledModulesPurchaseOrder !== undefined)
            createPayload.enabledModulesPurchaseOrder = filtered.enabledModulesPurchaseOrder;
        if (filtered.enabledModulesQuotation !== undefined)
            createPayload.enabledModulesQuotation = filtered.enabledModulesQuotation;
        if (filtered.enabledModulesExpense !== undefined)
            createPayload.enabledModulesExpense = filtered.enabledModulesExpense;
        const config = await prisma_1.prisma.aIConfiguration.upsert({
            where: { userId },
            create: createPayload,
            update: filtered,
        });
        res.status(200).json({
            success: true,
            message: 'AI configuration updated successfully',
            data: config,
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('AI config update error:', err);
        res.status(500).json({
            success: false,
            message: 'Error updating AI configuration',
            error: errorMessage(err),
        });
    }
}
async function deleteAIPromptLog(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const existing = await prisma_1.prisma.aIPromptLog.findFirst({ where: { id, userId } });
        if (!existing) {
            res.status(404).json({ success: false, message: 'AI prompt log not found' });
            return;
        }
        await prisma_1.prisma.aIPromptLog.update({ where: { id }, data: { isDeleted: true } });
        res.status(200).json({
            success: true,
            message: 'AI prompt log deleted successfully',
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('AI delete error:', err);
        res.status(500).json({
            success: false,
            message: 'Error deleting AI prompt log',
            error: errorMessage(err),
        });
    }
}
async function getAIStats(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const thisMonth = new Date(today.getFullYear(), today.getMonth(), 1);
        const [todayCount, monthCount, totalCount, byTypeRows, byStatusRows, recentLogs, config] = await Promise.all([
            prisma_1.prisma.aIPromptLog.count({ where: { userId, createdAt: { gte: today } } }),
            prisma_1.prisma.aIPromptLog.count({ where: { userId, createdAt: { gte: thisMonth } } }),
            prisma_1.prisma.aIPromptLog.count({ where: { userId } }),
            prisma_1.prisma.aIPromptLog.groupBy({
                by: ['documentType'],
                where: { userId },
                _count: { _all: true },
            }),
            prisma_1.prisma.aIPromptLog.groupBy({
                by: ['status'],
                where: { userId },
                _count: { _all: true },
            }),
            prisma_1.prisma.aIPromptLog.findMany({
                where: { userId, isDeleted: false },
                select: {
                    id: true,
                    promptId: true,
                    prompt: true,
                    documentType: true,
                    status: true,
                    createdAt: true,
                },
                orderBy: { createdAt: 'desc' },
                take: 5,
            }),
            prisma_1.prisma.aIConfiguration.findUnique({ where: { userId } }),
        ]);
        const byDocumentType = byTypeRows.reduce((acc, row) => {
            acc[row.documentType] = row._count._all;
            return acc;
        }, {});
        const byStatus = byStatusRows.reduce((acc, row) => {
            acc[row.status] = row._count._all;
            return acc;
        }, {});
        res.status(200).json({
            success: true,
            message: 'AI stats fetched successfully',
            data: {
                usage: {
                    today: todayCount,
                    dailyLimit: config?.maxPromptsPerDay || 100,
                    thisMonth: monthCount,
                    total: totalCount,
                },
                byDocumentType,
                byStatus,
                recentPrompts: recentLogs,
            },
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('AI stats error:', err);
        res.status(500).json({
            success: false,
            message: 'Error fetching AI stats',
            error: errorMessage(err),
        });
    }
}
async function getSuggestions(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { q = '', type = 'all' } = req.query;
        if (q.length < 2) {
            res.status(200).json({
                success: true,
                data: { customers: [], suppliers: [], products: [], expenseCategories: [] },
            });
            return;
        }
        const results = {};
        if (type === 'all' || type === 'customer') {
            results.customers = await prisma_1.prisma.customer.findMany({
                where: {
                    userId,
                    isDeleted: false,
                    name: { contains: q },
                },
                select: { id: true, name: true, email: true },
                take: 5,
            });
        }
        if (type === 'all' || type === 'supplier') {
            results.suppliers = await prisma_1.prisma.supplier.findMany({
                where: {
                    user_id: userId,
                    isDeleted: false,
                    supplier_name: { contains: q },
                },
                select: { id: true, supplier_name: true, supplier_email: true },
                take: 5,
            });
        }
        if (type === 'all' || type === 'product') {
            results.products = await prisma_1.prisma.product.findMany({
                where: {
                    status: true,
                    OR: [
                        { name: { contains: q } },
                        { code: { contains: q } },
                    ],
                },
                select: { id: true, name: true, code: true, selling_price: true, item_type: true },
                take: 8,
            });
        }
        if (type === 'all' || type === 'category') {
            results.expenseCategories = await prisma_1.prisma.expenseCategory.findMany({
                where: {
                    isDeleted: false,
                    status: true,
                    title: { contains: q },
                },
                select: { id: true, title: true },
                take: 5,
            });
        }
        res.status(200).json({ success: true, data: results });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('AI suggestions error:', err);
        res.status(500).json({ success: false, message: 'Error fetching suggestions' });
    }
}
async function processBatch(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { prompts } = req.body;
        if (!Array.isArray(prompts) || prompts.length === 0) {
            res.status(400).json({ success: false, message: 'prompts must be a non-empty array' });
            return;
        }
        if (prompts.length > 20) {
            res.status(400).json({ success: false, message: 'Maximum 20 prompts per batch' });
            return;
        }
        const aiConfig = await getOrCreateConfig(userId);
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const dailyCount = await prisma_1.prisma.aIPromptLog.count({
            where: { userId, createdAt: { gte: today } },
        });
        if (dailyCount + prompts.length > aiConfig.maxPromptsPerDay) {
            res.status(429).json({
                success: false,
                message: `Batch would exceed daily limit. Used: ${dailyCount}, Limit: ${aiConfig.maxPromptsPerDay}, Requested: ${prompts.length}`,
            });
            return;
        }
        const context = await loadContext(userId);
        const results = [];
        for (const promptText of prompts) {
            try {
                const aiResult = await processPrompt(promptText, context);
                if (aiResult.success && aiResult.result) {
                    const { documentType, data, confidence, summary } = aiResult.result;
                    const { resolved, matchDetails } = resolveEntities(data, documentType, context);
                    const formattedPayload = formatForController(documentType, resolved, { userId });
                    const promptLog = await prisma_1.prisma.aIPromptLog.create({
                        data: {
                            prompt: promptText,
                            documentType,
                            extractedData: {
                                raw: data,
                                resolved,
                                matchDetails,
                                formatted: formattedPayload,
                            },
                            status: 'processed',
                            userId,
                            processingTimeMs: aiResult.processingTimeMs || 0,
                            inputTokens: aiResult.tokensUsed?.inputTokens || 0,
                            outputTokens: aiResult.tokensUsed?.outputTokens || 0,
                        },
                    });
                    results.push({
                        success: true,
                        prompt: promptText,
                        promptLogId: promptLog.id,
                        promptId: promptLog.promptId,
                        documentType,
                        confidence,
                        summary,
                        preview: formattedPayload,
                    });
                }
                else {
                    results.push({
                        success: false,
                        prompt: promptText,
                        error: 'Failed to process',
                    });
                }
            }
            catch (batchErr) {
                results.push({
                    success: false,
                    prompt: promptText,
                    error: errorMessage(batchErr),
                });
            }
        }
        const successCount = results.filter((r) => r.success).length;
        res.status(200).json({
            success: true,
            message: `Batch processed: ${successCount}/${prompts.length} successful`,
            data: { results, total: prompts.length, successful: successCount },
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('AI batch error:', err);
        res.status(500).json({
            success: false,
            message: 'Error processing batch',
            error: errorMessage(err),
        });
    }
}
async function getInsights(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const financialData = await getFinancialData(userId);
        let narrative = null;
        if (req.query.withNarrative === 'true') {
            try {
                narrative = await generateInsightNarrative(financialData);
            }
            catch (aiErr) {
                console.error('Insight narrative generation failed:', errorMessage(aiErr));
                narrative = null;
            }
        }
        res.status(200).json({
            success: true,
            message: 'Financial insights fetched successfully',
            data: {
                ...financialData,
                narrative,
            },
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('AI insights error:', err);
        res.status(500).json({
            success: false,
            message: 'Error fetching insights',
            error: errorMessage(err),
        });
    }
}
async function startChatSession(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const session = await prisma_1.prisma.aIChatSession.create({
            data: { userId, messages: [] },
        });
        res.status(201).json({
            success: true,
            message: 'Chat session started',
            data: {
                sessionId: session.sessionId,
                id: session.id,
            },
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('Chat start error:', err);
        res.status(500).json({ success: false, message: 'Error starting chat session' });
    }
}
async function sendChatMessage(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { sessionId } = req.params;
        const { message } = req.body;
        if (!message || message.trim().length === 0) {
            res.status(400).json({ success: false, message: 'Message is required' });
            return;
        }
        const session = await prisma_1.prisma.aIChatSession.findFirst({
            where: { id: sessionId, userId, status: 'active' },
        });
        if (!session) {
            res.status(404).json({ success: false, message: 'Chat session not found or closed' });
            return;
        }
        const context = await loadContext(userId);
        const existingMessages = Array.isArray(session.messages)
            ? session.messages
            : [];
        const messageHistory = existingMessages.map((m) => ({ role: m.role, content: m.content }));
        const aiResponse = await processChatMessage(messageHistory, message.trim(), context);
        const updatedMessages = [
            ...existingMessages,
            { role: 'user', content: message.trim() },
            {
                role: 'assistant',
                content: aiResponse.message,
                extractedData: aiResponse.extractedData,
                isComplete: aiResponse.isComplete,
            },
        ];
        const updateData = {
            messages: updatedMessages,
        };
        if (aiResponse.documentType)
            updateData.documentType = aiResponse.documentType;
        if (aiResponse.extractedData) {
            updateData.currentExtractedData = aiResponse.extractedData;
        }
        await prisma_1.prisma.aIChatSession.update({
            where: { id: session.id },
            data: updateData,
        });
        let preview = null;
        let matchDetails = null;
        if (aiResponse.isComplete && aiResponse.extractedData) {
            const { resolved, matchDetails: md } = resolveEntities(aiResponse.extractedData, aiResponse.documentType, context);
            matchDetails = md;
            const docType = (aiResponse.documentType || session.documentType);
            const resolvedTyped = resolved;
            if (docType === 'invoice' || docType === 'quotation') {
                if (!resolvedTyped.customerId) {
                    res.status(200).json({
                        success: true,
                        data: {
                            message: `Customer "${resolvedTyped.customerName}" was not found in your database. Please add this customer first or choose an existing one.`,
                            documentType: docType,
                            isComplete: false,
                            missingFields: ['valid customer'],
                            confidence: 0.5,
                            summary: null,
                            preview: null,
                            matchDetails: null,
                            sessionId: session.sessionId,
                        },
                    });
                    return;
                }
            }
            if (docType === 'purchase_order') {
                if (!resolvedTyped.vendorId) {
                    res.status(200).json({
                        success: true,
                        data: {
                            message: `Vendor "${resolvedTyped.vendorName}" was not found in your database. Please add this vendor first or choose an existing one.`,
                            documentType: docType,
                            isComplete: false,
                            missingFields: ['valid vendor'],
                            confidence: 0.5,
                            summary: null,
                            preview: null,
                            matchDetails: null,
                            sessionId: session.sessionId,
                        },
                    });
                    return;
                }
            }
            preview = formatForController(docType, resolved, { userId });
        }
        res.status(200).json({
            success: true,
            data: {
                message: aiResponse.message,
                documentType: aiResponse.documentType || session.documentType,
                isComplete: aiResponse.isComplete,
                missingFields: aiResponse.missingFields || [],
                confidence: aiResponse.confidence || 0,
                summary: aiResponse.summary,
                preview,
                matchDetails,
                sessionId: session.sessionId,
            },
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('Chat message error:', err);
        res.status(500).json({
            success: false,
            message: 'Error processing chat message',
            error: errorMessage(err),
        });
    }
}
async function getChatSession(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { sessionId } = req.params;
        const session = await prisma_1.prisma.aIChatSession.findFirst({
            where: { id: sessionId, userId },
        });
        if (!session) {
            res.status(404).json({ success: false, message: 'Chat session not found' });
            return;
        }
        res.status(200).json({ success: true, data: session });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        res.status(500).json({ success: false, message: 'Error fetching chat session' });
    }
}
async function listChatSessions(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { page = '1', limit = '10' } = req.query;
        const pageNum = Number(page) || 1;
        const limitNum = Number(limit) || 10;
        const [total, sessions] = await Promise.all([
            prisma_1.prisma.aIChatSession.count({ where: { userId, isDeleted: false } }),
            prisma_1.prisma.aIChatSession.findMany({
                where: { userId, isDeleted: false },
                select: {
                    id: true,
                    sessionId: true,
                    documentType: true,
                    status: true,
                    messages: true,
                    createdAt: true,
                    updatedAt: true,
                },
                orderBy: { updatedAt: 'desc' },
                skip: (pageNum - 1) * limitNum,
                take: limitNum,
            }),
        ]);
        const formatted = sessions.map((s) => {
            const msgs = Array.isArray(s.messages) ? s.messages : [];
            return {
                id: s.id,
                sessionId: s.sessionId,
                documentType: s.documentType,
                status: s.status,
                messageCount: msgs.length,
                firstMessage: msgs.find((m) => m.role === 'user')?.content || '',
                createdAt: s.createdAt,
                updatedAt: s.updatedAt,
            };
        });
        res.status(200).json({
            success: true,
            data: {
                sessions: formatted,
                pagination: {
                    total,
                    page: pageNum,
                    limit: limitNum,
                    totalPages: Math.ceil(total / limitNum),
                },
            },
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        res.status(500).json({ success: false, message: 'Error listing chat sessions' });
    }
}
async function checkDuplicates(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { documentType, payload } = req.body;
        if (!documentType || !payload) {
            res.status(400).json({
                success: false,
                message: 'documentType and payload are required',
            });
            return;
        }
        const result = await checkDuplicatesService(documentType, payload, userId);
        res.status(200).json({
            success: true,
            message: result.hasDuplicates
                ? `Found ${result.duplicates.length} potential duplicate(s)`
                : 'No duplicates found',
            data: result,
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('Duplicate check error:', err);
        res.status(500).json({ success: false, message: 'Error checking duplicates' });
    }
}
async function getOverdueInvoices(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const invoices = await getOverdueInvoicesService(userId);
        res.status(200).json({
            success: true,
            message: `Found ${invoices.length} overdue invoice(s)`,
            data: invoices,
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('Overdue invoices error:', err);
        res.status(500).json({ success: false, message: 'Error fetching overdue invoices' });
    }
}
async function generateFollowup(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { invoiceId, tone = 'professional' } = req.body;
        if (!invoiceId) {
            res.status(400).json({ success: false, message: 'invoiceId is required' });
            return;
        }
        const invoice = await prisma_1.prisma.invoice.findFirst({
            where: { id: invoiceId, userId, isDeleted: false },
            include: {
                customer: { select: { id: true, name: true, email: true, phone: true } },
                billToCustomer: { select: { id: true, name: true, email: true, phone: true } },
                contact: {
                    select: {
                        id: true,
                        firstName: true,
                        lastName: true,
                        organisation: true,
                        email: true,
                        mobile: true,
                        telephone: true,
                        image: true,
                    },
                },
                billToContact: {
                    select: {
                        id: true,
                        firstName: true,
                        lastName: true,
                        organisation: true,
                        email: true,
                        mobile: true,
                        telephone: true,
                        image: true,
                    },
                },
            },
        });
        if (!invoice) {
            res.status(404).json({ success: false, message: 'Invoice not found' });
            return;
        }
        const daysOverdue = invoice.dueDate
            ? Math.floor((Date.now() - new Date(invoice.dueDate).getTime()) / (1000 * 60 * 60 * 24))
            : 0;
        const party = invoice.contact ?? invoice.billToContact ?? null;
        const legacy = invoice.customer ?? invoice.billToCustomer;
        const customerName = (party ? (0, contactIdentity_1.resolveDisplayName)(party) : '') || legacy?.name || 'Customer';
        const customerEmail = party?.email || legacy?.email || null;
        const invoiceData = {
            ...invoice,
            daysOverdue,
            customerName,
            customerEmail,
        };
        const company = await prisma_1.prisma.companySettings.findFirst();
        const email = await generateFollowupEmail(invoiceData, company?.companyName || 'Our Company', tone);
        res.status(200).json({
            success: true,
            message: 'Follow-up email generated',
            data: {
                email,
                invoice: {
                    id: invoice.id,
                    number: invoice.invoiceNumber,
                    amount: invoice.TotalAmount,
                    dueDate: invoice.dueDate,
                    daysOverdue,
                    customerName,
                    customerEmail,
                },
            },
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('Follow-up generation error:', err);
        res.status(500).json({ success: false, message: 'Error generating follow-up email' });
    }
}
async function sendFollowup(req, res) {
    try {
        const { to, subject, body, invoiceId: _invoiceId } = req.body;
        if (!to || !subject || !body) {
            res.status(400).json({
                success: false,
                message: 'to, subject, and body are required',
            });
            return;
        }
        await sendMail({
            to,
            subject,
            html: body,
        });
        res.status(200).json({
            success: true,
            message: `Follow-up email sent to ${to}`,
        });
    }
    catch (err) {
        console.error('Send follow-up error:', err);
        res.status(500).json({
            success: false,
            message: 'Error sending follow-up email',
            error: errorMessage(err),
        });
    }
}
async function createTemplate(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { name, prompt, documentType, category } = req.body;
        if (!name || !prompt) {
            res.status(400).json({
                success: false,
                message: 'name and prompt are required',
            });
            return;
        }
        const template = await prisma_1.prisma.aIPromptTemplate.create({
            data: {
                name,
                prompt,
                documentType: documentType || 'any',
                category: category || 'General',
                userId,
            },
        });
        res.status(201).json({
            success: true,
            message: 'Template created successfully',
            data: template,
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('Template create error:', err);
        res.status(500).json({ success: false, message: 'Error creating template' });
    }
}
async function getTemplates(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { documentType, search } = req.query;
        const where = { userId, isDeleted: false };
        if (documentType && documentType !== 'all') {
            where.documentType = documentType;
        }
        if (search) {
            where.name = { contains: search };
        }
        const templates = await prisma_1.prisma.aIPromptTemplate.findMany({
            where,
            orderBy: [{ usageCount: 'desc' }, { updatedAt: 'desc' }],
        });
        res.status(200).json({
            success: true,
            message: 'Templates fetched successfully',
            data: templates,
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        res.status(500).json({ success: false, message: 'Error fetching templates' });
    }
}
async function updateTemplate(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const { name, prompt, documentType, category } = req.body;
        const existing = await prisma_1.prisma.aIPromptTemplate.findFirst({ where: { id, userId } });
        if (!existing) {
            res.status(404).json({ success: false, message: 'Template not found' });
            return;
        }
        const data = {};
        if (name !== undefined)
            data.name = name;
        if (prompt !== undefined)
            data.prompt = prompt;
        if (documentType !== undefined)
            data.documentType = documentType;
        if (category !== undefined)
            data.category = category;
        const template = await prisma_1.prisma.aIPromptTemplate.update({ where: { id }, data });
        res.status(200).json({
            success: true,
            message: 'Template updated successfully',
            data: template,
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        res.status(500).json({ success: false, message: 'Error updating template' });
    }
}
async function deleteTemplate(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const existing = await prisma_1.prisma.aIPromptTemplate.findFirst({ where: { id, userId } });
        if (!existing) {
            res.status(404).json({ success: false, message: 'Template not found' });
            return;
        }
        await prisma_1.prisma.aIPromptTemplate.update({ where: { id }, data: { isDeleted: true } });
        res.status(200).json({ success: true, message: 'Template deleted successfully' });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        res.status(500).json({ success: false, message: 'Error deleting template' });
    }
}
async function useTemplate(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const existing = await prisma_1.prisma.aIPromptTemplate.findFirst({ where: { id, userId } });
        if (!existing) {
            res.status(404).json({ success: false, message: 'Template not found' });
            return;
        }
        const template = await prisma_1.prisma.aIPromptTemplate.update({
            where: { id },
            data: { usageCount: { increment: 1 } },
        });
        res.status(200).json({
            success: true,
            data: { prompt: template.prompt, name: template.name },
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        res.status(500).json({ success: false, message: 'Error using template' });
    }
}
module.exports = {
    processAIPrompt,
    confirmAIDocument,
    getAIHistory,
    getAIPromptDetail,
    getAIConfig,
    updateAIConfig,
    deleteAIPromptLog,
    getAIStats,
    getSuggestions,
    processBatch,
    getInsights,
    startChatSession,
    sendChatMessage,
    getChatSession,
    listChatSessions,
    checkDuplicates,
    getOverdueInvoices,
    generateFollowup,
    sendFollowup,
    createTemplate,
    getTemplates,
    updateTemplate,
    deleteTemplate,
    useTemplate,
};
module.exports.processAIPrompt = processAIPrompt;
module.exports.confirmAIDocument = confirmAIDocument;
module.exports.getAIHistory = getAIHistory;
module.exports.getAIPromptDetail = getAIPromptDetail;
module.exports.getAIConfig = getAIConfig;
module.exports.updateAIConfig = updateAIConfig;
module.exports.deleteAIPromptLog = deleteAIPromptLog;
module.exports.getAIStats = getAIStats;
module.exports.getSuggestions = getSuggestions;
module.exports.processBatch = processBatch;
module.exports.getInsights = getInsights;
module.exports.startChatSession = startChatSession;
module.exports.sendChatMessage = sendChatMessage;
module.exports.getChatSession = getChatSession;
module.exports.listChatSessions = listChatSessions;
module.exports.checkDuplicates = checkDuplicates;
module.exports.getOverdueInvoices = getOverdueInvoices;
module.exports.generateFollowup = generateFollowup;
module.exports.sendFollowup = sendFollowup;
module.exports.createTemplate = createTemplate;
module.exports.getTemplates = getTemplates;
module.exports.updateTemplate = updateTemplate;
module.exports.deleteTemplate = deleteTemplate;
module.exports.useTemplate = useTemplate;
//# sourceMappingURL=aiController.js.map