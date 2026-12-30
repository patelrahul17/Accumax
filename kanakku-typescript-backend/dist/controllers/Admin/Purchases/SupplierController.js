"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.createSupplier = createSupplier;
exports.listSuppliers = listSuppliers;
exports.updateSupplier = updateSupplier;
exports.getSupplierById = getSupplierById;
exports.deleteSupplier = deleteSupplier;
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const prisma_1 = require("../../../lib/prisma");
const tenantScope_1 = require("../../../lib/tenantScope");
async function resolveDefaultCurrencyCode() {
    const defaultCurrency = await prisma_1.prisma.currency.findFirst({
        where: { isDefault: true, isDeleted: false },
        select: { code: true },
    });
    return defaultCurrency?.code ?? null;
}
function handleUnauthorized(res, err) {
    if (err instanceof tenantScope_1.UnauthorizedError) {
        res.status(err.status).json({ success: false, message: err.message });
        return true;
    }
    return false;
}
function tryUnlink(filePath) {
    if (!filePath)
        return;
    try {
        const fullPath = path_1.default.isAbsolute(filePath)
            ? filePath
            : path_1.default.join(process.cwd(), filePath);
        if (fs_1.default.existsSync(fullPath)) {
            fs_1.default.unlinkSync(fullPath);
        }
    }
    catch (err) {
        console.warn('Could not unlink file', filePath, err);
    }
}
function buildImageUrl(req, filename) {
    if (filename) {
        return `${req.protocol}://${req.get('host')}/uploads/${filename}`;
    }
    return null;
}
function asNumber(value, fallback = 0) {
    if (value === null || value === undefined || value === '')
        return fallback;
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
}
function supplierScope(req) {
    return { user_id: (0, tenantScope_1.requireUserId)(req), isDeleted: false };
}
async function createSupplier(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { supplier_name, supplier_email, supplier_phone, balance, balance_type, currencyCode: rawCurrencyCode, stateId, countryId, } = req.body;
        const owner = await prisma_1.prisma.user.findUnique({ where: { id: userId } });
        if (!owner) {
            tryUnlink(req.file?.path);
            res.status(404).json({ success: false, message: 'User not found' });
            return;
        }
        const balanceNum = asNumber(balance, 0);
        const resolvedBalanceType = balanceNum === 0
            ? null
            : (balance_type || 'credit');
        const supplierCurrencyCode = (typeof rawCurrencyCode === 'string' && rawCurrencyCode ? rawCurrencyCode : null) ??
            (await resolveDefaultCurrencyCode());
        const emailClash = await prisma_1.prisma.supplier.findFirst({
            where: { supplier_email: supplier_email },
        });
        if (emailClash) {
            tryUnlink(req.file?.path);
            res.status(409).json({
                success: false,
                message: 'Supplier email already exists',
            });
            return;
        }
        const profileImageFilename = req.file ? req.file.filename : null;
        const supplier = await prisma_1.prisma.$transaction(async (tx) => {
            return tx.supplier.create({
                data: {
                    user_id: userId,
                    supplier_name: supplier_name,
                    supplier_email: supplier_email,
                    supplier_phone: supplier_phone ?? '',
                    balance: balanceNum,
                    balance_type: resolvedBalanceType,
                    ...(supplierCurrencyCode ? { currencyCode: supplierCurrencyCode } : {}),
                    stateId: (typeof stateId === 'string' && stateId) ? stateId : null,
                    countryId: (typeof countryId === 'string' && countryId) ? countryId : null,
                    profileImage: profileImageFilename,
                },
            });
        });
        res.status(201).json({
            success: true,
            message: 'Supplier created successfully',
            data: {
                id: supplier.id,
                supplier_name: supplier.supplier_name,
                supplier_email: supplier.supplier_email,
                supplier_phone: supplier.supplier_phone,
                balance: Number(supplier.balance ?? 0),
                balance_type: supplier.balance_type,
                currencyCode: supplier.currencyCode ?? null,
                stateId: supplier.stateId ?? null,
                countryId: supplier.countryId ?? null,
                profileImage: buildImageUrl(req, supplier.profileImage),
            },
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        tryUnlink(req.file?.path);
        console.error('Supplier creation error:', err);
        res.status(500).json({
            success: false,
            message: 'Error creating supplier user',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function listSuppliers(req, res) {
    try {
        const scope = supplierScope(req);
        const page = Number(req.query.page ?? 1);
        const limit = Number(req.query.limit ?? 10);
        const search = (req.query.search ?? '').trim();
        const where = { ...scope };
        if (search) {
            where.OR = [
                { supplier_name: { contains: search } },
                { supplier_email: { contains: search } },
                { supplier_phone: { contains: search } },
            ];
        }
        const [total, rows] = await Promise.all([
            prisma_1.prisma.supplier.count({ where }),
            prisma_1.prisma.supplier.findMany({
                where,
                orderBy: { createdAt: 'desc' },
                skip: (page - 1) * limit,
                take: limit,
            }),
        ]);
        const suppliers = rows.map((s) => ({
            id: s.id,
            supplier_name: s.supplier_name,
            supplier_email: s.supplier_email,
            supplier_phone: s.supplier_phone,
            balance: Number(s.balance ?? 0),
            balance_type: s.balance_type,
            currencyCode: s.currencyCode ?? null,
            stateId: s.stateId ?? null,
            countryId: s.countryId ?? null,
            profileImage: buildImageUrl(req, s.profileImage),
            createdAt: s.createdAt,
            updatedAt: s.updatedAt,
        }));
        res.status(200).json({
            message: 'Suppliers fetched successfully',
            data: {
                suppliers,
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
        if (handleUnauthorized(res, err))
            return;
        res.status(500).json({
            message: 'Error fetching suppliers',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function updateSupplier(req, res) {
    try {
        const scope = supplierScope(req);
        const { id } = req.params;
        const updates = req.body;
        const existing = await prisma_1.prisma.supplier.findFirst({
            where: { ...scope, id },
        });
        if (!existing) {
            tryUnlink(req.file?.path);
            res.status(404).json({ message: 'Supplier not found' });
            return;
        }
        const restrictedFields = ['user_type', 'email', '_id', 'id', 'password', 'user_id'];
        for (const field of restrictedFields) {
            if (field in updates)
                delete updates[field];
        }
        const data = {};
        if (updates.supplier_name !== undefined) {
            data.supplier_name = updates.supplier_name;
        }
        if (updates.supplier_phone !== undefined) {
            data.supplier_phone = updates.supplier_phone ?? '';
        }
        if (updates.balance !== undefined) {
            const balanceNum = asNumber(updates.balance, 0);
            data.balance = balanceNum;
            if (balanceNum === 0) {
                data.balance_type = null;
            }
            else if (updates.balance_type !== undefined) {
                data.balance_type = (updates.balance_type ||
                    'credit');
            }
        }
        else if (updates.balance_type !== undefined) {
            data.balance_type = updates.balance_type
                ? updates.balance_type
                : null;
        }
        if (updates.status !== undefined) {
            data.status = Boolean(updates.status);
        }
        if (updates.currencyCode !== undefined) {
            data['currencyCode'] =
                typeof updates.currencyCode === 'string' && updates.currencyCode
                    ? updates.currencyCode
                    : null;
        }
        if (updates.stateId !== undefined) {
            data['stateId'] =
                typeof updates.stateId === 'string' && updates.stateId ? updates.stateId : null;
        }
        if (updates.countryId !== undefined) {
            data['countryId'] =
                typeof updates.countryId === 'string' && updates.countryId ? updates.countryId : null;
        }
        if (req.file) {
            data.profileImage = req.file.filename;
        }
        const updated = await prisma_1.prisma.$transaction(async (tx) => {
            return tx.supplier.update({
                where: { id: existing.id },
                data,
            });
        });
        res.status(200).json({
            message: 'Supplier updated successfully',
            data: {
                id: updated.id,
                supplier_name: updated.supplier_name,
                supplier_email: updated.supplier_email,
                supplier_phone: updated.supplier_phone,
                balance: Number(updated.balance ?? 0),
                balance_type: updated.balance_type,
                currencyCode: updated.currencyCode ?? null,
                stateId: updated.stateId ?? null,
                countryId: updated.countryId ?? null,
                profileImage: buildImageUrl(req, updated.profileImage),
            },
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        tryUnlink(req.file?.path);
        console.error('Supplier update error:', err);
        res.status(500).json({
            message: 'Error updating supplier',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function getSupplierById(req, res) {
    try {
        const scope = supplierScope(req);
        const { id } = req.params;
        const s = await prisma_1.prisma.supplier.findFirst({
            where: { ...scope, id },
        });
        if (!s) {
            res.status(404).json({ success: false, message: 'Supplier not found' });
            return;
        }
        res.status(200).json({
            success: true,
            message: 'Supplier retrieved successfully',
            data: {
                id: s.id,
                supplier_name: s.supplier_name,
                supplier_email: s.supplier_email,
                supplier_phone: s.supplier_phone,
                balance: Number(s.balance ?? 0),
                balance_type: s.balance_type,
                currencyCode: s.currencyCode ?? null,
                stateId: s.stateId ?? null,
                countryId: s.countryId ?? null,
                profileImage: buildImageUrl(req, s.profileImage),
                createdAt: s.createdAt,
                updatedAt: s.updatedAt,
            },
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('Supplier fetch error:', err);
        res.status(500).json({
            success: false,
            message: 'Error fetching supplier',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function deleteSupplier(req, res) {
    try {
        const scope = supplierScope(req);
        const { id } = req.params;
        const existing = await prisma_1.prisma.supplier.findFirst({
            where: { ...scope, id },
        });
        if (!existing) {
            res.status(404).json({ message: 'Supplier not found' });
            return;
        }
        const updated = await prisma_1.prisma.supplier.update({
            where: { id: existing.id },
            data: { isDeleted: true },
        });
        res.status(200).json({
            message: 'Supplier deleted successfully',
            data: updated,
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        res.status(500).json({
            message: 'Error deleting supplier',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
module.exports = {
    createSupplier,
    listSuppliers,
    getSupplierById,
    updateSupplier,
    deleteSupplier,
};
module.exports.createSupplier = createSupplier;
module.exports.listSuppliers = listSuppliers;
module.exports.getSupplierById = getSupplierById;
module.exports.updateSupplier = updateSupplier;
module.exports.deleteSupplier = deleteSupplier;
//# sourceMappingURL=SupplierController.js.map