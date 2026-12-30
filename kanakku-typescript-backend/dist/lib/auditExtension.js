"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DENYLIST = void 0;
exports.isAuditable = isAuditable;
exports.buildAuditRecord = buildAuditRecord;
exports.auditExtension = auditExtension;
const client_1 = require("@prisma/client");
const auditContext_1 = require("./auditContext");
const auditDiff_1 = require("./auditDiff");
const auditLabels_1 = require("./auditLabels");
exports.DENYLIST = new Set([
    'AuditLog',
    'AiUsageLog',
    'AiExtractionJob',
    'AiChatSession',
    'AiChatMessage',
    'LoginActivity',
]);
const WRITE_OPS = new Set([
    'create', 'createMany',
    'update', 'updateMany',
    'upsert',
    'delete', 'deleteMany',
]);
function isAuditable(model, operation) {
    if (!model || exports.DENYLIST.has(model))
        return false;
    return WRITE_OPS.has(operation);
}
function actionFor(operation) {
    if (operation.startsWith('create'))
        return 'CREATE';
    if (operation.startsWith('delete'))
        return 'DELETE';
    return 'UPDATE';
}
const isBulk = (op) => op.endsWith('Many');
function lowerFirst(s) {
    return s.charAt(0).toLowerCase() + s.slice(1);
}
function buildAuditRecord({ model, operation, ctx, before, result }) {
    const effectiveOperation = operation === 'upsert' && before == null ? 'create' : operation;
    const action = actionFor(effectiveOperation);
    const userName = ctx?.userName ?? 'system';
    const base = {
        entityType: model,
        userId: ctx?.userId ?? null,
        userName,
        ipAddress: ctx?.ipAddress ?? null,
        userAgent: ctx?.userAgent ?? null,
    };
    if (isBulk(operation)) {
        const count = typeof result?.count === 'number' ? result.count : null;
        const verb = action === 'DELETE' ? 'Deleted' : action === 'CREATE' ? 'Created' : 'Updated';
        return {
            ...base, action, entityId: null, entityLabel: null,
            affectedCount: count, changes: null,
            summary: `${verb} ${count ?? 'multiple'} ${model} records`,
        };
    }
    const record = (result ?? before ?? {});
    const entityId = record.id != null ? String(record.id) : null;
    const entityLabel = (0, auditLabels_1.resolveEntityLabel)(model, record);
    let changes;
    if (action === 'CREATE') {
        changes = (0, auditDiff_1.redactChanges)((0, auditDiff_1.computeDiff)(null, record));
    }
    else if (action === 'DELETE') {
        changes = (0, auditDiff_1.redactChanges)((0, auditDiff_1.computeDiff)(before, null));
    }
    else {
        changes = (0, auditDiff_1.redactChanges)((0, auditDiff_1.computeDiff)(before, result));
    }
    const verb = action === 'CREATE' ? 'Created' : action === 'DELETE' ? 'Deleted' : 'Updated';
    const labelPart = entityLabel ? ` ${entityLabel}` : '';
    return {
        ...base, action, entityId, entityLabel,
        affectedCount: null, changes,
        summary: `${verb} ${model}${labelPart}`,
    };
}
function auditExtension(base) {
    return client_1.Prisma.defineExtension({
        name: 'audit-log',
        query: {
            $allModels: {
                async $allOperations({ model, operation, args, query }) {
                    if (!isAuditable(model, operation)) {
                        return query(args);
                    }
                    let before = null;
                    const needsBefore = ['update', 'delete', 'upsert'].includes(operation);
                    if (needsBefore && args?.where) {
                        try {
                            before = await base[lowerFirst(model)].findFirst({
                                where: args.where,
                            });
                        }
                        catch {
                            before = null;
                        }
                    }
                    const result = await query(args);
                    try {
                        const rec = buildAuditRecord({
                            model: model, operation, ctx: (0, auditContext_1.getAuditContext)(), before, result,
                        });
                        await base.auditLog.create({
                            data: { ...rec, changes: rec.changes ?? undefined },
                        });
                    }
                    catch (err) {
                        console.error('[audit] failed to write AuditLog:', err);
                    }
                    return result;
                },
            },
        },
    });
}
module.exports = { DENYLIST: exports.DENYLIST, isAuditable, buildAuditRecord, auditExtension };
module.exports.DENYLIST = exports.DENYLIST;
module.exports.isAuditable = isAuditable;
module.exports.buildAuditRecord = buildAuditRecord;
module.exports.auditExtension = auditExtension;
//# sourceMappingURL=auditExtension.js.map