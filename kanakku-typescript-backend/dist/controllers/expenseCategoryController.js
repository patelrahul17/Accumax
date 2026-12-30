"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createExpenseCategory = createExpenseCategory;
exports.getAllExpenseCategories = getAllExpenseCategories;
exports.listExpenseCategories = listExpenseCategories;
exports.getExpenseCategoryById = getExpenseCategoryById;
exports.updateExpenseCategory = updateExpenseCategory;
exports.deleteExpenseCategory = deleteExpenseCategory;
const prisma_1 = require("../lib/prisma");
async function createExpenseCategory(req, res) {
    try {
        const { title, description, status = true } = req.body;
        const category = await prisma_1.prisma.expenseCategory.create({
            data: {
                title: title,
                description: description ?? null,
                status,
            },
        });
        res.status(201).json({
            success: true,
            message: 'Expense Category created successfully',
            data: {
                id: category.id,
                title: category.title,
                description: category.description,
                status: category.status,
                createdAt: category.createdAt,
            },
        });
    }
    catch (err) {
        console.error('Error creating expense category:', err);
        res.status(500).json({
            success: false,
            message: 'Error creating expense category',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function getAllExpenseCategories(req, res) {
    try {
        const page = Number(req.query.page ?? 1);
        const limit = Number(req.query.limit ?? 10);
        const search = (req.query.search ?? '').trim();
        const status = req.query.status;
        const where = { isDeleted: false };
        if (search) {
            where.title = { contains: search };
        }
        if (status !== undefined) {
            where.status = status === 'true';
        }
        const [total, categories] = await Promise.all([
            prisma_1.prisma.expenseCategory.count({ where }),
            prisma_1.prisma.expenseCategory.findMany({
                where,
                orderBy: { createdAt: 'desc' },
                skip: (page - 1) * limit,
                take: limit,
            }),
        ]);
        const formatted = categories.map((cat) => ({
            id: cat.id,
            title: cat.title,
            description: cat.description,
            status: cat.status,
            createdAt: cat.createdAt,
            updatedAt: cat.updatedAt,
        }));
        res.status(200).json({
            success: true,
            message: 'Expense Categories fetched successfully',
            data: {
                categories: formatted,
                pagination: {
                    total,
                    page,
                    limit,
                    totalPages: Math.ceil(total / limit),
                },
            },
        });
    }
    catch (err) {
        console.error('Error fetching categories:', err);
        res.status(500).json({
            success: false,
            message: 'Error fetching categories',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function listExpenseCategories(req, res) {
    try {
        const search = (req.query.search ?? '').trim();
        const limit = 10;
        const where = { isDeleted: false };
        if (search) {
            where.title = { contains: search };
        }
        const categories = await prisma_1.prisma.expenseCategory.findMany({
            where,
            orderBy: { createdAt: 'desc' },
            take: limit,
        });
        const formatted = categories.map((cat) => ({
            id: cat.id,
            title: cat.title,
            description: cat.description,
            status: cat.status,
            createdAt: cat.createdAt,
            updatedAt: cat.updatedAt,
        }));
        res.status(200).json({
            success: true,
            message: 'Expense Categories fetched successfully',
            data: formatted,
        });
    }
    catch (err) {
        console.error('Error fetching categories:', err);
        res.status(500).json({
            success: false,
            message: 'Error fetching categories',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function getExpenseCategoryById(req, res) {
    try {
        const { id } = req.params;
        const category = await prisma_1.prisma.expenseCategory.findFirst({
            where: { id, isDeleted: false },
        });
        if (!category) {
            res.status(404).json({ success: false, message: 'Expense Category not found' });
            return;
        }
        res.status(200).json({
            success: true,
            data: category,
        });
    }
    catch (err) {
        console.error('Error fetching expense category:', err);
        res.status(500).json({
            success: false,
            message: 'Error fetching expense category',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function updateExpenseCategory(req, res) {
    try {
        const { id } = req.params;
        const { title, description, status } = req.body;
        const existing = await prisma_1.prisma.expenseCategory.findFirst({
            where: { id, isDeleted: false },
        });
        if (!existing) {
            res.status(404).json({ success: false, message: 'Expense Category not found' });
            return;
        }
        const data = {
            title,
            status,
            description,
        };
        const category = await prisma_1.prisma.expenseCategory.update({
            where: { id: existing.id },
            data,
        });
        res.status(200).json({
            success: true,
            message: 'Expense Category updated successfully',
            data: category,
        });
    }
    catch (err) {
        console.error('Error updating expense category:', err);
        res.status(500).json({
            success: false,
            message: 'Error updating expense category',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function deleteExpenseCategory(req, res) {
    try {
        const { id } = req.params;
        const existing = await prisma_1.prisma.expenseCategory.findFirst({
            where: { id, isDeleted: false },
        });
        if (!existing) {
            res.status(404).json({ success: false, message: 'Expense Category not found' });
            return;
        }
        await prisma_1.prisma.expenseCategory.update({
            where: { id: existing.id },
            data: { isDeleted: true },
        });
        res.status(200).json({
            success: true,
            message: 'Expense Category deleted successfully',
        });
    }
    catch (err) {
        console.error('Error deleting expense category:', err);
        res.status(500).json({
            success: false,
            message: 'Error deleting expense category',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
module.exports = {
    createExpenseCategory,
    getAllExpenseCategories,
    listExpenseCategories,
    getExpenseCategoryById,
    updateExpenseCategory,
    deleteExpenseCategory,
};
module.exports.createExpenseCategory = createExpenseCategory;
module.exports.getAllExpenseCategories = getAllExpenseCategories;
module.exports.listExpenseCategories = listExpenseCategories;
module.exports.getExpenseCategoryById = getExpenseCategoryById;
module.exports.updateExpenseCategory = updateExpenseCategory;
module.exports.deleteExpenseCategory = deleteExpenseCategory;
//# sourceMappingURL=expenseCategoryController.js.map