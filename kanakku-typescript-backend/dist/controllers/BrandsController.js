"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createBrand = createBrand;
exports.getAllBrands = getAllBrands;
exports.getBrandById = getBrandById;
exports.updateBrand = updateBrand;
exports.deleteBrand = deleteBrand;
const prisma_1 = require("../lib/prisma");
const customFieldValues_1 = require("../lib/customFieldValues");
function withImageUrl(req, b) {
    return {
        ...b,
        brandImageUrl: b.brand_image
            ? `${req.protocol}://${req.get('host')}/uploads/${b.brand_image}`
            : null,
    };
}
async function createBrand(req, res) {
    try {
        const { brand_name, status } = req.body;
        const filesArray = req.files ?? [];
        const imageFile = req.file ?? filesArray.find((f) => f.fieldname === 'brand_image');
        const brand_image = imageFile ? imageFile.filename : null;
        const userId = req.user ?? 'system';
        const brand = await prisma_1.prisma.$transaction(async (tx) => {
            const created = await tx.brand.create({
                data: {
                    brand_name: brand_name,
                    brand_image,
                    status: typeof status === 'string' ? status === 'true' : (status ?? true),
                },
            });
            await (0, customFieldValues_1.insertCustomFieldValues)(tx, {
                module: 'brand',
                recordId: created.id,
                customFields: req.body.customFields,
                files: filesArray,
                userId,
            });
            return created;
        });
        res.status(201).json({ message: 'Brand created', data: withImageUrl(req, brand) });
    }
    catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
}
async function getAllBrands(req, res) {
    try {
        const page = Number(req.query.page ?? 1);
        const limit = Number(req.query.limit ?? 10);
        const search = (req.query.search ?? '').trim();
        const where = {};
        if (search) {
            where.brand_name = { contains: search };
        }
        const [total, brands] = await Promise.all([
            prisma_1.prisma.brand.count({ where }),
            prisma_1.prisma.brand.findMany({
                where,
                orderBy: { createdAt: 'desc' },
                skip: (page - 1) * limit,
                take: limit,
            }),
        ]);
        res.status(200).json({
            message: 'Brands fetched successfully',
            data: {
                brands: brands.map((b) => withImageUrl(req, b)),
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
            message: 'Error fetching brands',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function getBrandById(req, res) {
    try {
        const { id } = req.params;
        const brand = await prisma_1.prisma.brand.findUnique({ where: { id } });
        if (!brand) {
            res.status(404).json({ error: 'Brand not found' });
            return;
        }
        const customFields = await (0, customFieldValues_1.readCustomFieldValues)(prisma_1.prisma, {
            module: 'brand',
            recordId: id,
            moduleSlug: 'brands',
        });
        res.json({ ...withImageUrl(req, brand), customFields });
    }
    catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
}
async function updateBrand(req, res) {
    try {
        const { id } = req.params;
        const { brand_name, status } = req.body;
        const existing = await prisma_1.prisma.brand.findUnique({ where: { id } });
        if (!existing) {
            res.status(404).json({ error: 'Brand not found' });
            return;
        }
        const filesArray = req.files ?? [];
        const imageFile = req.file ?? filesArray.find((f) => f.fieldname === 'brand_image');
        const userId = req.user ?? 'system';
        const data = {};
        if (brand_name)
            data.brand_name = brand_name;
        if (status !== undefined) {
            data.status = typeof status === 'string' ? status === 'true' : status;
        }
        if (imageFile)
            data.brand_image = imageFile.filename;
        const brand = await prisma_1.prisma.$transaction(async (tx) => {
            const updated = await tx.brand.update({
                where: { id: existing.id },
                data,
            });
            await (0, customFieldValues_1.insertCustomFieldValues)(tx, {
                module: 'brand',
                recordId: updated.id,
                customFields: req.body.customFields,
                files: filesArray,
                userId,
            });
            return updated;
        });
        res.json({ message: 'Brand updated', data: withImageUrl(req, brand) });
    }
    catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
}
async function deleteBrand(req, res) {
    try {
        const { id } = req.params;
        const existing = await prisma_1.prisma.brand.findUnique({ where: { id } });
        if (!existing) {
            res.status(404).json({ error: 'Brand not found' });
            return;
        }
        await prisma_1.prisma.brand.delete({ where: { id: existing.id } });
        res.json({ message: 'Brand deleted' });
    }
    catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
}
module.exports = {
    createBrand,
    getAllBrands,
    getBrandById,
    updateBrand,
    deleteBrand,
};
module.exports.createBrand = createBrand;
module.exports.getAllBrands = getAllBrands;
module.exports.getBrandById = getBrandById;
module.exports.updateBrand = updateBrand;
module.exports.deleteBrand = deleteBrand;
//# sourceMappingURL=BrandsController.js.map