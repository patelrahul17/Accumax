"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createFieldType = createFieldType;
exports.getFieldTypes = getFieldTypes;
const prisma_1 = require("../lib/prisma");
async function createFieldType(req, res) {
    try {
        const { name, slug, status } = req.body;
        const existing = await prisma_1.prisma.fieldType.findUnique({ where: { slug: slug } });
        if (existing) {
            res.status(409).json({
                success: false,
                message: 'Field type already exists',
            });
            return;
        }
        const type = await prisma_1.prisma.fieldType.create({
            data: {
                name: name,
                slug: slug,
                ...(status ? { status } : {}),
            },
        });
        res.status(201).json({
            success: true,
            message: 'Field type created successfully',
            data: type,
        });
    }
    catch (err) {
        res.status(500).json({
            success: false,
            message: 'Error creating field type',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function getFieldTypes(_req, res) {
    try {
        const types = await prisma_1.prisma.fieldType.findMany({
            where: { status: 'Active' },
            orderBy: { createdAt: 'desc' },
        });
        res.json({
            success: true,
            data: types,
        });
    }
    catch (err) {
        res.status(500).json({
            success: false,
            message: 'Error fetching field types',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
module.exports = {
    createFieldType,
    getFieldTypes,
};
module.exports.createFieldType = createFieldType;
module.exports.getFieldTypes = getFieldTypes;
//# sourceMappingURL=fieldTypeController.js.map