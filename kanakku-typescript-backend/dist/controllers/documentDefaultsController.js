"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getDocumentDefaults = getDocumentDefaults;
exports.updateDocumentDefaults = updateDocumentDefaults;
const prisma_1 = require("../lib/prisma");
const tenantScope_1 = require("../lib/tenantScope");
const VALID_SIGN_TYPES = ['none', 'digitalSignature', 'eSignature'];
function handleUnauthorized(res, err) {
    if (err instanceof tenantScope_1.UnauthorizedError) {
        res.status(err.status).json({ success: false, message: err.message });
        return true;
    }
    return false;
}
async function fetchStoredDefaults() {
    const row = await prisma_1.prisma.generalSetting.findUnique({
        where: { key: 'document_defaults' },
        select: { value: true },
    });
    if (!row)
        return null;
    const v = row.value;
    if (typeof v === 'object' && v !== null && !Array.isArray(v)) {
        return v;
    }
    return null;
}
async function fetchDefaultCurrencyCode() {
    const currency = await prisma_1.prisma.currency.findFirst({
        where: { isDefault: true, isDeleted: false },
        select: { code: true },
    });
    return currency?.code ?? null;
}
async function buildResponse(stored) {
    const currencyFallback = await fetchDefaultCurrencyCode();
    const signTypeRaw = stored?.defaultSignType;
    const defaultSignType = typeof signTypeRaw === 'string' &&
        VALID_SIGN_TYPES.includes(signTypeRaw)
        ? signTypeRaw
        : 'none';
    const paymentRaw = stored?.paymentTermsDays;
    let paymentTermsDays = null;
    if (typeof paymentRaw === 'number' && paymentRaw >= 0) {
        paymentTermsDays = paymentRaw;
    }
    else if (typeof paymentRaw === 'string') {
        const n = Number(paymentRaw);
        if (!isNaN(n) && n >= 0)
            paymentTermsDays = n;
    }
    const sigIdRaw = stored?.defaultSignatureId;
    const defaultSignatureId = typeof sigIdRaw === 'string' && sigIdRaw.length > 0 ? sigIdRaw : null;
    const defaultCurrencyCodeRaw = stored?.defaultCurrencyCode;
    const defaultCurrencyCode = typeof defaultCurrencyCodeRaw === 'string' && defaultCurrencyCodeRaw.length > 0
        ? defaultCurrencyCodeRaw
        : currencyFallback;
    return {
        defaultCurrencyCode,
        defaultSignType,
        defaultSignatureId,
        paymentTermsDays,
        defaultNotes: typeof stored?.defaultNotes === 'string' ? stored.defaultNotes : '',
        defaultTerms: typeof stored?.defaultTerms === 'string' ? stored.defaultTerms : '',
    };
}
async function getDocumentDefaults(req, res) {
    try {
        (0, tenantScope_1.requireUserId)(req);
        const stored = await fetchStoredDefaults();
        const data = await buildResponse(stored);
        res.status(200).json({ success: true, data });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('Error fetching document defaults:', err);
        res.status(500).json({
            success: false,
            message: 'Error fetching document defaults',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function updateDocumentDefaults(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const body = req.body;
        if ('defaultSignType' in body) {
            if (!VALID_SIGN_TYPES.includes(body.defaultSignType)) {
                res.status(400).json({
                    success: false,
                    message: `defaultSignType must be one of: ${VALID_SIGN_TYPES.join(', ')}`,
                });
                return;
            }
        }
        let paymentTermsDays;
        if ('paymentTermsDays' in body) {
            const raw = body.paymentTermsDays;
            if (raw === null || raw === undefined || raw === '') {
                paymentTermsDays = null;
            }
            else {
                const n = Number(raw);
                if (isNaN(n) || n < 0) {
                    res.status(400).json({
                        success: false,
                        message: 'paymentTermsDays must be a non-negative number or null',
                    });
                    return;
                }
                paymentTermsDays = Math.floor(n);
            }
        }
        const existing = await fetchStoredDefaults();
        const merged = { ...(existing ?? {}) };
        const allowedFields = [
            'defaultCurrencyCode',
            'defaultSignType',
            'defaultSignatureId',
            'defaultNotes',
            'defaultTerms',
        ];
        for (const field of allowedFields) {
            if (field in body) {
                merged[field] = body[field];
            }
        }
        if ('paymentTermsDays' in body) {
            merged['paymentTermsDays'] = paymentTermsDays ?? null;
        }
        await prisma_1.prisma.generalSetting.upsert({
            where: { key: 'document_defaults' },
            create: {
                key: 'document_defaults',
                groupSlug: 'documents',
                value: merged,
                createdBy: userId,
                updatedBy: userId,
            },
            update: {
                groupSlug: 'documents',
                value: merged,
                updatedBy: userId,
            },
        });
        const data = await buildResponse(merged);
        res.status(200).json({ success: true, data });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('Error updating document defaults:', err);
        res.status(500).json({
            success: false,
            message: 'Error updating document defaults',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
module.exports = { getDocumentDefaults, updateDocumentDefaults };
module.exports.getDocumentDefaults = getDocumentDefaults;
module.exports.updateDocumentDefaults = updateDocumentDefaults;
//# sourceMappingURL=documentDefaultsController.js.map