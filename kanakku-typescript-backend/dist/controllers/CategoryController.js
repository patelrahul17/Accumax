"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createCategory = createCategory;
exports.getAllCategories = getAllCategories;
exports.getCategoryById = getCategoryById;
exports.updateCategory = updateCategory;
exports.deleteCategory = deleteCategory;
const prisma_1 = require("../lib/prisma");
const customFieldValues_1 = require("../lib/customFieldValues");
function withImageUrl(req, c) {
    return {
        ...c,
        categoryImageUrl: c.category_image
            ? `${req.protocol}://${req.get('host')}/uploads/${c.category_image}`
            : null,
    };
}
async function createCategory(req, res) {
    try {
        const { category_name, slug, status } = req.body;
        const filesArray = req.files ?? [];
        const imageFile = req.file ?? filesArray.find((f) => f.fieldname === 'category_image');
        const category_image = imageFile ? imageFile.filename : null;
        const userId = req.user ?? 'system';
        const category = await prisma_1.prisma.$transaction(async (tx) => {
            const created = await tx.category.create({
                data: {
                    category_name: category_name,
                    slug: slug,
                    category_image,
                    status: typeof status === 'string' ? status === 'true' : (status ?? true),
                },
            });
            await (0, customFieldValues_1.insertCustomFieldValues)(tx, {
                module: 'category',
                recordId: created.id,
                customFields: req.body.customFields,
                files: filesArray,
                userId,
            });
            return created;
        });
        res.status(201).json({ message: 'Category created', data: withImageUrl(req, category) });
    }
    catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
}
async function getAllCategories(req, res) {
    try {
        const page = Number(req.query.page ?? 1);
        const limit = Number(req.query.limit ?? 10);
        const search = (req.query.search ?? '').trim();
        const where = {};
        if (search) {
            where.category_name = { contains: search };
        }
        const [total, categories] = await Promise.all([
            prisma_1.prisma.category.count({ where }),
            prisma_1.prisma.category.findMany({
                where,
                orderBy: { createdAt: 'desc' },
                skip: (page - 1) * limit,
                take: limit,
            }),
        ]);
        res.status(200).json({
            message: 'Categories fetched successfully',
            data: {
                categories: categories.map((c) => withImageUrl(req, c)),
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
        res.status(500).json({
            message: 'Error fetching categories',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function getCategoryById(req, res) {
    try {
        const { id } = req.params;
        const category = await prisma_1.prisma.category.findUnique({ where: { id } });
        if (!category) {
            res.status(404).json({ error: 'Category not found' });
            return;
        }
        const customFields = await (0, customFieldValues_1.readCustomFieldValues)(prisma_1.prisma, {
            module: 'category',
            recordId: id,
            moduleSlug: 'categories',
        });
        res.json({ ...withImageUrl(req, category), customFields });
    }
    catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
}
async function updateCategory(req, res) {
    try {
        const { id } = req.params;
        const { category_name, slug, status } = req.body;
        const existing = await prisma_1.prisma.category.findUnique({ where: { id } });
        if (!existing) {
            res.status(404).json({ error: 'Category not found' });
            return;
        }
        const filesArray = req.files ?? [];
        const imageFile = req.file ?? filesArray.find((f) => f.fieldname === 'category_image');
        const userId = req.user ?? 'system';
        const data = {};
        if (category_name)
            data.category_name = category_name;
        if (slug)
            data.slug = slug;
        if (status !== undefined) {
            data.status = typeof status === 'string' ? status === 'true' : status;
        }
        if (imageFile)
            data.category_image = imageFile.filename;
        const category = await prisma_1.prisma.$transaction(async (tx) => {
            const updated = await tx.category.update({
                where: { id: existing.id },
                data,
            });
            await (0, customFieldValues_1.insertCustomFieldValues)(tx, {
                module: 'category',
                recordId: updated.id,
                customFields: req.body.customFields,
                files: filesArray,
                userId,
            });
            return updated;
        });
        res.json({ message: 'Category updated', data: withImageUrl(req, category) });
    }
    catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
}
async function deleteCategory(req, res) {
    try {
        const { id } = req.params;
        const existing = await prisma_1.prisma.category.findUnique({ where: { id } });
        if (!existing) {
            res.status(404).json({ error: 'Category not found' });
            return;
        }
        await prisma_1.prisma.category.delete({ where: { id: existing.id } });
        res.json({ message: 'Category deleted' });
    }
    catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
}
module.exports = {
    createCategory,
    getAllCategories,
    getCategoryById,
    updateCategory,
    deleteCategory,
};
module.exports.createCategory = createCategory;
module.exports.getAllCategories = getAllCategories;
module.exports.getCategoryById = getCategoryById;
module.exports.updateCategory = updateCategory;
module.exports.deleteCategory = deleteCategory;
//# sourceMappingURL=CategoryController.js.map