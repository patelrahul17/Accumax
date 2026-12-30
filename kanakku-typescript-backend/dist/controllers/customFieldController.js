"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createCustomField = createCustomField;
exports.updateCustomField = updateCustomField;
exports.getCustomFields = getCustomFields;
exports.getModuleFields = getModuleFields;
exports.getModuleFieldsNew = getModuleFieldsNew;
exports.deleteCustomField = deleteCustomField;
const client_1 = require("@prisma/client");
const prisma_1 = require("../lib/prisma");
async function createCustomField(req, res) {
    try {
        const { moduleId, labelName, fieldSlug, dataType, helpText, isMandatory, showInTable, options, } = req.body;
        const existing = await prisma_1.prisma.customField.findFirst({
            where: {
                moduleId: moduleId,
                fieldSlug: fieldSlug,
                deletedAt: null,
            },
        });
        if (existing) {
            res.status(409).json({
                success: false,
                message: 'Field slug already exists in this module',
            });
            return;
        }
        const field = await prisma_1.prisma.customField.create({
            data: {
                moduleId: moduleId,
                labelName: labelName,
                fieldSlug: fieldSlug,
                fieldTypeId: dataType,
                helpText: helpText ?? '',
                isMandatory: isMandatory ?? false,
                showInTable: showInTable ?? false,
                options: (options ?? client_1.Prisma.JsonNull),
            },
        });
        res.status(201).json({
            success: true,
            message: 'Custom field created successfully',
            data: field,
        });
    }
    catch (err) {
        res.status(500).json({
            success: false,
            message: 'Error creating custom field',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function updateCustomField(req, res) {
    try {
        const { id } = req.params;
        const { moduleId, labelName, fieldSlug, dataType, helpText, isMandatory, showInTable, options, status, } = req.body;
        const field = await prisma_1.prisma.customField.findUnique({ where: { id } });
        if (!field) {
            res.status(404).json({
                success: false,
                message: 'Custom field not found',
            });
            return;
        }
        const checkModuleId = moduleId || field.moduleId;
        const checkSlug = fieldSlug || field.fieldSlug;
        const existing = await prisma_1.prisma.customField.findFirst({
            where: {
                id: { not: id },
                moduleId: checkModuleId,
                fieldSlug: checkSlug,
                deletedAt: null,
            },
        });
        if (existing) {
            res.status(409).json({
                success: false,
                message: 'Field slug already exists in this module',
            });
            return;
        }
        const data = {
            module: { connect: { id: checkModuleId } },
            labelName: labelName || field.labelName,
            fieldSlug: checkSlug,
            fieldType: { connect: { id: dataType || field.fieldTypeId } },
            helpText: helpText ?? field.helpText,
            isMandatory: isMandatory ?? field.isMandatory,
            showInTable: showInTable ?? field.showInTable,
            status: status || field.status,
        };
        if (options !== undefined) {
            data.options = (options ?? client_1.Prisma.JsonNull);
        }
        const updated = await prisma_1.prisma.customField.update({
            where: { id: field.id },
            data,
        });
        res.json({
            success: true,
            message: 'Custom field updated successfully',
            data: updated,
        });
    }
    catch (err) {
        res.status(500).json({
            success: false,
            message: 'Error updating custom field',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function getCustomFields(req, res) {
    try {
        const fields = await prisma_1.prisma.customField.findMany({
            where: { deletedAt: null },
            include: {
                fieldType: true,
                module: true,
            },
            orderBy: { createdAt: 'desc' },
        });
        res.json({
            success: true,
            data: fields.map((field) => ({ ...field, dataType: field.fieldType })),
        });
    }
    catch (err) {
        res.status(500).json({
            success: false,
            message: 'Error fetching fields',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function getModuleFields(req, res) {
    try {
        const page = Number(req.query.page ?? 1);
        const limit = Number(req.query.limit ?? 10);
        const search = (req.query.search ?? '').trim();
        const { moduleId } = req.params;
        const where = {
            moduleId,
            deletedAt: null,
        };
        if (search) {
            where.OR = [
                { labelName: { contains: search } },
                { fieldSlug: { contains: search } },
            ];
        }
        const [total, fields] = await Promise.all([
            prisma_1.prisma.customField.count({ where }),
            prisma_1.prisma.customField.findMany({
                where,
                include: { fieldType: true },
                orderBy: { createdAt: 'desc' },
                skip: (page - 1) * limit,
                take: limit,
            }),
        ]);
        res.status(200).json({
            success: true,
            message: 'Module fields fetched successfully',
            data: {
                fields: fields.map((field) => ({ ...field, dataType: field.fieldType })),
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
            success: false,
            message: 'Error fetching module fields',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function getModuleFieldsNew(req, res) {
    try {
        const { moduleId } = req.params;
        const fields = await prisma_1.prisma.customField.findMany({
            where: {
                moduleId,
                deletedAt: null,
            },
            include: { fieldType: true },
        });
        res.json({
            success: true,
            data: fields.map((field) => ({ ...field, dataType: field.fieldType })),
        });
    }
    catch (err) {
        res.status(500).json({
            success: false,
            message: 'Error fetching module fields',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function deleteCustomField(req, res) {
    try {
        const { id } = req.params;
        const field = await prisma_1.prisma.customField.findUnique({ where: { id } });
        if (!field) {
            res.status(404).json({
                success: false,
                message: 'Field not found',
            });
            return;
        }
        await prisma_1.prisma.customField.update({
            where: { id: field.id },
            data: { deletedAt: new Date() },
        });
        res.json({
            success: true,
            message: 'Custom field deleted successfully',
        });
    }
    catch (err) {
        res.status(500).json({
            success: false,
            message: 'Error deleting field',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
module.exports = {
    createCustomField,
    updateCustomField,
    getCustomFields,
    getModuleFields,
    getModuleFieldsNew,
    deleteCustomField,
};
module.exports.createCustomField = createCustomField;
module.exports.updateCustomField = updateCustomField;
module.exports.getCustomFields = getCustomFields;
module.exports.getModuleFields = getModuleFields;
module.exports.getModuleFieldsNew = getModuleFieldsNew;
module.exports.deleteCustomField = deleteCustomField;
//# sourceMappingURL=customFieldController.js.map