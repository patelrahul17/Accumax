"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.listFixedAssets = listFixedAssets;
exports.createFixedAsset = createFixedAsset;
exports.updateFixedAsset = updateFixedAsset;
exports.deleteFixedAsset = deleteFixedAsset;
exports.searchActiveFixedAssets = searchActiveFixedAssets;
exports.runDepreciation = runDepreciation;
exports.disposeFixedAsset = disposeFixedAsset;
const client_1 = require("@prisma/client");
const prisma_1 = require("../lib/prisma");
const tenantScope_1 = require("../lib/tenantScope");
const depreciation_1 = require("../lib/ledger/depreciation");
const ledgerPosting_1 = require("../lib/ledger/ledgerPosting");
function handleUnauthorized(res, err) {
    if (err instanceof tenantScope_1.UnauthorizedError) {
        res.status(err.status).json({ success: false, message: err.message });
        return true;
    }
    return false;
}
function parseDate(value) {
    if (!value)
        return undefined;
    const d = new Date(String(value));
    return Number.isNaN(d.getTime()) ? undefined : d;
}
function periodKey(d) {
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    return `${yyyy}-${mm}`;
}
async function listFixedAssets(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const assets = await prisma_1.prisma.fixedAsset.findMany({
            where: { userId, isDeleted: false },
            orderBy: [{ status: 'asc' }, { acquisitionDate: 'desc' }],
        });
        res.json({ success: true, data: assets });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('listFixedAssets error:', err);
        res.status(500).json({ success: false, message: 'Failed to list fixed assets' });
    }
}
async function createFixedAsset(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { name, cost, salvageValue, usefulLifeMonths, method, acquisitionDate, postAcquisition = false, } = req.body;
        if (!name || !cost || !usefulLifeMonths || !acquisitionDate) {
            res.status(400).json({ success: false, message: 'name, cost, usefulLifeMonths, acquisitionDate are required' });
            return;
        }
        const acqDate = parseDate(acquisitionDate);
        if (!acqDate) {
            res.status(400).json({ success: false, message: 'Invalid acquisitionDate' });
            return;
        }
        const asset = await prisma_1.prisma.$transaction(async (tx) => {
            const created = await tx.fixedAsset.create({
                data: {
                    userId,
                    name,
                    cost: new client_1.Prisma.Decimal(cost),
                    salvageValue: salvageValue ? new client_1.Prisma.Decimal(salvageValue) : new client_1.Prisma.Decimal(0),
                    usefulLifeMonths: Number(usefulLifeMonths),
                    method: method ?? 'STRAIGHT_LINE',
                    acquisitionDate: acqDate,
                },
            });
            if (postAcquisition) {
                await (0, ledgerPosting_1.postAssetAcquisition)(tx, { userId, assetId: created.id, date: acqDate, cost });
            }
            return created;
        });
        res.status(201).json({ success: true, data: asset });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('createFixedAsset error:', err);
        res.status(500).json({ success: false, message: 'Failed to create fixed asset' });
    }
}
async function updateFixedAsset(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const { name, cost, salvageValue, usefulLifeMonths, method, acquisitionDate, } = req.body;
        const existing = await prisma_1.prisma.fixedAsset.findFirst({ where: { id, userId, isDeleted: false } });
        if (!existing) {
            res.status(404).json({ success: false, message: 'Fixed asset not found' });
            return;
        }
        const acqDate = acquisitionDate ? parseDate(acquisitionDate) : undefined;
        if (acquisitionDate && !acqDate) {
            res.status(400).json({ success: false, message: 'Invalid acquisitionDate' });
            return;
        }
        const updated = await prisma_1.prisma.fixedAsset.update({
            where: { id },
            data: {
                ...(name !== undefined && { name }),
                ...(cost !== undefined && { cost: new client_1.Prisma.Decimal(cost) }),
                ...(salvageValue !== undefined && { salvageValue: new client_1.Prisma.Decimal(salvageValue) }),
                ...(usefulLifeMonths !== undefined && { usefulLifeMonths: Number(usefulLifeMonths) }),
                ...(method !== undefined && { method }),
                ...(acqDate !== undefined && { acquisitionDate: acqDate }),
            },
        });
        res.json({ success: true, data: updated });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('updateFixedAsset error:', err);
        res.status(500).json({ success: false, message: 'Failed to update fixed asset' });
    }
}
async function deleteFixedAsset(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const existing = await prisma_1.prisma.fixedAsset.findFirst({ where: { id, userId, isDeleted: false } });
        if (!existing) {
            res.status(404).json({ success: false, message: 'Fixed asset not found' });
            return;
        }
        await prisma_1.prisma.fixedAsset.update({
            where: { id },
            data: { isDeleted: true, status: 'disposed' },
        });
        res.json({ success: true, message: 'Fixed asset deleted' });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('deleteFixedAsset error:', err);
        res.status(500).json({ success: false, message: 'Failed to delete fixed asset' });
    }
}
async function searchActiveFixedAssets(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const q = typeof req.query.q === 'string' ? req.query.q : '';
        const assets = await prisma_1.prisma.fixedAsset.findMany({
            where: {
                userId,
                isDeleted: false,
                status: { in: ['active', 'fully_depreciated'] },
                ...(q ? { name: { contains: q } } : {}),
            },
            select: { id: true, name: true, cost: true, accumulatedDepreciation: true },
            orderBy: { name: 'asc' },
            take: 50,
        });
        res.json({ success: true, data: assets });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('searchActiveFixedAssets error:', err);
        res.status(500).json({ success: false, message: 'Failed to search fixed assets' });
    }
}
async function runDepreciation(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { asOf: asOfRaw } = req.body;
        if (!asOfRaw) {
            res.status(400).json({ success: false, message: 'asOf date is required' });
            return;
        }
        const asOf = parseDate(asOfRaw);
        if (!asOf) {
            res.status(400).json({ success: false, message: 'Invalid asOf date' });
            return;
        }
        const period = periodKey(asOf);
        const assets = await prisma_1.prisma.fixedAsset.findMany({
            where: { userId, status: 'active', isDeleted: false },
        });
        const results = [];
        for (const asset of assets) {
            const due = (0, depreciation_1.depreciationDue)({
                cost: asset.cost,
                salvageValue: asset.salvageValue,
                usefulLifeMonths: asset.usefulLifeMonths,
                acquisitionDate: asset.acquisitionDate,
                accumulatedDepreciation: asset.accumulatedDepreciation,
                lastDepreciatedOn: asset.lastDepreciatedOn,
            }, asOf);
            if (due.months === 0) {
                results.push({ assetId: asset.id, name: asset.name, months: 0, amount: '0', status: asset.status });
                continue;
            }
            const newAccumulated = asset.accumulatedDepreciation.plus(new client_1.Prisma.Decimal(due.amount));
            const depreciableBase = asset.cost.minus(asset.salvageValue);
            const newStatus = newAccumulated.greaterThanOrEqualTo(depreciableBase)
                ? 'fully_depreciated'
                : 'active';
            await prisma_1.prisma.$transaction(async (tx) => {
                await (0, ledgerPosting_1.postDepreciation)(tx, {
                    userId,
                    assetId: asset.id,
                    date: asOf,
                    amount: due.amount,
                    period,
                });
                await tx.fixedAsset.update({
                    where: { id: asset.id },
                    data: {
                        accumulatedDepreciation: newAccumulated,
                        lastDepreciatedOn: asOf,
                        status: newStatus,
                    },
                });
            });
            results.push({ assetId: asset.id, name: asset.name, months: due.months, amount: due.amount, status: newStatus });
        }
        res.json({ success: true, data: { period, results } });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('runDepreciation error:', err);
        res.status(500).json({ success: false, message: 'Failed to run depreciation' });
    }
}
async function disposeFixedAsset(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const { proceeds: proceedsRaw, tax: taxRaw, disposalDate: disposalDateRaw, } = req.body;
        if (proceedsRaw === undefined || proceedsRaw === null || isNaN(Number(proceedsRaw)) || Number(proceedsRaw) < 0) {
            res.status(400).json({ success: false, message: 'proceeds must be a non-negative number' });
            return;
        }
        const grossProceeds = Number(proceedsRaw);
        const tax = taxRaw !== undefined ? Number(taxRaw) : 0;
        if (isNaN(tax) || tax < 0) {
            res.status(400).json({ success: false, message: 'tax must be a non-negative number' });
            return;
        }
        if (tax > grossProceeds) {
            res.status(400).json({ success: false, message: 'tax must not exceed proceeds' });
            return;
        }
        const date = disposalDateRaw ? parseDate(disposalDateRaw) : new Date();
        if (!date) {
            res.status(400).json({ success: false, message: 'Invalid disposalDate' });
            return;
        }
        const asset = await prisma_1.prisma.fixedAsset.findFirst({ where: { id, userId, isDeleted: false } });
        if (!asset) {
            res.status(404).json({ success: false, message: 'Fixed asset not found' });
            return;
        }
        if (asset.status !== 'active' && asset.status !== 'fully_depreciated') {
            res.status(409).json({ success: false, message: `Asset cannot be disposed: status is '${asset.status}'` });
            return;
        }
        const netProceeds = grossProceeds - tax;
        await prisma_1.prisma.$transaction(async (tx) => {
            await (0, ledgerPosting_1.postAssetDisposal)(tx, {
                userId,
                assetId: id,
                date,
                grossProceeds: String(grossProceeds),
                tax: String(tax),
                cost: String(asset.cost),
                accumulatedDepreciation: String(asset.accumulatedDepreciation),
            });
            await tx.fixedAsset.update({
                where: { id },
                data: {
                    status: 'disposed',
                    disposalDate: date,
                    disposalProceeds: new client_1.Prisma.Decimal(netProceeds),
                },
            });
        });
        const updated = await prisma_1.prisma.fixedAsset.findFirst({ where: { id, userId } });
        res.json({ success: true, data: updated });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('disposeFixedAsset error:', err);
        res.status(500).json({ success: false, message: 'Failed to dispose fixed asset' });
    }
}
//# sourceMappingURL=fixedAssetController.js.map