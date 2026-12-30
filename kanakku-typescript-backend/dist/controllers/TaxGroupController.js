"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getAllTaxGroups = getAllTaxGroups;
exports.createTaxGroup = createTaxGroup;
exports.getTaxGroupById = getTaxGroupById;
exports.updateTaxGroup = updateTaxGroup;
exports.deleteTaxGroup = deleteTaxGroup;
const client_1 = require("@prisma/client");
const prisma_1 = require("../lib/prisma");
async function getAllTaxGroups(req, res) {
    try {
        const page = Number(req.query.page ?? 1);
        const limit = Number(req.query.limit ?? 10);
        const search = (req.query.search ?? '').trim();
        const skip = (page - 1) * limit;
        const where = {};
        if (search) {
            where.tax_name = { contains: search };
        }
        const [total, taxGroups] = await Promise.all([
            prisma_1.prisma.taxGroup.count({ where }),
            prisma_1.prisma.taxGroup.findMany({
                where,
                include: { tax_rates: true },
                orderBy: { createdAt: 'desc' },
                skip,
                take: limit,
            }),
        ]);
        const result = taxGroups.map((taxGroup) => {
            const totalTaxRate = taxGroup.tax_rates.reduce((sum, rate) => sum.add(rate.rate ?? new client_1.Prisma.Decimal(0)), new client_1.Prisma.Decimal(0));
            return {
                ...taxGroup,
                total_tax_rate: totalTaxRate,
            };
        });
        res.status(200).json({
            data: result,
            pagination: {
                total,
                page,
                limit,
                totalPages: Math.ceil(total / limit),
            },
        });
    }
    catch (err) {
        res.status(500).json({
            message: 'Failed to fetch tax groups',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function createTaxGroup(req, res) {
    try {
        const { tax_name, tax_rate_ids, status } = req.body;
        const newGroup = await prisma_1.prisma.$transaction(async (tx) => {
            return tx.taxGroup.create({
                data: {
                    tax_name: tax_name,
                    ...(status !== undefined
                        ? { status: typeof status === 'string' ? status === 'true' : status }
                        : {}),
                    ...(Array.isArray(tax_rate_ids) && tax_rate_ids.length > 0
                        ? { tax_rates: { connect: tax_rate_ids.map((id) => ({ id })) } }
                        : {}),
                },
                include: { tax_rates: true },
            });
        });
        res.status(201).json({
            success: true,
            message: 'Tax group created successfully',
            data: newGroup,
        });
    }
    catch (err) {
        console.error('Tax group creation error:', err);
        res.status(500).json({
            success: false,
            message: 'Failed to create tax group',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function getTaxGroupById(req, res) {
    try {
        const { id } = req.params;
        const group = await prisma_1.prisma.taxGroup.findUnique({
            where: { id },
            include: { tax_rates: true },
        });
        if (!group) {
            res.status(404).json({ message: 'Tax group not found' });
            return;
        }
        res.status(200).json(group);
    }
    catch (err) {
        res.status(500).json({
            message: 'Failed to fetch tax group',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function updateTaxGroup(req, res) {
    try {
        const { id } = req.params;
        const body = req.body;
        const updated = await prisma_1.prisma.$transaction(async (tx) => {
            const existing = await tx.taxGroup.findUnique({ where: { id } });
            if (!existing)
                return null;
            const data = {};
            if (body.tax_name !== undefined)
                data.tax_name = body.tax_name;
            if (body.status !== undefined) {
                data.status = typeof body.status === 'string' ? body.status === 'true' : body.status;
            }
            if (Array.isArray(body.tax_rate_ids)) {
                data.tax_rates = { set: body.tax_rate_ids.map((rid) => ({ id: rid })) };
            }
            return tx.taxGroup.update({
                where: { id: existing.id },
                data,
                include: { tax_rates: true },
            });
        });
        if (!updated) {
            res.status(404).json({
                success: false,
                message: 'Tax group not found',
            });
            return;
        }
        res.status(200).json({
            success: true,
            message: 'Tax group updated successfully',
            data: updated,
        });
    }
    catch (err) {
        console.error('Tax group update error:', err);
        res.status(500).json({
            success: false,
            message: 'Failed to update tax group',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function deleteTaxGroup(req, res) {
    try {
        const { id } = req.params;
        const existing = await prisma_1.prisma.taxGroup.findUnique({ where: { id } });
        if (!existing) {
            res.status(404).json({ message: 'Tax group not found' });
            return;
        }
        await prisma_1.prisma.taxGroup.delete({ where: { id: existing.id } });
        res.status(200).json({ message: 'Tax group deleted successfully' });
    }
    catch (err) {
        res.status(500).json({
            message: 'Failed to delete tax group',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
module.exports = {
    getAllTaxGroups,
    createTaxGroup,
    getTaxGroupById,
    updateTaxGroup,
    deleteTaxGroup,
};
module.exports.getAllTaxGroups = getAllTaxGroups;
module.exports.createTaxGroup = createTaxGroup;
module.exports.getTaxGroupById = getTaxGroupById;
module.exports.updateTaxGroup = updateTaxGroup;
module.exports.deleteTaxGroup = deleteTaxGroup;
//# sourceMappingURL=TaxGroupController.js.map