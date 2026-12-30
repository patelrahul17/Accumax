"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.list = list;
exports.create = create;
exports.update = update;
exports.updateStatus = updateStatus;
exports.remove = remove;
const prisma_1 = require("../lib/prisma");
const tenantScope_1 = require("../lib/tenantScope");
const prismaError_1 = require("../middleware/prismaError");
function handleUnauthorized(res, err) {
    if (err instanceof tenantScope_1.UnauthorizedError) {
        res.status(err.status).json({ success: false, message: err.message });
        return true;
    }
    return false;
}
async function list(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { page = '1', limit = '10', appliesTo, search = '', } = req.query;
        const pageN = Math.max(1, Number(page));
        const limitN = Math.max(1, Number(limit));
        const skip = (pageN - 1) * limitN;
        const where = {
            userId,
            isDeleted: false,
        };
        if (appliesTo) {
            where.appliesTo = appliesTo;
        }
        if (search.trim()) {
            where.OR = [
                { name: { contains: search.trim() } },
                { code: { contains: search.trim() } },
            ];
        }
        const [total, categories] = await Promise.all([
            prisma_1.prisma.transactionCategory.count({ where }),
            prisma_1.prisma.transactionCategory.findMany({
                where,
                include: {
                    account: { select: { id: true, code: true, name: true } },
                    defaultTaxRate: { select: { id: true, name: true, rate: true } },
                },
                orderBy: { createdAt: 'desc' },
                skip,
                take: limitN,
            }),
        ]);
        res.status(200).json({
            success: true,
            message: 'Transaction categories fetched successfully',
            data: {
                categories,
                pagination: {
                    total,
                    page: pageN,
                    limit: limitN,
                    totalPages: Math.ceil(total / limitN),
                },
            },
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('Error listing transaction categories:', err);
        (0, prismaError_1.sendPrismaError)(res, err);
    }
}
async function create(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { code, name, group, appliesTo, accountId, defaultTaxRateId, taxApplicable = true, status = true, } = req.body;
        const account = await prisma_1.prisma.account.findFirst({
            where: { id: accountId, userId, isDeleted: false },
        });
        if (!account) {
            res.status(400).json({
                success: false,
                message: 'accountId does not belong to this user or does not exist',
            });
            return;
        }
        const category = await prisma_1.prisma.transactionCategory.create({
            data: {
                userId,
                code: code ?? '',
                name,
                group,
                appliesTo,
                accountId,
                defaultTaxRateId: defaultTaxRateId ?? null,
                taxApplicable,
                status,
                isDeleted: false,
            },
            include: {
                account: { select: { id: true, code: true, name: true } },
                defaultTaxRate: { select: { id: true, name: true, rate: true } },
            },
        });
        res.status(201).json({
            success: true,
            message: 'Transaction category created successfully',
            data: category,
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('Error creating transaction category:', err);
        (0, prismaError_1.sendPrismaError)(res, err);
    }
}
async function update(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const existing = await prisma_1.prisma.transactionCategory.findFirst({
            where: { id, userId, isDeleted: false },
        });
        if (!existing) {
            res.status(404).json({ success: false, message: 'Transaction category not found' });
            return;
        }
        const { code, name, group, appliesTo, accountId, defaultTaxRateId, taxApplicable, status, } = req.body;
        if (accountId !== undefined) {
            const account = await prisma_1.prisma.account.findFirst({
                where: { id: accountId, userId, isDeleted: false },
            });
            if (!account) {
                res.status(400).json({
                    success: false,
                    message: 'accountId does not belong to this user or does not exist',
                });
                return;
            }
        }
        const data = {};
        if (code !== undefined)
            data.code = code;
        if (name !== undefined)
            data.name = name;
        if (group !== undefined)
            data.group = group;
        if (appliesTo !== undefined)
            data.appliesTo = appliesTo;
        if (accountId !== undefined)
            data.account = { connect: { id: accountId } };
        if (defaultTaxRateId !== undefined) {
            data.defaultTaxRate = defaultTaxRateId
                ? { connect: { id: defaultTaxRateId } }
                : { disconnect: true };
        }
        if (taxApplicable !== undefined)
            data.taxApplicable = taxApplicable;
        if (status !== undefined)
            data.status = status;
        const updated = await prisma_1.prisma.transactionCategory.update({
            where: { id },
            data,
            include: {
                account: { select: { id: true, code: true, name: true } },
                defaultTaxRate: { select: { id: true, name: true, rate: true } },
            },
        });
        res.status(200).json({
            success: true,
            message: 'Transaction category updated successfully',
            data: updated,
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('Error updating transaction category:', err);
        (0, prismaError_1.sendPrismaError)(res, err);
    }
}
async function updateStatus(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const { status } = req.body;
        if (typeof status !== 'boolean') {
            res.status(400).json({ success: false, message: 'status must be a boolean' });
            return;
        }
        const existing = await prisma_1.prisma.transactionCategory.findFirst({
            where: { id, userId, isDeleted: false },
        });
        if (!existing) {
            res.status(404).json({ success: false, message: 'Transaction category not found' });
            return;
        }
        const updated = await prisma_1.prisma.transactionCategory.update({
            where: { id },
            data: { status },
            select: { id: true, status: true },
        });
        res.status(200).json({
            success: true,
            message: 'Transaction category status updated successfully',
            data: updated,
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('Error updating transaction category status:', err);
        (0, prismaError_1.sendPrismaError)(res, err);
    }
}
async function remove(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const existing = await prisma_1.prisma.transactionCategory.findFirst({
            where: { id, userId, isDeleted: false },
        });
        if (!existing) {
            res.status(404).json({ success: false, message: 'Transaction category not found' });
            return;
        }
        const inUseCount = await prisma_1.prisma.bankTransaction.count({
            where: { categoryId: id, isDeleted: false },
        });
        if (inUseCount > 0) {
            res.status(409).json({
                success: false,
                message: 'Category is in use; disable it instead.',
            });
            return;
        }
        await prisma_1.prisma.transactionCategory.update({
            where: { id },
            data: { isDeleted: true },
        });
        res.status(200).json({
            success: true,
            message: 'Transaction category deleted successfully',
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('Error deleting transaction category:', err);
        (0, prismaError_1.sendPrismaError)(res, err);
    }
}
module.exports = { list, create, update, updateStatus, remove };
module.exports.list = list;
module.exports.create = create;
module.exports.update = update;
module.exports.updateStatus = updateStatus;
module.exports.remove = remove;
//# sourceMappingURL=transactionCategoryController.js.map