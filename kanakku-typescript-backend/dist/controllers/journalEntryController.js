"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.buildManualJeBaseLines = buildManualJeBaseLines;
exports.resolveManualJeRate = resolveManualJeRate;
exports.list = list;
exports.getById = getById;
exports.create = create;
exports.remove = remove;
const client_1 = require("@prisma/client");
const prisma_1 = require("../lib/prisma");
const tenantScope_1 = require("../lib/tenantScope");
function buildManualJeBaseLines(lines, exchangeRate) {
    return lines.map((l) => ({
        ...l,
        baseDebit: new client_1.Prisma.Decimal(Number(l.debit ?? 0)).times(exchangeRate),
        baseCredit: new client_1.Prisma.Decimal(Number(l.credit ?? 0)).times(exchangeRate),
    }));
}
function resolveManualJeRate(raw) {
    return raw != null && raw !== '' && !Number.isNaN(Number(raw)) && Number(raw) > 0
        ? new client_1.Prisma.Decimal(Number(raw))
        : new client_1.Prisma.Decimal(1);
}
async function generateEntryNumber() {
    const last = await prisma_1.prisma.journalEntry.findFirst({
        where: { entryNumber: { not: null } },
        orderBy: { createdAt: 'desc' },
        select: { entryNumber: true },
    });
    let lastNum = 0;
    if (last?.entryNumber) {
        const m = last.entryNumber.match(/\d+$/);
        if (m)
            lastNum = parseInt(m[0], 10);
    }
    return `JE-${String(lastNum + 1).padStart(6, '0')}`;
}
async function list(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const page = Math.max(1, parseInt(req.query.page ?? '1', 10));
        const limit = Math.min(100, Math.max(1, parseInt(req.query.limit ?? '20', 10)));
        const where = { userId, isDeleted: false };
        const from = req.query.from;
        const to = req.query.to;
        const accountId = req.query.accountId;
        if (accountId) {
            where.lines = { some: { accountId } };
        }
        if (from || to) {
            where.entryDate = {
                ...(from ? { gte: new Date(from) } : {}),
                ...(to ? { lte: new Date(to) } : {}),
            };
        }
        const [rows, total] = await Promise.all([
            prisma_1.prisma.journalEntry.findMany({
                where,
                include: {
                    lines: { include: { account: { select: { id: true, code: true, name: true } } } },
                },
                orderBy: { entryDate: 'desc' },
                skip: (page - 1) * limit,
                take: limit,
            }),
            prisma_1.prisma.journalEntry.count({ where }),
        ]);
        res.json({
            success: true,
            data: {
                journalEntries: rows.map((e) => ({
                    id: e.id,
                    entryNumber: e.entryNumber,
                    entryDate: e.entryDate,
                    description: e.description,
                    reference: e.reference,
                    totalDebit: e.lines.reduce((s, l) => s + Number(l.debit ?? 0), 0),
                    totalCredit: e.lines.reduce((s, l) => s + Number(l.credit ?? 0), 0),
                    lineCount: e.lines.length,
                })),
                pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
            },
        });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('journalEntry list error:', err);
        res.status(500).json({ success: false, message: 'Failed to list journal entries' });
    }
}
async function getById(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const row = await prisma_1.prisma.journalEntry.findFirst({
            where: { id, userId, isDeleted: false },
            include: { lines: { include: { account: { select: { id: true, code: true, name: true, accountType: true } } } } },
        });
        if (!row) {
            res.status(404).json({ success: false, message: 'Journal entry not found' });
            return;
        }
        res.json({ success: true, data: { journalEntry: { ...row } } });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('journalEntry getById error:', err);
        res.status(500).json({ success: false, message: 'Failed to load journal entry' });
    }
}
async function create(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const body = req.body;
        const exchangeRate = resolveManualJeRate(body.exchangeRate);
        const isForeign = typeof body.currencyCode === 'string' &&
            body.currencyCode.trim().length === 3 &&
            body.currencyCode.trim().toUpperCase() !== 'BASE';
        const currencyCode = isForeign ? body.currencyCode.trim().toUpperCase() : null;
        if (!Array.isArray(body.lines) || body.lines.length < 2) {
            res.status(400).json({ success: false, message: 'At least 2 lines required' });
            return;
        }
        const totalDebit = body.lines.reduce((s, l) => s + Number(l.debit ?? 0), 0);
        const totalCredit = body.lines.reduce((s, l) => s + Number(l.credit ?? 0), 0);
        if (Math.abs(totalDebit - totalCredit) > 0.01) {
            res.status(400).json({ success: false, message: `Debits (${totalDebit}) must equal credits (${totalCredit})` });
            return;
        }
        const rate = exchangeRate;
        const baseLines = buildManualJeBaseLines(body.lines, rate);
        const baseDebitTotal = baseLines.reduce((s, l) => s.add(l.baseDebit), new client_1.Prisma.Decimal(0));
        const baseCreditTotal = baseLines.reduce((s, l) => s.add(l.baseCredit), new client_1.Prisma.Decimal(0));
        if (!baseDebitTotal.equals(baseCreditTotal)) {
            res.status(400).json({
                success: false,
                message: `Base-currency debits (${baseDebitTotal.toFixed(4)}) must equal base credits (${baseCreditTotal.toFixed(4)})`,
            });
            return;
        }
        const accountIds = body.lines.map((l) => l.accountId);
        const accounts = await prisma_1.prisma.account.findMany({ where: { id: { in: accountIds }, userId, isDeleted: false } });
        if (accounts.length !== new Set(accountIds).size) {
            res.status(400).json({ success: false, message: 'One or more accounts not found' });
            return;
        }
        const entryNumber = await generateEntryNumber();
        const created = await prisma_1.prisma.journalEntry.create({
            data: {
                userId,
                entryNumber,
                entryDate: body.entryDate ? new Date(body.entryDate) : new Date(),
                description: body.description ?? null,
                reference: body.reference ?? null,
                lines: {
                    create: baseLines.map((l) => ({
                        accountId: l.accountId,
                        debit: new client_1.Prisma.Decimal(Number(l.debit ?? 0)),
                        credit: new client_1.Prisma.Decimal(Number(l.credit ?? 0)),
                        baseDebit: l.baseDebit,
                        baseCredit: l.baseCredit,
                        currencyCode,
                        exchangeRate: rate,
                        description: l.description ?? null,
                    })),
                },
            },
            include: { lines: true },
        });
        res.status(201).json({ success: true, message: 'Journal entry created', data: { journalEntry: { ...created } } });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('journalEntry create error:', err);
        res.status(500).json({ success: false, message: 'Failed to create journal entry' });
    }
}
async function remove(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const existing = await prisma_1.prisma.journalEntry.findFirst({ where: { id, userId, isDeleted: false } });
        if (!existing) {
            res.status(404).json({ success: false, message: 'Journal entry not found' });
            return;
        }
        await prisma_1.prisma.journalEntry.update({ where: { id }, data: { isDeleted: true } });
        res.json({ success: true, message: 'Journal entry deleted' });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('journalEntry remove error:', err);
        res.status(500).json({ success: false, message: 'Failed to delete journal entry' });
    }
}
const handlers = { list, getById, create, remove };
module.exports = handlers;
module.exports.default = handlers;
module.exports.buildManualJeBaseLines = buildManualJeBaseLines;
module.exports.resolveManualJeRate = resolveManualJeRate;
//# sourceMappingURL=journalEntryController.js.map