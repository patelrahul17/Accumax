"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.insertCustomFieldValues = insertCustomFieldValues;
exports.readCustomFieldValues = readCustomFieldValues;
async function insertCustomFieldValues(tx, { module, recordId, customFields, files, userId }) {
    let parsed = [];
    if (typeof customFields === 'string') {
        try {
            parsed = JSON.parse(customFields);
        }
        catch {
            throw new Error('Invalid customFields payload');
        }
    }
    else if (Array.isArray(customFields)) {
        parsed = customFields;
    }
    await tx.customFieldValue.deleteMany({ where: { module, recordId } });
    if (parsed.length === 0)
        return;
    const records = parsed.map((entry) => {
        let value = entry.value ?? '';
        const fileMatch = files.find((f) => f.fieldname === `customField_${entry.fieldId}`);
        if (fileMatch)
            value = fileMatch.path;
        return {
            customFieldId: entry.fieldId,
            module,
            recordId,
            value,
            createdBy: userId,
        };
    });
    await tx.customFieldValue.createMany({ data: records });
}
async function readCustomFieldValues(prisma, { module, recordId, moduleSlug }) {
    const mod = await prisma.module.findFirst({ where: { moduleSlug } });
    if (!mod)
        return {};
    const fields = await prisma.customField.findMany({
        where: { moduleId: mod.id, deletedAt: null },
        select: { id: true, fieldSlug: true },
    });
    const customValues = await prisma.customFieldValue.findMany({
        where: { module, recordId },
    });
    const customValueMap = {};
    customValues.forEach((v) => {
        customValueMap[v.customFieldId] = v.value;
    });
    const result = {};
    fields.forEach((field) => {
        result[field.fieldSlug] = customValueMap[field.id] ?? null;
    });
    return result;
}
//# sourceMappingURL=customFieldValues.js.map