"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.list = list;
exports.getById = getById;
exports.create = create;
exports.update = update;
exports.remove = remove;
exports.seedDefaults = seedDefaults;
const prisma_1 = require("../lib/prisma");
const tenantScope_1 = require("../lib/tenantScope");
const defaultChartOfAccounts_1 = require("../lib/defaultChartOfAccounts");
const ACCOUNT_TYPES = ['ASSET', 'LIABILITY', 'EQUITY', 'INCOME', 'EXPENSE'];
async function list(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const accountType = req.query.accountType;
        const where = { userId, isDeleted: false };
        if (accountType && ACCOUNT_TYPES.includes(accountType)) {
            where.accountType = accountType;
        }
        const rows = await prisma_1.prisma.account.findMany({
            where,
            orderBy: { code: 'asc' },
            include: { parent: { select: { id: true, code: true, name: true } } },
        });
        res.json({
            success: true,
            data: {
                accounts: rows.map((r) => ({
                    id: r.id,
                    code: r.code,
                    name: r.name,
                    accountType: r.accountType,
                    parentId: r.parentId,
                    parent: r.parent,
                    description: r.description,
                })),
            },
        });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('account list error:', err);
        res.status(500).json({ success: false, message: 'Failed to list accounts' });
    }
}
async function getById(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const row = await prisma_1.prisma.account.findFirst({
            where: { id, userId, isDeleted: false },
            include: { parent: true, children: true },
        });
        if (!row) {
            res.status(404).json({ success: false, message: 'Account not found' });
            return;
        }
        res.json({ success: true, data: { account: { ...row } } });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('account getById error:', err);
        res.status(500).json({ success: false, message: 'Failed to load account' });
    }
}
async function create(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const body = req.body;
        if (!body.code || !body.name || !body.accountType) {
            res.status(400).json({ success: false, message: 'code + name + accountType required' });
            return;
        }
        if (!ACCOUNT_TYPES.includes(body.accountType)) {
            res.status(400).json({ success: false, message: 'Invalid accountType' });
            return;
        }
        const existing = await prisma_1.prisma.account.findUnique({ where: { userId_code: { userId, code: body.code } } });
        if (existing) {
            res.status(400).json({ success: false, message: 'Account code already in use' });
            return;
        }
        const created = await prisma_1.prisma.account.create({
            data: {
                userId,
                code: body.code,
                name: body.name,
                accountType: body.accountType,
                parentId: body.parentId || null,
                description: body.description ?? null,
            },
        });
        res.status(201).json({ success: true, message: 'Account created', data: { account: { ...created } } });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('account create error:', err);
        res.status(500).json({ success: false, message: 'Failed to create account' });
    }
}
async function update(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const body = req.body;
        const existing = await prisma_1.prisma.account.findFirst({ where: { id, userId, isDeleted: false } });
        if (!existing) {
            res.status(404).json({ success: false, message: 'Account not found' });
            return;
        }
        const data = {};
        if (body.name !== undefined)
            data.name = body.name;
        if (body.accountType !== undefined && ACCOUNT_TYPES.includes(body.accountType)) {
            data.accountType = body.accountType;
        }
        if (body.parentId !== undefined) {
            data.parent = body.parentId ? { connect: { id: body.parentId } } : { disconnect: true };
        }
        if (body.description !== undefined)
            data.description = body.description;
        const updated = await prisma_1.prisma.account.update({ where: { id }, data });
        res.json({ success: true, message: 'Account updated', data: { account: { ...updated } } });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('account update error:', err);
        res.status(500).json({ success: false, message: 'Failed to update account' });
    }
}
async function remove(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const existing = await prisma_1.prisma.account.findFirst({ where: { id, userId, isDeleted: false } });
        if (!existing) {
            res.status(404).json({ success: false, message: 'Account not found' });
            return;
        }
        await prisma_1.prisma.account.update({ where: { id }, data: { isDeleted: true } });
        res.json({ success: true, message: 'Account deleted' });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('account remove error:', err);
        res.status(500).json({ success: false, message: 'Failed to delete account' });
    }
}
async function seedDefaults(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const result = await (0, defaultChartOfAccounts_1.seedDefaultChart)(prisma_1.prisma, userId);
        res.status(201).json({ success: true, message: `Seeded ${result.created} accounts (${result.skipped} skipped)`, data: result });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('account seedDefaults error:', err);
        res.status(500).json({ success: false, message: 'Failed to seed default chart' });
    }
}
const handlers = { list, getById, create, update, remove, seedDefaults };
module.exports = handlers;
module.exports.default = handlers;
//# sourceMappingURL=accountController.js.map