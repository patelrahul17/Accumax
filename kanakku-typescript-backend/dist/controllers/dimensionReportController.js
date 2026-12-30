"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.listCostCenters = listCostCenters;
exports.createCostCenter = createCostCenter;
exports.updateCostCenter = updateCostCenter;
exports.deleteCostCenter = deleteCostCenter;
exports.listProjects = listProjects;
exports.getProject = getProject;
exports.createProject = createProject;
exports.updateProject = updateProject;
exports.deleteProject = deleteProject;
exports.pnlByCostCenter = pnlByCostCenter;
exports.pnlByProject = pnlByProject;
const client_1 = require("@prisma/client");
const prisma_1 = require("../lib/prisma");
const tenantScope_1 = require("../lib/tenantScope");
function handleUnauthorized(res, err) {
    if (err instanceof tenantScope_1.UnauthorizedError) {
        res.status(err.status).json({ success: false, message: err.message });
        return true;
    }
    return false;
}
function parseDate(value) {
    if (!value)
        return undefined;
    const d = new Date(String(value));
    return Number.isNaN(d.getTime()) ? undefined : d;
}
async function listCostCenters(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const items = await prisma_1.prisma.costCenter.findMany({
            where: { userId },
            orderBy: { code: 'asc' },
        });
        res.json({ success: true, data: items });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('listCostCenters error:', err);
        res.status(500).json({ success: false, message: 'Failed to list cost centers' });
    }
}
async function createCostCenter(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { code, name, isActive } = req.body;
        if (!code || !name) {
            res.status(400).json({ success: false, message: 'code and name are required' });
            return;
        }
        const item = await prisma_1.prisma.costCenter.create({
            data: { userId, code, name, isActive: isActive ?? true },
        });
        res.status(201).json({ success: true, data: item });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        if (err instanceof client_1.Prisma.PrismaClientKnownRequestError &&
            err.code === 'P2002') {
            res.status(409).json({ success: false, message: 'A cost center with that code already exists' });
            return;
        }
        console.error('createCostCenter error:', err);
        res.status(500).json({ success: false, message: 'Failed to create cost center' });
    }
}
async function updateCostCenter(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const id = String(req.params.id);
        const existing = await prisma_1.prisma.costCenter.findFirst({ where: { id, userId } });
        if (!existing) {
            res.status(404).json({ success: false, message: 'Cost center not found' });
            return;
        }
        const { code, name, isActive } = req.body;
        const item = await prisma_1.prisma.costCenter.update({
            where: { id },
            data: {
                ...(code != null && { code }),
                ...(name != null && { name }),
                ...(isActive != null && { isActive }),
            },
        });
        res.json({ success: true, data: item });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        if (err instanceof client_1.Prisma.PrismaClientKnownRequestError &&
            err.code === 'P2002') {
            res.status(409).json({ success: false, message: 'A cost center with that code already exists' });
            return;
        }
        console.error('updateCostCenter error:', err);
        res.status(500).json({ success: false, message: 'Failed to update cost center' });
    }
}
async function deleteCostCenter(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const id = String(req.params.id);
        const existing = await prisma_1.prisma.costCenter.findFirst({ where: { id, userId } });
        if (!existing) {
            res.status(404).json({ success: false, message: 'Cost center not found' });
            return;
        }
        await prisma_1.prisma.costCenter.delete({ where: { id } });
        res.json({ success: true, message: 'Cost center deleted' });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('deleteCostCenter error:', err);
        res.status(500).json({ success: false, message: 'Failed to delete cost center' });
    }
}
async function listProjects(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const items = await prisma_1.prisma.project.findMany({
            where: { userId },
            orderBy: { code: 'asc' },
        });
        res.json({ success: true, data: items });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('listProjects error:', err);
        res.status(500).json({ success: false, message: 'Failed to list projects' });
    }
}
async function getProject(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const id = String(req.params.id);
        const project = await prisma_1.prisma.project.findFirst({
            where: { id, userId },
            select: {
                id: true,
                code: true,
                name: true,
                description: true,
                status: true,
                billingRate: true,
                startDate: true,
                endDate: true,
                contactId: true,
            },
        });
        if (!project) {
            res.status(404).json({ success: false, message: 'Project not found' });
            return;
        }
        res.json({ success: true, data: project });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('getProject error:', err);
        res.status(500).json({ success: false, message: 'Failed to get project' });
    }
}
async function createProject(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { code, name, description, status } = req.body;
        if (!code || !name) {
            res.status(400).json({ success: false, message: 'code and name are required' });
            return;
        }
        const item = await prisma_1.prisma.project.create({
            data: { userId, code, name, description: description ?? null, status: status ?? 'active' },
        });
        res.status(201).json({ success: true, data: item });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        if (err instanceof client_1.Prisma.PrismaClientKnownRequestError &&
            err.code === 'P2002') {
            res.status(409).json({ success: false, message: 'A project with that code already exists' });
            return;
        }
        console.error('createProject error:', err);
        res.status(500).json({ success: false, message: 'Failed to create project' });
    }
}
async function updateProject(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const id = String(req.params.id);
        const existing = await prisma_1.prisma.project.findFirst({ where: { id, userId } });
        if (!existing) {
            res.status(404).json({ success: false, message: 'Project not found' });
            return;
        }
        const { code, name, description, status } = req.body;
        const item = await prisma_1.prisma.project.update({
            where: { id },
            data: {
                ...(code != null && { code }),
                ...(name != null && { name }),
                ...(description !== undefined && { description }),
                ...(status != null && { status }),
            },
        });
        res.json({ success: true, data: item });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        if (err instanceof client_1.Prisma.PrismaClientKnownRequestError &&
            err.code === 'P2002') {
            res.status(409).json({ success: false, message: 'A project with that code already exists' });
            return;
        }
        console.error('updateProject error:', err);
        res.status(500).json({ success: false, message: 'Failed to update project' });
    }
}
async function deleteProject(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const id = String(req.params.id);
        const existing = await prisma_1.prisma.project.findFirst({ where: { id, userId } });
        if (!existing) {
            res.status(404).json({ success: false, message: 'Project not found' });
            return;
        }
        await prisma_1.prisma.project.delete({ where: { id } });
        res.json({ success: true, message: 'Project deleted' });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('deleteProject error:', err);
        res.status(500).json({ success: false, message: 'Failed to delete project' });
    }
}
async function pnlForDimension(userId, dimField, dimId, from, to) {
    const accounts = await prisma_1.prisma.account.findMany({
        where: { userId, isDeleted: false, accountType: { in: ['INCOME', 'EXPENSE'] } },
        select: {
            accountType: true,
            journalLines: {
                where: {
                    ...(dimId ? { [dimField]: dimId } : { [dimField]: null }),
                    journalEntry: {
                        userId,
                        isDeleted: false,
                        entryDate: { gte: from, lte: to },
                    },
                },
                select: { baseDebit: true, baseCredit: true },
            },
        },
    });
    let revenue = new client_1.Prisma.Decimal(0);
    let expenses = new client_1.Prisma.Decimal(0);
    for (const a of accounts) {
        const sumDebit = a.journalLines.reduce((s, l) => s.plus(l.baseDebit), new client_1.Prisma.Decimal(0));
        const sumCredit = a.journalLines.reduce((s, l) => s.plus(l.baseCredit), new client_1.Prisma.Decimal(0));
        if (a.accountType === 'INCOME') {
            revenue = revenue.plus(sumCredit.minus(sumDebit));
        }
        else {
            expenses = expenses.plus(sumDebit.minus(sumCredit));
        }
    }
    const net = revenue.minus(expenses);
    return { revenue: revenue.toFixed(4), expenses: expenses.toFixed(4), net: net.toFixed(4) };
}
async function pnlByCostCenter(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const toDateRaw = parseDate(req.query.to);
        const toDate = toDateRaw ?? new Date();
        toDate.setHours(23, 59, 59, 999);
        const fromDateRaw = parseDate(req.query.from);
        const fromDate = fromDateRaw ?? new Date(toDate.getFullYear(), 0, 1);
        fromDate.setHours(0, 0, 0, 0);
        const filterCostCenterId = req.query.costCenterId;
        if (filterCostCenterId) {
            const cc = await prisma_1.prisma.costCenter.findFirst({ where: { id: filterCostCenterId, userId } });
            if (!cc) {
                res.status(404).json({ success: false, message: 'Cost center not found' });
                return;
            }
            const pnl = await pnlForDimension(userId, 'costCenterId', filterCostCenterId, fromDate, toDate);
            res.json({ success: true, data: { period: { from: fromDate, to: toDate }, costCenter: { id: cc.id, code: cc.code, name: cc.name }, ...pnl } });
            return;
        }
        const costCenters = await prisma_1.prisma.costCenter.findMany({
            where: { userId },
            orderBy: { code: 'asc' },
        });
        const rows = await Promise.all(costCenters.map(async (cc) => {
            const pnl = await pnlForDimension(userId, 'costCenterId', cc.id, fromDate, toDate);
            return { id: cc.id, code: cc.code, name: cc.name, ...pnl };
        }));
        res.json({ success: true, data: { period: { from: fromDate, to: toDate }, rows } });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('pnlByCostCenter error:', err);
        res.status(500).json({ success: false, message: 'Failed to compute P&L by cost center' });
    }
}
async function pnlByProject(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const toDateRaw = parseDate(req.query.to);
        const toDate = toDateRaw ?? new Date();
        toDate.setHours(23, 59, 59, 999);
        const fromDateRaw = parseDate(req.query.from);
        const fromDate = fromDateRaw ?? new Date(toDate.getFullYear(), 0, 1);
        fromDate.setHours(0, 0, 0, 0);
        const filterProjectId = req.query.projectId;
        if (filterProjectId) {
            const project = await prisma_1.prisma.project.findFirst({ where: { id: filterProjectId, userId } });
            if (!project) {
                res.status(404).json({ success: false, message: 'Project not found' });
                return;
            }
            const pnl = await pnlForDimension(userId, 'projectId', filterProjectId, fromDate, toDate);
            res.json({ success: true, data: { period: { from: fromDate, to: toDate }, project: { id: project.id, code: project.code, name: project.name, status: project.status }, ...pnl } });
            return;
        }
        const projects = await prisma_1.prisma.project.findMany({
            where: { userId },
            orderBy: { code: 'asc' },
        });
        const rows = await Promise.all(projects.map(async (project) => {
            const pnl = await pnlForDimension(userId, 'projectId', project.id, fromDate, toDate);
            return { id: project.id, code: project.code, name: project.name, status: project.status, ...pnl };
        }));
        res.json({ success: true, data: { period: { from: fromDate, to: toDate }, rows } });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('pnlByProject error:', err);
        res.status(500).json({ success: false, message: 'Failed to compute P&L by project' });
    }
}
//# sourceMappingURL=dimensionReportController.js.map