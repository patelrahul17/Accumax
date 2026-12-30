"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.listExchangeRates = listExchangeRates;
exports.createExchangeRate = createExchangeRate;
exports.deleteExchangeRate = deleteExchangeRate;
const client_1 = require("@prisma/client");
const prisma_1 = require("../../lib/prisma");
const tenantScope_1 = require("../../lib/tenantScope");
function handleUnauthorized(res, err) {
    if (err instanceof tenantScope_1.UnauthorizedError) {
        res.status(err.status).json({ success: false, message: err.message });
        return true;
    }
    return false;
}
async function listExchangeRates(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { fromCurrency, toCurrency } = req.query;
        const where = { userId };
        if (fromCurrency)
            where.fromCurrency = fromCurrency;
        if (toCurrency)
            where.toCurrency = toCurrency;
        const rates = await prisma_1.prisma.exchangeRate.findMany({
            where,
            orderBy: [{ fromCurrency: 'asc' }, { toCurrency: 'asc' }, { asOfDate: 'desc' }],
        });
        res.status(200).json({ success: true, data: rates });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('listExchangeRates error:', err);
        res.status(500).json({
            success: false,
            message: 'Error fetching exchange rates',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function createExchangeRate(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { fromCurrency, toCurrency, rate, asOfDate } = req.body;
        if (!fromCurrency || !toCurrency || rate == null || !asOfDate) {
            res.status(400).json({
                success: false,
                message: 'fromCurrency, toCurrency, rate, and asOfDate are required',
            });
            return;
        }
        let parsedRate;
        try {
            parsedRate = new client_1.Prisma.Decimal(String(rate));
            if (parsedRate.lte(0))
                throw new Error('non-positive');
        }
        catch {
            res.status(400).json({ success: false, message: 'rate must be a positive number' });
            return;
        }
        const parsedDate = new Date(asOfDate);
        if (Number.isNaN(parsedDate.getTime())) {
            res.status(400).json({ success: false, message: 'asOfDate is not a valid date' });
            return;
        }
        const created = await prisma_1.prisma.exchangeRate.create({
            data: {
                userId,
                fromCurrency: fromCurrency.toUpperCase(),
                toCurrency: toCurrency.toUpperCase(),
                rate: parsedRate,
                asOfDate: parsedDate,
            },
        });
        res.status(201).json({ success: true, data: created });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('createExchangeRate error:', err);
        res.status(500).json({
            success: false,
            message: 'Error creating exchange rate',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function deleteExchangeRate(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const existing = await prisma_1.prisma.exchangeRate.findUnique({ where: { id } });
        if (!existing || existing.userId !== userId) {
            res.status(404).json({ success: false, message: 'Exchange rate not found' });
            return;
        }
        await prisma_1.prisma.exchangeRate.delete({ where: { id } });
        res.status(200).json({ success: true, data: { id } });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('deleteExchangeRate error:', err);
        res.status(500).json({
            success: false,
            message: 'Error deleting exchange rate',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
module.exports = { listExchangeRates, createExchangeRate, deleteExchangeRate };
module.exports.listExchangeRates = listExchangeRates;
module.exports.createExchangeRate = createExchangeRate;
module.exports.deleteExchangeRate = deleteExchangeRate;
//# sourceMappingURL=exchangeRateController.js.map