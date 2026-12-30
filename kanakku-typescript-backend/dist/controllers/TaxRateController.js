"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getAllTaxRates = getAllTaxRates;
exports.getTaxRateById = getTaxRateById;
exports.createTaxRate = createTaxRate;
exports.updateTaxRate = updateTaxRate;
exports.deleteTaxRate = deleteTaxRate;
exports.suggestForLine = suggestForLine;
exports.resolveLine = resolveLine;
const client_1 = require("@prisma/client");
const prisma_1 = require("../lib/prisma");
const tenantScope_1 = require("../lib/tenantScope");
const taxEngine_1 = require("../lib/taxEngine");
function formatTaxRate(r) {
    return {
        id: r.id,
        name: r.name,
        rate: Number(r.rate),
        regime: r.regime,
        taxKind: r.taxKind,
        countryId: r.countryId,
        stateId: r.stateId,
        isActive: r.isActive,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
    };
}
async function getAllTaxRates(req, res) {
    try {
        (0, tenantScope_1.requireUserId)(req);
        const page = Math.max(1, parseInt(req.query.page ?? '1', 10));
        const limit = Math.min(100, Math.max(1, parseInt(req.query.limit ?? '10', 10)));
        const search = (req.query.search ?? '').trim();
        const regimeFilter = req.query.regime;
        const activeFilter = req.query.isActive;
        const where = { ...(0, tenantScope_1.tenantScope)(req) };
        if (regimeFilter && ['GST_INDIA', 'VAT_GENERIC', 'US_SALES_TAX', 'NONE'].includes(regimeFilter)) {
            where.regime = regimeFilter;
        }
        if (activeFilter === 'true' || activeFilter === 'false') {
            where.isActive = activeFilter === 'true';
        }
        if (search) {
            where.name = { contains: search };
        }
        const [rows, total] = await Promise.all([
            prisma_1.prisma.taxRate.findMany({
                where,
                orderBy: { createdAt: 'desc' },
                skip: (page - 1) * limit,
                take: limit,
            }),
            prisma_1.prisma.taxRate.count({ where }),
        ]);
        res.json({
            success: true,
            data: {
                taxRates: rows.map(formatTaxRate),
                pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
            },
        });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('getAllTaxRates error:', err);
        res.status(500).json({ success: false, message: 'Failed to list tax rates' });
    }
}
async function getTaxRateById(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const row = await prisma_1.prisma.taxRate.findFirst({
            where: { id, userId, isDeleted: false },
        });
        if (!row) {
            res.status(404).json({ success: false, message: 'Tax rate not found' });
            return;
        }
        res.json({ success: true, data: { taxRate: { ...formatTaxRate(row) } } });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('getTaxRateById error:', err);
        res.status(500).json({ success: false, message: 'Failed to load tax rate' });
    }
}
async function createTaxRate(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const body = req.body;
        const created = await prisma_1.prisma.taxRate.create({
            data: {
                name: body.name,
                rate: new client_1.Prisma.Decimal(Number(body.rate)),
                regime: body.regime,
                taxKind: body.taxKind ?? null,
                countryId: body.countryId ?? null,
                stateId: body.stateId ?? null,
                isActive: body.isActive === undefined ? true : body.isActive === true || body.isActive === 'true',
                userId,
            },
        });
        res.status(201).json({
            success: true,
            message: 'Tax rate created',
            data: { taxRate: { ...formatTaxRate(created) } },
        });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('createTaxRate error:', err);
        res.status(500).json({ success: false, message: 'Failed to create tax rate' });
    }
}
async function updateTaxRate(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const body = req.body;
        const existing = await prisma_1.prisma.taxRate.findFirst({ where: { id, userId, isDeleted: false } });
        if (!existing) {
            res.status(404).json({ success: false, message: 'Tax rate not found' });
            return;
        }
        const data = {};
        if (body.name !== undefined)
            data.name = body.name;
        if (body.rate !== undefined)
            data.rate = new client_1.Prisma.Decimal(Number(body.rate));
        if (body.regime !== undefined)
            data.regime = body.regime;
        if (body.taxKind !== undefined)
            data.taxKind = body.taxKind ?? null;
        if (body.countryId !== undefined) {
            data.country = body.countryId ? { connect: { id: body.countryId } } : { disconnect: true };
        }
        if (body.stateId !== undefined) {
            data.state = body.stateId ? { connect: { id: body.stateId } } : { disconnect: true };
        }
        if (body.isActive !== undefined)
            data.isActive = body.isActive === true || body.isActive === 'true';
        const updated = await prisma_1.prisma.taxRate.update({ where: { id }, data });
        res.json({
            success: true,
            message: 'Tax rate updated',
            data: { taxRate: { ...formatTaxRate(updated) } },
        });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('updateTaxRate error:', err);
        res.status(500).json({ success: false, message: 'Failed to update tax rate' });
    }
}
async function deleteTaxRate(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const existing = await prisma_1.prisma.taxRate.findFirst({ where: { id, userId, isDeleted: false } });
        if (!existing) {
            res.status(404).json({ success: false, message: 'Tax rate not found' });
            return;
        }
        await prisma_1.prisma.taxRate.update({ where: { id }, data: { isDeleted: true } });
        res.json({ success: true, message: 'Tax rate deleted' });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('deleteTaxRate error:', err);
        res.status(500).json({ success: false, message: 'Failed to delete tax rate' });
    }
}
async function suggestForLine(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const body = req.body;
        const company = await prisma_1.prisma.companySettings.findUnique({ where: { userId } });
        if (!company) {
            res.status(400).json({ success: false, message: 'Company settings not configured. Set tax regime first.' });
            return;
        }
        let customerCountryId = null;
        let customerStateId = null;
        if (body.customerId) {
            const customer = await prisma_1.prisma.customer.findFirst({
                where: { id: body.customerId, userId, isDeleted: false },
                select: { billingAddress: true, shippingAddress: true },
            });
            const addr = customer?.billingAddress ?? null;
            customerCountryId = addr?.countryId ?? null;
            customerStateId = addr?.stateId ?? null;
        }
        const library = await prisma_1.prisma.taxRate.findMany({
            where: { userId, isDeleted: false, isActive: true, regime: company.taxRegime },
        });
        const suggested = (0, taxEngine_1.suggestTaxesForLine)({
            regime: company.taxRegime,
            companyCountryId: company.countryId ?? null,
            companyStateId: company.stateId ?? null,
            customerCountryId,
            customerStateId,
            libraryRates: library,
        });
        res.json({
            success: true,
            data: { taxRates: suggested.map(formatTaxRate) },
        });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('suggestForLine error:', err);
        res.status(500).json({ success: false, message: 'Failed to suggest taxes' });
    }
}
async function resolveLine(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const body = req.body;
        if (body.taxGroupId === undefined || body.taxGroupId === null || body.taxGroupId === '') {
            res.status(400).json({ success: false, message: 'taxGroupId is required' });
            return;
        }
        const taxableAmount = Number(body.taxableAmount);
        if (body.taxableAmount === undefined || body.taxableAmount === null || isNaN(taxableAmount)) {
            res.status(400).json({ success: false, message: 'taxableAmount must be a number' });
            return;
        }
        if (taxableAmount < 0) {
            res.status(400).json({ success: false, message: 'taxableAmount must be >= 0' });
            return;
        }
        const company = await prisma_1.prisma.companySettings.findUnique({ where: { userId } });
        if (!company) {
            res.status(400).json({ success: false, message: 'Company settings not configured. Set tax regime first.' });
            return;
        }
        const taxGroup = await prisma_1.prisma.taxGroup.findUnique({
            where: { id: body.taxGroupId },
            include: { tax_rates: true },
        });
        if (!taxGroup) {
            res.status(404).json({ success: false, message: 'Tax group not found' });
            return;
        }
        const memberRates = taxGroup.tax_rates;
        const regime = memberRates.find((r) => r.regime !== null)?.regime ??
            company.taxRegime;
        const groupRateIds = memberRates.map((r) => r.id);
        let partyCountryId = null;
        let partyStateId = null;
        let partyStateMissing = true;
        if (body.customerId) {
            const customer = await prisma_1.prisma.customer.findFirst({
                where: { id: body.customerId, userId, isDeleted: false },
                select: { billingAddress: true },
            });
            if (!customer) {
                res.status(404).json({ success: false, message: 'Customer not found' });
                return;
            }
            const addr = customer?.billingAddress ?? null;
            partyCountryId = addr?.countryId ?? null;
            partyStateId = addr?.stateId ?? null;
            if (partyStateId !== null && partyCountryId === null) {
                partyCountryId = company.countryId ?? null;
            }
            partyStateMissing = partyStateId === null;
        }
        else if (body.supplierId) {
            const supplier = await prisma_1.prisma.supplier.findFirst({
                where: { id: body.supplierId, user_id: userId, isDeleted: false },
                select: { id: true, stateId: true, countryId: true },
            });
            if (!supplier) {
                res.status(404).json({ success: false, message: 'Supplier not found' });
                return;
            }
            partyStateId = supplier.stateId ?? null;
            partyCountryId = supplier.countryId ?? null;
            if (partyStateId !== null && partyCountryId === null) {
                partyCountryId = company.countryId ?? null;
            }
            partyStateMissing = partyStateId === null;
        }
        const library = await prisma_1.prisma.taxRate.findMany({
            where: { userId, isDeleted: false, isActive: true, regime: company.taxRegime },
        });
        const { taxes, totalTax } = (0, taxEngine_1.resolveLineTaxes)({
            taxableAmount,
            regime,
            companyCountryId: company.countryId ?? null,
            companyStateId: company.stateId ?? null,
            partyCountryId,
            partyStateId,
            libraryRates: library,
            groupRateIds,
        });
        res.json({
            success: true,
            data: { taxes, totalTax, partyStateMissing },
        });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('resolveLine error:', err);
        res.status(500).json({ success: false, message: 'Failed to resolve line taxes' });
    }
}
const handlers = {
    getAllTaxRates,
    getTaxRateById,
    createTaxRate,
    updateTaxRate,
    deleteTaxRate,
    suggestForLine,
    resolveLine,
};
module.exports = handlers;
module.exports.default = handlers;
//# sourceMappingURL=TaxRateController.js.map