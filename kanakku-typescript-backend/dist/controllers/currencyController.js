"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createCurrency = createCurrency;
exports.getAllCurrencies = getAllCurrencies;
exports.updateCurrency = updateCurrency;
exports.deleteCurrency = deleteCurrency;
exports.updateCurrencyStatus = updateCurrencyStatus;
const prisma_1 = require("../lib/prisma");
const tenantScope_1 = require("../lib/tenantScope");
function handleUnauthorized(res, err) {
    if (err instanceof tenantScope_1.UnauthorizedError) {
        res.status(err.status).json({ success: false, message: err.message });
        return true;
    }
    return false;
}
async function createCurrency(req, res) {
    try {
        const createdBy = (0, tenantScope_1.requireUserId)(req);
        const { name, code, symbol, status = true, isDefault = false } = req.body;
        const existingCode = await prisma_1.prisma.currency.findFirst({
            where: { code: code, isDeleted: false },
        });
        if (existingCode) {
            res.status(409).json({
                success: false,
                message: 'Currency code already exists',
            });
            return;
        }
        const existingName = await prisma_1.prisma.currency.findFirst({
            where: { name: name, isDeleted: false },
        });
        if (existingName) {
            res.status(409).json({
                success: false,
                message: 'Currency name already exists',
            });
            return;
        }
        const currency = await prisma_1.prisma.currency.create({
            data: {
                name: name,
                code: code,
                symbol: symbol,
                status,
                isDefault,
                createdBy,
            },
        });
        res.status(201).json({
            success: true,
            message: 'Currency created successfully',
            data: {
                id: currency.id,
                name: currency.name,
                code: currency.code,
                symbol: currency.symbol,
                status: currency.status,
                isDefault: currency.isDefault,
                createdAt: currency.createdAt,
            },
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('Currency creation error:', err);
        res.status(500).json({
            success: false,
            message: 'Error creating currency',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function getAllCurrencies(req, res) {
    try {
        const page = Number(req.query.page ?? 1);
        const limit = Number(req.query.limit ?? 10);
        const search = (req.query.search ?? '').trim();
        const status = req.query.status;
        const where = { isDeleted: false };
        if (status !== undefined) {
            where.status = status === 'true';
        }
        if (search) {
            where.OR = [
                { name: { contains: search } },
                { code: { contains: search } },
            ];
        }
        const [total, currencies] = await Promise.all([
            prisma_1.prisma.currency.count({ where }),
            prisma_1.prisma.currency.findMany({
                where,
                orderBy: [{ createdAt: 'desc' }, { name: 'asc' }],
                skip: (page - 1) * limit,
                take: limit,
                include: {
                    createdByUser: {
                        select: { id: true, firstName: true, lastName: true },
                    },
                },
            }),
        ]);
        const formattedCurrencies = currencies.map((currency) => ({
            id: currency.id,
            name: currency.name,
            code: currency.code,
            symbol: currency.symbol,
            status: currency.status,
            isDefault: currency.isDefault,
            createdBy: currency.createdByUser
                ? {
                    id: currency.createdByUser.id,
                    name: `${currency.createdByUser.firstName} ${currency.createdByUser.lastName ?? ''}`.trim(),
                }
                : null,
            createdAt: currency.createdAt,
        }));
        res.status(200).json({
            success: true,
            message: 'Currencies retrieved successfully',
            data: {
                currencies: formattedCurrencies,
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
        console.error('Error fetching currencies:', err);
        res.status(500).json({
            success: false,
            message: 'Error fetching currencies',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function updateCurrency(req, res) {
    try {
        const { id } = req.params;
        const { name, code, symbol, status, isDefault } = req.body;
        const errors = {};
        if (name !== undefined && !name) {
            errors.name = 'Currency name is required';
        }
        if (code !== undefined && !code) {
            errors.code = 'Currency code is required';
        }
        if (Object.keys(errors).length > 0) {
            res.status(400).json({
                success: false,
                message: 'Validation failed',
                errors,
            });
            return;
        }
        const currency = await prisma_1.prisma.currency.findFirst({
            where: { id, isDeleted: false },
        });
        if (!currency) {
            res.status(404).json({
                success: false,
                message: 'Currency not found',
                errors: {
                    id: 'Currency not found',
                },
            });
            return;
        }
        if (code && code !== currency.code) {
            const existingCode = await prisma_1.prisma.currency.findFirst({
                where: {
                    code,
                    isDeleted: false,
                    NOT: { id },
                },
            });
            if (existingCode) {
                errors.code = 'Currency code already exists';
            }
        }
        if (name && name !== currency.name) {
            const existingName = await prisma_1.prisma.currency.findFirst({
                where: {
                    name,
                    isDeleted: false,
                    NOT: { id },
                },
            });
            if (existingName) {
                errors.name = 'Currency name already exists';
            }
        }
        if (Object.keys(errors).length > 0) {
            res.status(409).json({
                success: false,
                message: 'Validation failed',
                errors,
            });
            return;
        }
        const data = {};
        if (name)
            data.name = name;
        if (code)
            data.code = code;
        if (symbol)
            data.symbol = symbol;
        if (status !== undefined)
            data.status = status;
        if (isDefault !== undefined)
            data.isDefault = isDefault;
        const updated = await prisma_1.prisma.currency.update({
            where: { id: currency.id },
            data,
        });
        res.status(200).json({
            success: true,
            message: 'Currency updated successfully',
            data: {
                id: updated.id,
                name: updated.name,
                code: updated.code,
                symbol: updated.symbol,
                status: updated.status,
                isDefault: updated.isDefault,
            },
        });
    }
    catch (err) {
        console.error('Currency update error:', err);
        res.status(500).json({
            success: false,
            message: 'Error updating currency',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function deleteCurrency(req, res) {
    try {
        const { id } = req.params;
        const currency = await prisma_1.prisma.currency.findFirst({
            where: { id, isDeleted: false },
        });
        if (!currency) {
            res.status(404).json({
                success: false,
                message: 'Currency not found',
            });
            return;
        }
        await prisma_1.prisma.$transaction(async (tx) => {
            await tx.currency.update({
                where: { id: currency.id },
                data: { isDeleted: true },
            });
            if (currency.isDefault) {
                const newDefault = await tx.currency.findFirst({
                    where: {
                        isDeleted: false,
                        NOT: { id },
                    },
                    orderBy: { createdAt: 'asc' },
                });
                if (newDefault) {
                    await tx.currency.update({
                        where: { id: newDefault.id },
                        data: { isDefault: true },
                    });
                }
            }
        });
        res.status(200).json({
            success: true,
            message: 'Currency deleted successfully',
        });
    }
    catch (err) {
        console.error('Currency deletion error:', err);
        res.status(500).json({
            success: false,
            message: 'Error deleting currency',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function updateCurrencyStatus(req, res) {
    try {
        const { id } = req.params;
        const { status, isDefault } = req.body;
        if (typeof status !== 'boolean' && typeof isDefault !== 'boolean') {
            res.status(400).json({
                success: false,
                message: 'Both status and isDefault must be boolean values',
            });
            return;
        }
        const currency = await prisma_1.prisma.currency.findUnique({ where: { id } });
        if (!currency) {
            res.status(404).json({
                success: false,
                message: 'Currency not found',
            });
            return;
        }
        const data = {};
        if (typeof status === 'boolean')
            data.status = status;
        if (typeof isDefault === 'boolean')
            data.isDefault = isDefault;
        const updatedCurrency = await prisma_1.prisma.$transaction(async (tx) => {
            const updated = await tx.currency.update({
                where: { id },
                data,
            });
            if (isDefault === true) {
                await tx.currency.updateMany({
                    where: {
                        isDeleted: false,
                        NOT: { id },
                    },
                    data: { isDefault: false },
                });
            }
            return updated;
        });
        res.status(200).json({
            success: true,
            message: 'Currency updated successfully',
            data: {
                id: updatedCurrency.id,
                name: updatedCurrency.name,
                code: updatedCurrency.code,
                status: updatedCurrency.status,
                isDefault: updatedCurrency.isDefault,
                updatedAt: updatedCurrency.updatedAt,
            },
        });
    }
    catch (err) {
        console.error('Currency update error:', err);
        res.status(500).json({
            success: false,
            message: 'Error updating currency',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
module.exports = {
    createCurrency,
    getAllCurrencies,
    updateCurrency,
    deleteCurrency,
    updateCurrencyStatus,
};
module.exports.createCurrency = createCurrency;
module.exports.getAllCurrencies = getAllCurrencies;
module.exports.updateCurrency = updateCurrency;
module.exports.deleteCurrency = deleteCurrency;
module.exports.updateCurrencyStatus = updateCurrencyStatus;
//# sourceMappingURL=currencyController.js.map