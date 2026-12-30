"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createProduct = createProduct;
exports.getAllProducts = getAllProducts;
exports.getProductById = getProductById;
exports.updateProduct = updateProduct;
exports.deleteProduct = deleteProduct;
exports.getAllProductCategories = getAllProductCategories;
exports.getAllProductBrands = getAllProductBrands;
exports.getAllUnits = getAllUnits;
exports.getAllTaxGroups = getAllTaxGroups;
exports.listCostLayers = listCostLayers;
const prisma_1 = require("../lib/prisma");
const tenantScope_1 = require("../lib/tenantScope");
const customFieldValues_1 = require("../lib/customFieldValues");
async function resolveDefaultCurrencyCode() {
    const defaultCurrency = await prisma_1.prisma.currency.findFirst({
        where: { isDefault: true, isDeleted: false },
        select: { code: true },
    });
    return defaultCurrency?.code ?? null;
}
function extractProductFiles(req) {
    const filesArray = req.files ?? [];
    const mainFile = filesArray.find((f) => f.fieldname === 'product_image');
    const product_image = mainFile ? `/uploads/products/${mainFile.filename}` : null;
    const gallery_images = filesArray
        .filter((f) => f.fieldname === 'gallery_images')
        .map((f) => `/uploads/products/${f.filename}`);
    return { filesArray, product_image, gallery_images };
}
function uploadPath(file) {
    return file ? `/uploads/products/${file.filename}` : null;
}
function formatProductResponse(product, productImage, galleryImages) {
    const taxRates = product.taxGroup?.tax_rates ?? [];
    const totalTaxRate = taxRates.reduce((sum, t) => sum + Number(t.rate ?? 0), 0);
    const sellingPrice = Number(product.selling_price);
    const purchasePrice = Number(product.purchase_price);
    return {
        id: product.id,
        item_type: product.item_type,
        name: product.name,
        code: product.code,
        model_no: product.model_no,
        mobile_no: product.mobile_no,
        price_per_100_pcs: product.price_per_100_pcs === null
            ? null
            : Number(product.price_per_100_pcs),
        category: product.category
            ? { id: product.category.id, name: product.category.category_name }
            : null,
        brand: product.brand
            ? { id: product.brand.id, name: product.brand.brand_name }
            : null,
        unit: product.unit
            ? { id: product.unit.id, name: product.unit.short_name }
            : null,
        prices: {
            selling: sellingPrice,
            purchase: purchasePrice,
            selling_with_tax: sellingPrice + (sellingPrice * totalTaxRate) / 100,
            purchase_with_tax: purchasePrice + (purchasePrice * totalTaxRate) / 100,
        },
        discount: {
            type: product.discount_type,
            value: Number(product.discount_value),
        },
        tax: {
            group_id: product.taxGroup?.id,
            group_name: product.taxGroup?.tax_name,
            total_rate: totalTaxRate,
            components: taxRates.map((t) => ({
                rate_id: t.id,
                name: t.name,
                rate: Number(t.rate),
                status: t.isActive,
            })),
        },
        barcode: product.barcode,
        stock: {
            enable_inventory: product.enable_inventory,
            quantity: product.stock,
            alert_quantity: product.alert_quantity,
        },
        description: product.description,
        images: {
            main: productImage,
            gallery: galleryImages,
        },
        status: product.status,
        currencyCode: product.currencyCode ?? null,
        createdAt: product.createdAt,
        updatedAt: product.updatedAt,
    };
}
async function createProduct(req, res) {
    try {
        const { filesArray, product_image, gallery_images } = extractProductFiles(req);
        const body = req.body;
        const itemType = body.item_type;
        const isService = itemType === 'Service';
        const rawValuationMethod = body.valuationMethod;
        if (rawValuationMethod !== undefined && rawValuationMethod !== 'WAC' && rawValuationMethod !== 'FIFO') {
            res.status(400).json({ message: 'Invalid valuationMethod. Must be WAC or FIFO.' });
            return;
        }
        const productCurrencyCode = (typeof body.currencyCode === 'string' && body.currencyCode ? body.currencyCode : null) ??
            (await resolveDefaultCurrencyCode());
        const userId = (0, tenantScope_1.requireActingUserId)(req);
        const created = await prisma_1.prisma.$transaction(async (tx) => {
            const newProduct = await tx.product.create({
                data: {
                    item_type: itemType,
                    name: body.name,
                    code: body.code,
                    model_no: body.model_no || null,
                    mobile_no: body.mobile_no || null,
                    price_per_100_pcs: body.price_per_100_pcs !== undefined &&
                        body.price_per_100_pcs !== null &&
                        body.price_per_100_pcs.trim() !== ''
                        ? Number(body.price_per_100_pcs)
                        : null,
                    categoryId: body.category,
                    brandId: body.brand,
                    unitId: body.unit,
                    selling_price: Number(body.selling_price ?? 0),
                    purchase_price: Number(body.purchase_price ?? 0),
                    discount_type: body.discount_type ?? '',
                    discount_value: Number(body.discount_value ?? 0),
                    taxGroupId: body.tax,
                    barcode: body.barcode,
                    alert_quantity: isService ? 0 : Number(body.alert_quantity ?? 0),
                    description: body.description ?? '',
                    product_image: product_image ?? '',
                    gallery_images: gallery_images,
                    enable_inventory: isService
                        ? false
                        : body.enable_inventory === 'true' || body.enable_inventory === '1',
                    stock: isService ? 0 : Number(body.stock ?? 0),
                    status: body.status !== 'false',
                    ...(rawValuationMethod ? { valuationMethod: rawValuationMethod } : {}),
                    ...(productCurrencyCode ? { currencyCode: productCurrencyCode } : {}),
                },
            });
            if (newProduct.enable_inventory && req.user) {
                await tx.inventory.create({
                    data: {
                        productId: newProduct.id,
                        quantity: newProduct.stock,
                        userId: (0, tenantScope_1.requireUserId)(req),
                        inventory_history: [
                            {
                                unitId: newProduct.unitId,
                                quantity: newProduct.stock,
                                type: 'stock_in',
                                adjustment: newProduct.stock,
                                notes: 'Initial stock entry',
                                createdBy: userId,
                                createdAt: new Date().toISOString(),
                                updatedAt: new Date().toISOString(),
                            },
                        ],
                    },
                });
            }
            await (0, customFieldValues_1.insertCustomFieldValues)(tx, {
                module: 'product',
                recordId: newProduct.id,
                customFields: req.body.customFields,
                files: filesArray,
                userId,
            });
            return newProduct;
        });
        const populated = await prisma_1.prisma.product.findUnique({
            where: { id: created.id },
            include: {
                category: { select: { id: true, category_name: true } },
                brand: { select: { id: true, brand_name: true } },
                unit: { select: { id: true, unit_name: true, short_name: true } },
                taxGroup: {
                    include: {
                        tax_rates: { select: { id: true, name: true, rate: true, isActive: true } },
                    },
                },
            },
        });
        res.status(201).json({
            message: 'Product created successfully',
            data: populated
                ? formatProductResponse(populated, product_image, gallery_images)
                : null,
        });
    }
    catch (err) {
        console.error('Product creation error:', err);
        res.status(500).json({
            message: 'Server error',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function getAllProducts(req, res) {
    try {
        const page = Number(req.query.page ?? 1);
        const limit = Number(req.query.limit ?? 10);
        const search = (req.query.search ?? '').trim();
        const where = {};
        const itemTypeFilter = req.query.item_type;
        if (itemTypeFilter === 'Product' || itemTypeFilter === 'Service') {
            where.item_type = itemTypeFilter;
        }
        if (search) {
            where.OR = [
                { name: { contains: search } },
                { code: { contains: search } },
                { description: { contains: search } },
                { barcode: { contains: search } },
                { brand: { brand_name: { contains: search } } },
                { category: { category_name: { contains: search } } },
            ];
        }
        const tenantId = (0, tenantScope_1.requireUserId)(req);
        const [total, products] = await Promise.all([
            prisma_1.prisma.product.count({ where }),
            prisma_1.prisma.product.findMany({
                where,
                include: {
                    category: { select: { id: true, category_name: true } },
                    brand: { select: { id: true, brand_name: true } },
                    unit: { select: { id: true, unit_name: true, short_name: true } },
                    taxGroup: { select: { id: true, tax_name: true } },
                },
                orderBy: { createdAt: 'desc' },
                skip: (page - 1) * limit,
                take: limit,
            }),
        ]);
        const productIds = products.map((p) => p.id);
        const inventoryRows = await prisma_1.prisma['inventory'].findMany({
            where: { productId: { in: productIds }, userId: tenantId },
            select: { productId: true, quantity: true },
        });
        const inventoryByProductId = new Map(inventoryRows.map((r) => [r.productId, r.quantity]));
        const productsWithLiveStock = products.map((p) => ({
            ...p,
            stock: inventoryByProductId.has(p.id) ? inventoryByProductId.get(p.id) : p.stock,
            alert_quantity: p.alert_quantity,
        }));
        res.status(200).json({
            success: true,
            message: 'Products fetched successfully',
            data: {
                products: productsWithLiveStock,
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
        console.error('Error fetching products:', err);
        res.status(500).json({
            success: false,
            message: 'Server error',
            error: process.env.NODE_ENV === 'development'
                ? err instanceof Error
                    ? err.message
                    : String(err)
                : 'Internal server error',
        });
    }
}
async function getProductById(req, res) {
    try {
        const { id } = req.params;
        const tenantId = (0, tenantScope_1.requireUserId)(req);
        const [product, inventoryRow] = await Promise.all([
            prisma_1.prisma.product.findUnique({
                where: { id },
                include: {
                    category: true,
                    brand: true,
                    unit: true,
                    taxGroup: {
                        include: { tax_rates: true },
                    },
                },
            }),
            prisma_1.prisma['inventory'].findFirst({
                where: { productId: id, userId: tenantId },
                select: { quantity: true },
            }),
        ]);
        if (!product) {
            res.status(404).json({ message: 'Product not found' });
            return;
        }
        const customFields = await (0, customFieldValues_1.readCustomFieldValues)(prisma_1.prisma, {
            module: 'product',
            recordId: id,
            moduleSlug: 'product-services',
        });
        const liveStock = inventoryRow?.quantity ?? 0;
        res.status(200).json({
            ...product,
            stock: liveStock,
            customFields,
        });
    }
    catch (err) {
        res.status(500).json({
            message: 'Server error',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function updateProduct(req, res) {
    try {
        const { id } = req.params;
        const existing = await prisma_1.prisma.product.findUnique({ where: { id } });
        if (!existing) {
            res.status(404).json({ message: 'Product not found' });
            return;
        }
        const { filesArray, product_image: newMainImage, gallery_images: newGalleryPaths } = extractProductFiles(req);
        const body = req.body;
        let newProductImagePath = existing.product_image;
        if (newMainImage)
            newProductImagePath = newMainImage;
        let galleryImages = Array.isArray(existing.gallery_images)
            ? existing.gallery_images
            : [];
        if (newGalleryPaths.length > 0) {
            galleryImages = [...galleryImages, ...newGalleryPaths];
        }
        const imagesToRemove = body.images_to_remove;
        const toRemoveList = Array.isArray(imagesToRemove)
            ? imagesToRemove
            : typeof imagesToRemove === 'string'
                ? [imagesToRemove]
                : [];
        if (toRemoveList.length > 0) {
            galleryImages = galleryImages.filter((p) => !toRemoveList.includes(p));
        }
        const data = {
            product_image: newProductImagePath,
            gallery_images: galleryImages,
        };
        const setIfPresent = (key, target, transform) => {
            if (body[key] !== undefined) {
                data[target] = transform ? transform(body[key]) : body[key];
            }
        };
        setIfPresent('name', 'name');
        setIfPresent('code', 'code');
        setIfPresent('model_no', 'model_no', (v) => v || null);
        setIfPresent('mobile_no', 'mobile_no', (v) => v || null);
        setIfPresent('price_per_100_pcs', 'price_per_100_pcs', (v) => v === '' || v === null ? null : Number(v));
        setIfPresent('selling_price', 'selling_price', (v) => Number(v));
        setIfPresent('purchase_price', 'purchase_price', (v) => Number(v));
        setIfPresent('discount_type', 'discount_type');
        setIfPresent('discount_value', 'discount_value', (v) => Number(v));
        setIfPresent('barcode', 'barcode');
        setIfPresent('description', 'description');
        const incomingType = body.item_type ?? existing.item_type;
        const isService = incomingType === 'Service';
        if (isService) {
            data.item_type = 'Service';
            data.alert_quantity = 0;
            data.stock = 0;
            data.enable_inventory = false;
        }
        else {
            setIfPresent('item_type', 'item_type');
            setIfPresent('alert_quantity', 'alert_quantity', (v) => Number(v));
            setIfPresent('stock', 'stock', (v) => Number(v));
            if (body.enable_inventory !== undefined) {
                data.enable_inventory =
                    body.enable_inventory === 'true' || body.enable_inventory === true || body.enable_inventory === '1';
            }
        }
        if (body.status !== undefined) {
            data.status = body.status !== 'false' && body.status !== false;
        }
        if (body.valuationMethod !== undefined) {
            const vm = body.valuationMethod;
            if (vm !== 'WAC' && vm !== 'FIFO') {
                res.status(400).json({ message: 'Invalid valuationMethod. Must be WAC or FIFO.' });
                return;
            }
            data['valuationMethod'] = vm;
        }
        if (body.currencyCode !== undefined) {
            data['currencyCode'] =
                typeof body.currencyCode === 'string' && body.currencyCode ? body.currencyCode : null;
        }
        if (body.category !== undefined) {
            data.category = { connect: { id: body.category } };
        }
        if (body.brand !== undefined) {
            data.brand = { connect: { id: body.brand } };
        }
        if (body.unit !== undefined) {
            data.unit = { connect: { id: body.unit } };
        }
        if (body.tax !== undefined) {
            data.taxGroup = { connect: { id: body.tax } };
        }
        const userId = (0, tenantScope_1.requireActingUserId)(req);
        const updated = await prisma_1.prisma.$transaction(async (tx) => {
            const result = await tx.product.update({ where: { id }, data });
            if (result.enable_inventory && req.user) {
                const existingInventory = await tx.inventory.findFirst({
                    where: { productId: result.id, userId: (0, tenantScope_1.requireUserId)(req) },
                });
                if (!existingInventory) {
                    await tx.inventory.create({
                        data: {
                            productId: result.id,
                            quantity: result.stock,
                            userId: (0, tenantScope_1.requireUserId)(req),
                            inventory_history: [
                                {
                                    unitId: result.unitId,
                                    quantity: result.stock,
                                    type: 'stock_in',
                                    adjustment: result.stock,
                                    notes: 'Initial stock entry',
                                    createdBy: userId,
                                    createdAt: new Date().toISOString(),
                                    updatedAt: new Date().toISOString(),
                                },
                            ],
                        },
                    });
                }
            }
            await (0, customFieldValues_1.insertCustomFieldValues)(tx, {
                module: 'product',
                recordId: result.id,
                customFields: req.body.customFields,
                files: filesArray,
                userId,
            });
            return result;
        });
        res.status(200).json({
            message: 'Product updated successfully',
            data: {
                ...updated,
                currencyCode: updated.currencyCode ?? null,
            },
        });
    }
    catch (err) {
        console.error('Error updating product:', err);
        res.status(500).json({
            message: 'Server error',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function deleteProduct(req, res) {
    try {
        const { id } = req.params;
        const existing = await prisma_1.prisma.product.findUnique({ where: { id } });
        if (!existing) {
            res.status(404).json({ message: 'Product not found' });
            return;
        }
        await prisma_1.prisma.$transaction([
            prisma_1.prisma.inventory.deleteMany({ where: { productId: id } }),
            prisma_1.prisma.product.delete({ where: { id } }),
        ]);
        res.status(200).json({ message: 'Product deleted successfully' });
    }
    catch (err) {
        console.error('Error deleting product:', err);
        res.status(500).json({
            message: 'Server error',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
function buildImageUrl(req, image) {
    if (!image)
        return null;
    const baseUrl = `${req.protocol}://${req.get('host')}/`;
    return `${baseUrl}uploads/${image.replace(/\\/g, '/')}`;
}
async function getAllProductCategories(req, res) {
    try {
        const { search = '', status } = req.query;
        const where = {};
        if (search)
            where.category_name = { contains: search };
        if (status === undefined)
            where.status = true;
        else
            where.status = status === 'true';
        const categories = await prisma_1.prisma.category.findMany({
            where,
            orderBy: { createdAt: 'desc' },
            take: search ? undefined : 10,
        });
        const formatted = categories.map((c) => ({
            id: c.id,
            categoryName: c.category_name,
            categoryImage: buildImageUrl(req, c.category_image),
            status: c.status,
            createdAt: c.createdAt,
            updatedAt: c.updatedAt,
        }));
        res.status(200).json({
            success: true,
            message: search ? 'Search results for categories' : 'Last 10 categories retrieved',
            data: formatted,
            count: formatted.length,
        });
    }
    catch (err) {
        console.error('Error fetching categories:', err);
        res.status(500).json({
            success: false,
            message: 'Error fetching categories',
            error: process.env.NODE_ENV === 'development'
                ? err instanceof Error
                    ? err.message
                    : String(err)
                : 'Internal server error',
        });
    }
}
async function getAllProductBrands(req, res) {
    try {
        const { search = '', status } = req.query;
        const where = {};
        if (search)
            where.brand_name = { contains: search };
        if (status === undefined)
            where.status = true;
        else
            where.status = status === 'true';
        const brands = await prisma_1.prisma.brand.findMany({
            where,
            orderBy: { createdAt: 'desc' },
            take: search ? undefined : 10,
        });
        const formatted = brands.map((b) => ({
            id: b.id,
            brandName: b.brand_name,
            brandImage: buildImageUrl(req, b.brand_image),
            status: b.status,
            createdAt: b.createdAt,
            updatedAt: b.updatedAt,
        }));
        res.status(200).json({
            success: true,
            message: search ? 'Search results for brands' : 'Last 10 brands retrieved',
            data: formatted,
            count: formatted.length,
        });
    }
    catch (err) {
        console.error('Error fetching brands:', err);
        res.status(500).json({
            success: false,
            message: 'Error fetching brands',
            error: process.env.NODE_ENV === 'development'
                ? err instanceof Error
                    ? err.message
                    : String(err)
                : 'Internal server error',
        });
    }
}
async function getAllUnits(req, res) {
    try {
        const { search = '', status } = req.query;
        const where = {};
        if (search) {
            where.OR = [
                { unit_name: { contains: search } },
                { short_name: { contains: search } },
            ];
        }
        if (status === undefined)
            where.status = true;
        else
            where.status = status === 'true';
        const units = await prisma_1.prisma.unit.findMany({
            where,
            orderBy: { createdAt: 'desc' },
            take: search ? undefined : 10,
        });
        const formatted = units.map((u) => ({
            id: u.id,
            unitName: u.unit_name,
            shortName: u.short_name,
            status: u.status,
            createdAt: u.createdAt,
            updatedAt: u.updatedAt,
        }));
        res.status(200).json({
            success: true,
            message: search ? 'Search results for units' : 'Last 10 units retrieved',
            data: formatted,
            count: formatted.length,
        });
    }
    catch (err) {
        console.error('Error fetching units:', err);
        res.status(500).json({
            success: false,
            message: 'Error fetching units',
            error: process.env.NODE_ENV === 'development'
                ? err instanceof Error
                    ? err.message
                    : String(err)
                : 'Internal server error',
        });
    }
}
async function getAllTaxGroups(req, res) {
    try {
        const { search = '', status } = req.query;
        const where = {};
        if (search)
            where.tax_name = { contains: search };
        if (status === undefined)
            where.status = true;
        else
            where.status = status === 'true';
        const taxes = await prisma_1.prisma.taxGroup.findMany({
            where,
            include: { tax_rates: true },
            orderBy: { createdAt: 'desc' },
            take: search ? undefined : 10,
        });
        const formatted = taxes.map((tax) => ({
            id: tax.id,
            taxGroupName: tax.tax_name,
            taxRate: tax.tax_rates,
            status: tax.status,
            createdAt: tax.createdAt,
            updatedAt: tax.updatedAt,
        }));
        res.status(200).json({
            success: true,
            message: search ? 'Search results for tax groups' : 'Last 10 tax groups retrieved',
            data: formatted,
            count: formatted.length,
        });
    }
    catch (err) {
        console.error('Error fetching tax groups:', err);
        res.status(500).json({
            success: false,
            message: 'Error fetching tax groups',
            error: process.env.NODE_ENV === 'development'
                ? err instanceof Error
                    ? err.message
                    : String(err)
                : 'Internal server error',
        });
    }
}
async function listCostLayers(req, res) {
    try {
        const { productId } = req.query;
        const userId = req.user;
        if (!productId) {
            res.status(400).json({ message: 'productId query parameter is required' });
            return;
        }
        if (!userId) {
            res.status(401).json({ message: 'Unauthorized' });
            return;
        }
        const layers = await prisma_1.prisma.inventoryCostLayer.findMany({
            where: { userId, productId, isDeleted: false },
            orderBy: { receivedAt: 'asc' },
        });
        res.status(200).json({
            success: true,
            message: 'Cost layers retrieved successfully',
            data: layers,
        });
    }
    catch (err) {
        console.error('Error fetching cost layers:', err);
        res.status(500).json({
            success: false,
            message: 'Server error',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
module.exports = {
    createProduct,
    getAllProducts,
    getProductById,
    updateProduct,
    deleteProduct,
    getAllProductCategories,
    getAllProductBrands,
    getAllUnits,
    getAllTaxGroups,
    listCostLayers,
};
module.exports.createProduct = createProduct;
module.exports.getAllProducts = getAllProducts;
module.exports.getProductById = getProductById;
module.exports.updateProduct = updateProduct;
module.exports.deleteProduct = deleteProduct;
module.exports.getAllProductCategories = getAllProductCategories;
module.exports.getAllProductBrands = getAllProductBrands;
module.exports.getAllUnits = getAllUnits;
module.exports.getAllTaxGroups = getAllTaxGroups;
module.exports.listCostLayers = listCostLayers;
//# sourceMappingURL=ProductController.js.map