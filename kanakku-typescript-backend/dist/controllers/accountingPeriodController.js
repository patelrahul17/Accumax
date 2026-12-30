"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.list = list;
exports.create = create;
exports.update = update;
exports.lock = lock;
exports.unlock = unlock;
exports.remove = remove;
const prisma_1 = require("../lib/prisma");
const tenantScope_1 = require("../lib/tenantScope");
async function list(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const rows = await prisma_1.prisma.accountingPeriod.findMany({
            where: { userId },
            orderBy: { startDate: 'desc' },
        });
        res.json({
            success: true,
            data: {
                accountingPeriods: rows.map((r) => ({ ...r })),
            },
        });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('accountingPeriod list error:', err);
        res.status(500).json({ success: false, message: 'Failed to list periods' });
    }
}
async function create(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const body = req.body;
        if (!body.name || !body.startDate || !body.endDate) {
            res.status(400).json({ success: false, message: 'name + startDate + endDate required' });
            return;
        }
        const created = await prisma_1.prisma.accountingPeriod.create({
            data: {
                userId,
                name: body.name,
                startDate: new Date(body.startDate),
                endDate: new Date(body.endDate),
                notes: body.notes ?? null,
            },
        });
        res.status(201).json({ success: true, message: 'Period created', data: { accountingPeriod: { ...created } } });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('accountingPeriod create error:', err);
        res.status(500).json({ success: false, message: 'Failed to create period' });
    }
}
async function update(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const body = req.body;
        const existing = await prisma_1.prisma.accountingPeriod.findFirst({ where: { id, userId } });
        if (!existing) {
            res.status(404).json({ success: false, message: 'Period not found' });
            return;
        }
        if (existing.isLocked) {
            res.status(400).json({ success: false, message: 'Cannot edit a locked period' });
            return;
        }
        const data = {};
        if (body.name !== undefined)
            data.name = body.name;
        if (body.startDate !== undefined)
            data.startDate = new Date(body.startDate);
        if (body.endDate !== undefined)
            data.endDate = new Date(body.endDate);
        if (body.notes !== undefined)
            data.notes = body.notes;
        const updated = await prisma_1.prisma.accountingPeriod.update({ where: { id }, data });
        res.json({ success: true, message: 'Period updated', data: { accountingPeriod: { ...updated } } });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('accountingPeriod update error:', err);
        res.status(500).json({ success: false, message: 'Failed to update period' });
    }
}
async function lock(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const existing = await prisma_1.prisma.accountingPeriod.findFirst({ where: { id, userId } });
        if (!existing) {
            res.status(404).json({ success: false, message: 'Period not found' });
            return;
        }
        if (existing.isLocked) {
            res.status(400).json({ success: false, message: 'Already locked' });
            return;
        }
        const updated = await prisma_1.prisma.accountingPeriod.update({
            where: { id },
            data: { isLocked: true, lockedAt: new Date(), lockedBy: userId },
        });
        res.json({ success: true, message: 'Period locked', data: { accountingPeriod: { ...updated } } });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('accountingPeriod lock error:', err);
        res.status(500).json({ success: false, message: 'Failed to lock period' });
    }
}
async function unlock(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const existing = await prisma_1.prisma.accountingPeriod.findFirst({ where: { id, userId } });
        if (!existing) {
            res.status(404).json({ success: false, message: 'Period not found' });
            return;
        }
        const updated = await prisma_1.prisma.accountingPeriod.update({
            where: { id },
            data: { isLocked: false, lockedAt: null, lockedBy: null },
        });
        res.json({ success: true, message: 'Period unlocked', data: { accountingPeriod: { ...updated } } });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('accountingPeriod unlock error:', err);
        res.status(500).json({ success: false, message: 'Failed to unlock period' });
    }
}
async function remove(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const existing = await prisma_1.prisma.accountingPeriod.findFirst({ where: { id, userId } });
        if (!existing) {
            res.status(404).json({ success: false, message: 'Period not found' });
            return;
        }
        if (existing.isLocked) {
            res.status(400).json({ success: false, message: 'Cannot delete a locked period; unlock first' });
            return;
        }
        await prisma_1.prisma.accountingPeriod.delete({ where: { id } });
        res.json({ success: true, message: 'Period deleted' });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('accountingPeriod remove error:', err);
        res.status(500).json({ success: false, message: 'Failed to delete period' });
    }
}
const handlers = { list, create, update, lock, unlock, remove };
module.exports = handlers;
module.exports.default = handlers;
//# sourceMappingURL=accountingPeriodController.js.map