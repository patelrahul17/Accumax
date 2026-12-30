"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createCustomFieldDataType = createCustomFieldDataType;
exports.getAllCustomFieldDataTypes = getAllCustomFieldDataTypes;
exports.getCustomFieldDataTypeById = getCustomFieldDataTypeById;
exports.updateCustomFieldDataType = updateCustomFieldDataType;
exports.deleteCustomFieldDataType = deleteCustomFieldDataType;
exports.getCustomFieldDataTypesMinimal = getCustomFieldDataTypesMinimal;
const prisma_1 = require("../lib/prisma");
const tenantScope_1 = require("../lib/tenantScope");
function handleUnauthorized(res, err) {
    if (err instanceof tenantScope_1.UnauthorizedError) {
        res.status(err.status).json({ message: err.message });
        return true;
    }
    return false;
}
async function createCustomFieldDataType(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { type, description } = req.body;
        const existingDataType = await prisma_1.prisma.customFieldDataType.findFirst({
            where: {
                type: type,
                isActive: true,
            },
        });
        if (existingDataType) {
            res.status(400).json({
                message: 'A custom field data type with this type already exists',
                error: 'DUPLICATE_TYPE',
            });
            return;
        }
        const savedCustomFieldDataType = await prisma_1.prisma.customFieldDataType.create({
            data: {
                type: type,
                description: description ?? null,
                createdBy: userId,
            },
        });
        res.status(201).json({
            message: 'Custom field data type created successfully',
            data: savedCustomFieldDataType,
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('Error creating custom field data type:', err);
        res.status(500).json({
            message: 'Error creating custom field data type',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function getAllCustomFieldDataTypes(req, res) {
    try {
        const { search, isActive } = req.query;
        const where = {};
        if (search) {
            where.OR = [
                { description: { contains: search } },
            ];
        }
        if (isActive !== undefined) {
            where.isActive = isActive === 'true';
        }
        const customFieldDataTypes = await prisma_1.prisma.customFieldDataType.findMany({
            where,
            include: {
                createdByUser: { select: { id: true, firstName: true, lastName: true, email: true } },
            },
            orderBy: { type: 'asc' },
        });
        res.json({
            data: customFieldDataTypes,
        });
    }
    catch (err) {
        console.error('Error fetching custom field data types:', err);
        res.status(500).json({
            message: 'Error fetching custom field data types',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function getCustomFieldDataTypeById(req, res) {
    try {
        const { id } = req.params;
        const customFieldDataType = await prisma_1.prisma.customFieldDataType.findUnique({
            where: { id },
            include: {
                createdByUser: { select: { id: true, firstName: true, lastName: true, email: true } },
            },
        });
        if (!customFieldDataType) {
            res.status(404).json({
                message: 'Custom field data type not found',
            });
            return;
        }
        res.json({
            data: customFieldDataType,
        });
    }
    catch (err) {
        console.error('Error fetching custom field data type:', err);
        res.status(500).json({
            message: 'Error fetching custom field data type',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function updateCustomFieldDataType(req, res) {
    try {
        const { id } = req.params;
        const { type, description, isActive } = req.body;
        const existingDataType = await prisma_1.prisma.customFieldDataType.findUnique({ where: { id } });
        if (!existingDataType) {
            res.status(404).json({
                message: 'Custom field data type not found',
            });
            return;
        }
        if (type && type !== existingDataType.type) {
            const duplicateDataType = await prisma_1.prisma.customFieldDataType.findFirst({
                where: {
                    type,
                    isActive: true,
                    id: { not: id },
                },
            });
            if (duplicateDataType) {
                res.status(400).json({
                    message: 'A custom field data type with this type already exists',
                    error: 'DUPLICATE_TYPE',
                });
                return;
            }
        }
        const updateData = {};
        if (type !== undefined)
            updateData.type = type;
        if (description !== undefined)
            updateData.description = description;
        if (isActive !== undefined)
            updateData.isActive = isActive;
        const updatedCustomFieldDataType = await prisma_1.prisma.customFieldDataType.update({
            where: { id },
            data: updateData,
            include: {
                createdByUser: { select: { id: true, firstName: true, lastName: true, email: true } },
            },
        });
        res.json({
            message: 'Custom field data type updated successfully',
            data: updatedCustomFieldDataType,
        });
    }
    catch (err) {
        console.error('Error updating custom field data type:', err);
        res.status(500).json({
            message: 'Error updating custom field data type',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function deleteCustomFieldDataType(req, res) {
    try {
        const { id } = req.params;
        const existing = await prisma_1.prisma.customFieldDataType.findUnique({ where: { id } });
        if (!existing) {
            res.status(404).json({
                message: 'Custom field data type not found',
            });
            return;
        }
        await prisma_1.prisma.customFieldDataType.update({
            where: { id },
            data: { isActive: false },
        });
        res.json({
            message: 'Custom field data type deleted successfully',
        });
    }
    catch (err) {
        console.error('Error deleting custom field data type:', err);
        res.status(500).json({
            message: 'Error deleting custom field data type',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function getCustomFieldDataTypesMinimal(_req, res) {
    try {
        const customFieldDataTypes = await prisma_1.prisma.customFieldDataType.findMany({
            where: { isActive: true },
            select: { id: true, type: true, description: true },
            orderBy: { type: 'asc' },
        });
        res.json({
            data: customFieldDataTypes,
        });
    }
    catch (err) {
        console.error('Error fetching custom field data types minimal:', err);
        res.status(500).json({
            message: 'Error fetching custom field data types',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
module.exports = {
    createCustomFieldDataType,
    getAllCustomFieldDataTypes,
    getCustomFieldDataTypeById,
    updateCustomFieldDataType,
    deleteCustomFieldDataType,
    getCustomFieldDataTypesMinimal,
};
module.exports.createCustomFieldDataType = createCustomFieldDataType;
module.exports.getAllCustomFieldDataTypes = getAllCustomFieldDataTypes;
module.exports.getCustomFieldDataTypeById = getCustomFieldDataTypeById;
module.exports.updateCustomFieldDataType = updateCustomFieldDataType;
module.exports.deleteCustomFieldDataType = deleteCustomFieldDataType;
module.exports.getCustomFieldDataTypesMinimal = getCustomFieldDataTypesMinimal;
//# sourceMappingURL=customFieldDataTypeController.js.map