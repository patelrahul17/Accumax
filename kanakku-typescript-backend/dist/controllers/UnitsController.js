"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getUnits = getUnits;
exports.createUnit = createUnit;
exports.getUnitById = getUnitById;
exports.updateUnit = updateUnit;
exports.deleteUnit = deleteUnit;
const prisma_1 = require("../lib/prisma");
const customFieldValues_1 = require("../lib/customFieldValues");
async function getUnits(req, res) {
    try {
        const page = Number(req.query.page ?? 1);
        const limit = Number(req.query.limit ?? 10);
        const search = (req.query.search ?? '').trim();
        const where = {};
        if (search) {
            where.OR = [
                { unit_name: { contains: search } },
                { short_name: { contains: search } },
            ];
        }
        const [total, units] = await Promise.all([
            prisma_1.prisma.unit.count({ where }),
            prisma_1.prisma.unit.findMany({
                where,
                orderBy: { createdAt: 'desc' },
                skip: (page - 1) * limit,
                take: limit,
            }),
        ]);
        res.status(200).json({
            message: 'Units fetched successfully',
            data: {
                units,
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
            message: 'Failed to fetch units',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function createUnit(req, res) {
    const { unit_name, short_name, status } = req.body;
    const userId = req.user ?? 'system';
    try {
        const unit = await prisma_1.prisma.$transaction(async (tx) => {
            const created = await tx.unit.create({
                data: {
                    unit_name: unit_name,
                    short_name: short_name,
                    status: typeof status === 'string' ? status === 'true' : (status ?? true),
                },
            });
            await (0, customFieldValues_1.insertCustomFieldValues)(tx, {
                module: 'unit',
                recordId: created.id,
                customFields: req.body.customFields,
                files: req.files ?? [],
                userId,
            });
            return created;
        });
        res.status(201).json(unit);
    }
    catch {
        res.status(400).json({ message: 'Failed to create unit' });
    }
}
async function getUnitById(req, res) {
    try {
        const { id } = req.params;
        const unit = await prisma_1.prisma.unit.findUnique({ where: { id } });
        if (!unit) {
            res.status(404).json({ message: 'Unit not found' });
            return;
        }
        const customFields = await (0, customFieldValues_1.readCustomFieldValues)(prisma_1.prisma, {
            module: 'unit',
            recordId: id,
            moduleSlug: 'units',
        });
        res.json({ ...unit, customFields });
    }
    catch {
        res.status(500).json({ message: 'Failed to fetch unit' });
    }
}
async function updateUnit(req, res) {
    const { id } = req.params;
    if (!id) {
        res.status(400).json({ message: 'Invalid unit ID' });
        return;
    }
    const userId = req.user ?? 'system';
    try {
        const existing = await prisma_1.prisma.unit.findUnique({ where: { id } });
        if (!existing) {
            res.status(404).json({ message: 'Unit not found' });
            return;
        }
        const body = req.body;
        const data = {};
        if (body.unit_name !== undefined)
            data.unit_name = body.unit_name;
        if (body.short_name !== undefined)
            data.short_name = body.short_name;
        if (body.status !== undefined) {
            data.status = typeof body.status === 'string' ? body.status === 'true' : body.status;
        }
        const unit = await prisma_1.prisma.$transaction(async (tx) => {
            const updated = await tx.unit.update({
                where: { id: existing.id },
                data,
            });
            await (0, customFieldValues_1.insertCustomFieldValues)(tx, {
                module: 'unit',
                recordId: updated.id,
                customFields: req.body.customFields,
                files: req.files ?? [],
                userId,
            });
            return updated;
        });
        res.json({
            message: 'Unit updated successfully',
            data: unit,
        });
    }
    catch (err) {
        console.error('Update error:', err);
        res.status(500).json({ message: 'Failed to update unit' });
    }
}
async function deleteUnit(req, res) {
    const { id } = req.params;
    try {
        const existing = await prisma_1.prisma.unit.findUnique({ where: { id } });
        if (!existing) {
            res.status(404).json({ message: 'Unit not found' });
            return;
        }
        await prisma_1.prisma.unit.delete({ where: { id: existing.id } });
        res.json({ message: 'Unit deleted successfully' });
    }
    catch {
        res.status(400).json({ message: 'Failed to delete unit' });
    }
}
module.exports = {
    getUnits,
    createUnit,
    getUnitById,
    updateUnit,
    deleteUnit,
};
module.exports.getUnits = getUnits;
module.exports.createUnit = createUnit;
module.exports.getUnitById = getUnitById;
module.exports.updateUnit = updateUnit;
module.exports.deleteUnit = deleteUnit;
//# sourceMappingURL=UnitsController.js.map