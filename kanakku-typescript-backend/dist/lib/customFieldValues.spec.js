"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const client_1 = require("@prisma/client");
const customFieldValues_1 = require("./customFieldValues");
function fakeTx() {
    const calls = { deleted: null, created: null };
    return {
        calls,
        customFieldValue: {
            deleteMany: vitest_1.vi.fn(async (a) => { calls.deleted = a; }),
            createMany: vitest_1.vi.fn(async (a) => { calls.created = a; }),
        },
    };
}
(0, vitest_1.describe)('insertCustomFieldValues', () => {
    (0, vitest_1.it)('maps fieldId->customFieldId, sets module/recordId/value, deletes first', async () => {
        const tx = fakeTx();
        await (0, customFieldValues_1.insertCustomFieldValues)(tx, {
            module: client_1.CustomFieldValueModule.product, recordId: 'p1', userId: 'u1', files: [],
            customFields: [{ fieldId: 'cf1', value: 'red' }, { fieldId: 'cf2', value: '5' }],
        });
        (0, vitest_1.expect)(tx.calls.deleted).toEqual({ where: { module: client_1.CustomFieldValueModule.product, recordId: 'p1' } });
        (0, vitest_1.expect)(tx.calls.created.data).toEqual([
            { customFieldId: 'cf1', module: client_1.CustomFieldValueModule.product, recordId: 'p1', value: 'red', createdBy: 'u1' },
            { customFieldId: 'cf2', module: client_1.CustomFieldValueModule.product, recordId: 'p1', value: '5', createdBy: 'u1' },
        ]);
    });
    (0, vitest_1.it)('accepts a JSON string for customFields', async () => {
        const tx = fakeTx();
        await (0, customFieldValues_1.insertCustomFieldValues)(tx, {
            module: client_1.CustomFieldValueModule.brand, recordId: 'b1', userId: 'u1', files: [],
            customFields: JSON.stringify([{ fieldId: 'cf9', value: 'x' }]),
        });
        (0, vitest_1.expect)(tx.calls.created.data[0]).toMatchObject({ customFieldId: 'cf9', module: client_1.CustomFieldValueModule.brand, recordId: 'b1', value: 'x' });
    });
    (0, vitest_1.it)('uses file path for file-type field (customField_<fieldId>)', async () => {
        const tx = fakeTx();
        await (0, customFieldValues_1.insertCustomFieldValues)(tx, {
            module: client_1.CustomFieldValueModule.unit, recordId: 'u9', userId: 'u1',
            files: [{ fieldname: 'customField_cf3', path: 'uploads/x.png' }],
            customFields: [{ fieldId: 'cf3', value: '' }],
        });
        (0, vitest_1.expect)(tx.calls.created.data[0].value).toBe('uploads/x.png');
    });
    (0, vitest_1.it)('no-ops cleanly on empty customFields', async () => {
        const tx = fakeTx();
        await (0, customFieldValues_1.insertCustomFieldValues)(tx, { module: client_1.CustomFieldValueModule.product, recordId: 'p2', userId: 'u1', files: [], customFields: [] });
        (0, vitest_1.expect)(tx.calls.deleted).toBeTruthy();
        (0, vitest_1.expect)(tx.customFieldValue.createMany).not.toHaveBeenCalled();
    });
    (0, vitest_1.it)('malformed JSON string throws and does NOT call deleteMany', async () => {
        const tx = fakeTx();
        await (0, vitest_1.expect)((0, customFieldValues_1.insertCustomFieldValues)(tx, {
            module: client_1.CustomFieldValueModule.product, recordId: 'p3', userId: 'u1', files: [],
            customFields: '{not valid json',
        })).rejects.toThrow('Invalid customFields payload');
        (0, vitest_1.expect)(tx.customFieldValue.deleteMany).not.toHaveBeenCalled();
    });
});
//# sourceMappingURL=customFieldValues.spec.js.map