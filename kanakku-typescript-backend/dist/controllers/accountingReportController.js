"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getIncomeStats = getIncomeStats;
exports.getPurchaseReport = getPurchaseReport;
exports.getPaymentSummaryReport = getPaymentSummaryReport;
const prisma_1 = require("../lib/prisma");
const tenantScope_1 = require("../lib/tenantScope");
const contactIdentity_1 = require("../lib/contacts/contactIdentity");
function handleUnauthorized(res, err) {
    if (err instanceof tenantScope_1.UnauthorizedError) {
        res.status(err.status).json({ success: false, message: err.message });
        return true;
    }
    return false;
}
function asNumber(value, fallback = 0) {
    if (value === null || value === undefined)
        return fallback;
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
}
function parseDate(value) {
    if (!value)
        return null;
    const d = new Date(String(value));
    return Number.isNaN(d.getTime()) ? null : d;
}
const formatAmount = (amount) => Number(amount.toFixed(2));
const calculateChange = (previous, current) => {
    if (previous === 0 && current === 0)
        return { change: '0.00', trend: 'equal' };
    if (previous === 0)
        return { change: '100.00', trend: 'up' };
    const change = (((current - previous) / previous) * 100).toFixed(2);
    let trend = 'equal';
    if (Number(change) > 0)
        trend = 'up';
    else if (Number(change) < 0)
        trend = 'down';
    return { change, trend };
};
function sumInvoiceItems(items) {
    if (!Array.isArray(items))
        return 0;
    return items.reduce((acc, i) => acc + asNumber(i?.amount, 0), 0);
}
async function getIncomeStats(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { page = '1', limit = '10', startDate, endDate, search, } = req.query;
        const pageN = Number(page);
        const limitN = Number(limit);
        const skip = (pageN - 1) * limitN;
        const now = new Date();
        const startOfCurrentMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
        const startOfPreviousMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
        const endOfPreviousMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0, 23, 59, 59, 999));
        const baseFilter = { isVoided: false, invoice: { userId } };
        const startD = parseDate(startDate);
        const endD = parseDate(endDate);
        if (startD && endD) {
            baseFilter.received_on = { gte: startD, lte: endD };
        }
        if (search) {
            baseFilter.OR = [
                { invoice: { invoiceNumber: { contains: search } } },
                { invoice: { referenceNo: { contains: search } } },
                { invoice: { customer: { name: { contains: search } } } },
                { invoice: { contact: { organisation: { contains: search } } } },
                { invoice: { contact: { firstName: { contains: search } } } },
                { invoice: { contact: { lastName: { contains: search } } } },
            ];
        }
        const invoicePopulate = {
            invoice: {
                select: {
                    id: true,
                    invoiceNumber: true,
                    referenceNo: true,
                    items: true,
                    customer: {
                        select: { id: true, name: true, email: true, phone: true, image: true },
                    },
                    contact: {
                        select: {
                            id: true, firstName: true, lastName: true, organisation: true,
                            email: true, mobile: true, telephone: true, image: true,
                        },
                    },
                    billToContact: {
                        select: {
                            id: true, firstName: true, lastName: true, organisation: true,
                            email: true, mobile: true, telephone: true, image: true,
                        },
                    },
                },
            },
            paymentMode: { select: { id: true, name: true, slug: true, status: true } },
        };
        const [currentPayments, previousPayments, allPayments, totalRecords] = await Promise.all([
            prisma_1.prisma.invoicePayment.findMany({
                where: { ...baseFilter, received_on: { gte: startOfCurrentMonth } },
                include: invoicePopulate,
            }),
            prisma_1.prisma.invoicePayment.findMany({
                where: {
                    ...baseFilter,
                    received_on: { gte: startOfPreviousMonth, lte: endOfPreviousMonth },
                },
                include: invoicePopulate,
            }),
            prisma_1.prisma.invoicePayment.findMany({
                where: baseFilter,
                include: invoicePopulate,
                orderBy: { createdAt: 'desc' },
                skip,
                take: limitN,
            }),
            prisma_1.prisma.invoicePayment.count({ where: baseFilter }),
        ]);
        const currentTotal = currentPayments.reduce((sum, p) => sum + asNumber(p.amount, 0), 0);
        const previousTotal = previousPayments.reduce((sum, p) => sum + asNumber(p.amount, 0), 0);
        const currentProductSales = currentPayments.reduce((sum, payment) => {
            if (!payment.invoice)
                return sum;
            return sum + sumInvoiceItems(payment.invoice.items);
        }, 0);
        const previousProductSales = previousPayments.reduce((sum, payment) => {
            if (!payment.invoice)
                return sum;
            return sum + sumInvoiceItems(payment.invoice.items);
        }, 0);
        const currentServiceRevenue = 0;
        const previousServiceRevenue = 0;
        const currentOtherRevenue = 0;
        const previousOtherRevenue = 0;
        const totalChange = calculateChange(previousTotal, currentTotal);
        const productChange = calculateChange(previousProductSales, currentProductSales);
        const serviceChange = calculateChange(previousServiceRevenue, currentServiceRevenue);
        const otherChange = calculateChange(previousOtherRevenue, currentOtherRevenue);
        const transactions = allPayments.map((payment) => {
            const invoice = payment.invoice;
            const party = invoice?.contact ?? invoice?.billToContact ?? null;
            const legacy = invoice?.customer;
            const partyName = (party ? (0, contactIdentity_1.resolveDisplayName)(party) : '') || legacy?.name || '';
            const partyImage = party?.image || legacy?.image || '';
            return {
                id: payment.id,
                invoiceNumber: invoice?.invoiceNumber || '',
                customer: {
                    name: partyName,
                    email: party?.email || legacy?.email || '',
                    phone: party?.mobile || party?.telephone || legacy?.phone || '',
                    image: partyImage ? `${process.env.BASE_URL ?? ''}/${partyImage}` : '',
                },
                paidDate: payment.received_on,
                amount: formatAmount(asNumber(payment.amount, 0)),
                currencyCode: payment.currencyCode ?? null,
                paymentMode: payment.paymentMode
                    ? {
                        id: payment.paymentMode.id,
                        name: payment.paymentMode.name,
                        slug: payment.paymentMode.slug,
                        status: payment.paymentMode.status,
                    }
                    : null,
                referenceNo: invoice?.referenceNo || '',
                createdAt: payment.createdAt,
            };
        });
        res.status(200).json({
            success: true,
            message: 'Product and Total Income data fetched successfully',
            filters: {
                startDate: startDate || null,
                endDate: endDate || null,
                search: search || null,
            },
            data: {
                product_sales: {
                    previousMonthAmount: formatAmount(previousProductSales),
                    currentMonthAmount: formatAmount(currentProductSales),
                    percentage: +Number(productChange.change || 0).toFixed(),
                    trend: productChange.trend,
                },
                total_income: {
                    previousMonthAmount: formatAmount(previousTotal),
                    currentMonthAmount: formatAmount(currentTotal),
                    percentage: +Number(totalChange.change || 0).toFixed(),
                    trend: totalChange.trend,
                },
                service_revenue: {
                    previousMonthAmount: formatAmount(previousServiceRevenue),
                    currentMonthAmount: formatAmount(currentServiceRevenue),
                    percentage: +Number(serviceChange.change || 0).toFixed(),
                    trend: serviceChange.trend,
                },
                other_revenue: {
                    previousMonthAmount: formatAmount(previousOtherRevenue),
                    currentMonthAmount: formatAmount(currentOtherRevenue),
                    percentage: +Number(otherChange.change || 0).toFixed(),
                    trend: otherChange.trend,
                },
            },
            records: transactions,
            pagination: {
                total: totalRecords,
                page: pageN,
                limit: limitN,
                totalPages: Math.ceil(totalRecords / limitN),
            },
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('Error fetching income stats:', err);
        res.status(500).json({
            message: 'Failed to fetch income statistics',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function getPurchaseReport(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { startDate, endDate, search, paymentMode, page = '1', limit = '10', } = req.query;
        const pageN = Number(page);
        const limitN = Number(limit);
        const skip = (pageN - 1) * limitN;
        const now = new Date();
        const startOfCurrentMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
        const startOfPreviousMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
        const endOfPreviousMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0, 23, 59, 59, 999));
        const filters = {
            isDeleted: false,
            isVoided: false,
            purchase: { userId },
        };
        const startD = parseDate(startDate);
        const endD = parseDate(endDate);
        if (startD || endD) {
            const dateFilter = {};
            if (startD)
                dateFilter.gte = startD;
            if (endD)
                dateFilter.lte = endD;
            filters.paymentDate = dateFilter;
        }
        if (paymentMode) {
            filters.paymentModeId = paymentMode;
        }
        if (search) {
            filters.OR = [
                { paymentId: { contains: search } },
                { referenceNumber: { contains: search } },
            ];
        }
        const supplierInclude = {
            purchase: true,
            contact: {
                select: {
                    id: true,
                    firstName: true,
                    lastName: true,
                    organisation: true,
                    email: true,
                    mobile: true,
                    telephone: true,
                    image: true,
                },
            },
            supplier: {
                select: {
                    supplier_name: true,
                    supplier_email: true,
                    profileImage: true,
                },
            },
            paymentMode: { select: { id: true, name: true, slug: true, status: true } },
        };
        const [currentPayments, previousPayments, allPayments, totalRecords] = await Promise.all([
            prisma_1.prisma.supplierPayment.findMany({
                where: { ...filters, paymentDate: { gte: startOfCurrentMonth } },
                orderBy: { paymentDate: 'desc' },
                include: supplierInclude,
            }),
            prisma_1.prisma.supplierPayment.findMany({
                where: {
                    ...filters,
                    paymentDate: { gte: startOfPreviousMonth, lte: endOfPreviousMonth },
                },
                orderBy: { paymentDate: 'desc' },
                include: supplierInclude,
            }),
            prisma_1.prisma.supplierPayment.findMany({
                where: filters,
                orderBy: { paymentDate: 'desc' },
                include: supplierInclude,
                skip,
                take: limitN,
            }),
            prisma_1.prisma.supplierPayment.count({ where: filters }),
        ]);
        const currentTotal = currentPayments.reduce((sum, p) => sum + asNumber(p.amount, 0), 0);
        const previousTotal = previousPayments.reduce((sum, p) => sum + asNumber(p.amount, 0), 0);
        const currentPurchaseAmount = currentPayments.reduce((sum, payment) => {
            if (!payment.purchase)
                return sum;
            return sum + sumInvoiceItems(payment.purchase.items);
        }, 0);
        const previousPurchaseAmount = previousPayments.reduce((sum, payment) => {
            if (!payment.purchase)
                return sum;
            return sum + sumInvoiceItems(payment.purchase.items);
        }, 0);
        const totalChange = calculateChange(previousTotal, currentTotal);
        const purchaseChange = calculateChange(previousPurchaseAmount, currentPurchaseAmount);
        const transactions = allPayments.map((payment) => ({
            Id: payment.id,
            supplier: payment.contact
                ? {
                    name: (0, contactIdentity_1.resolveDisplayName)(payment.contact) || 'Unknown',
                    email: payment.contact.email || null,
                    image: payment.contact.image || null,
                }
                : payment.supplier
                    ? {
                        name: payment.supplier.supplier_name,
                        email: payment.supplier.supplier_email || null,
                        image: payment.supplier.profileImage || null,
                    }
                    : { name: 'Unknown', email: null, image: null },
            paymentId: payment.paymentId,
            paidDate: payment.paymentDate,
            amount: formatAmount(asNumber(payment.amount, 0)),
            currencyCode: payment.currencyCode ?? null,
            paymentMode: payment.paymentMode
                ? {
                    id: payment.paymentMode.id,
                    name: payment.paymentMode.name,
                    slug: payment.paymentMode.slug,
                    status: payment.paymentMode.status,
                }
                : null,
            referenceNo: payment.referenceNumber || '',
            createdAt: payment.createdAt,
        }));
        res.status(200).json({
            success: true,
            message: 'Purchase and Supplier Payment data fetched successfully',
            filters: {
                startDate: startDate || null,
                endDate: endDate || null,
                search: search || null,
                paymentMode: paymentMode || null,
            },
            data: {
                product_purchases: {
                    previousMonthAmount: formatAmount(previousPurchaseAmount),
                    currentMonthAmount: formatAmount(currentPurchaseAmount),
                    percentage: Math.round(Number(purchaseChange.change || 0)),
                    trend: purchaseChange.trend,
                },
                total_payments: {
                    previousMonthAmount: formatAmount(previousTotal),
                    currentMonthAmount: formatAmount(currentTotal),
                    percentage: Math.round(Number(totalChange.change || 0)),
                    trend: totalChange.trend,
                },
            },
            records: transactions,
            pagination: {
                total: totalRecords,
                page: pageN,
                limit: limitN,
                totalPages: Math.ceil(totalRecords / limitN),
            },
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('Error fetching purchase report:', err);
        res.status(500).json({
            message: 'Failed to fetch purchase report',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function getPaymentSummaryReport(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { page = '1', limit = '10', startDate, endDate, search, paymentMode, } = req.query;
        const pageN = Number(page);
        const limitN = Number(limit);
        const skip = (pageN - 1) * limitN;
        const now = new Date();
        const startOfCurrentMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
        const endOfCurrentMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0, 23, 59, 59, 999));
        const startOfPreviousMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
        const endOfPreviousMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0, 23, 59, 59, 999));
        const filter = { isVoided: false, invoice: { userId } };
        const startD = parseDate(startDate);
        const endD = parseDate(endDate);
        if (startD && endD) {
            filter.received_on = { gte: startD, lte: endD };
        }
        if (paymentMode) {
            filter.paymentModeId = paymentMode;
        }
        if (search) {
            filter.OR = [
                { invoice: { referenceNo: { contains: search } } },
                { invoice: { invoiceNumber: { contains: search } } },
            ];
        }
        const calculateMonthlyTotal = async (start, end) => {
            const grouped = await prisma_1.prisma.invoicePayment.groupBy({
                by: ['paymentModeId', 'currencyCode'],
                where: { ...filter, received_on: { gte: start, lte: end } },
                _sum: { amount: true },
            });
            const modeIds = [...new Set(grouped
                    .map((g) => g.paymentModeId)
                    .filter((v) => Boolean(v)))];
            const modes = modeIds.length
                ? await prisma_1.prisma.paymentMode.findMany({
                    where: { id: { in: modeIds } },
                    select: { id: true, name: true, slug: true, status: true },
                })
                : [];
            const modeMap = {};
            modes.forEach((m) => {
                modeMap[m.id] = m;
            });
            const out = [];
            for (const g of grouped) {
                if (!g.paymentModeId)
                    continue;
                const mode = modeMap[g.paymentModeId];
                if (!mode)
                    continue;
                out.push({
                    paymentModeId: g.paymentModeId,
                    currencyCode: g.currencyCode ?? null,
                    totalAmount: asNumber(g._sum.amount, 0),
                    paymentMode: mode,
                });
            }
            return out;
        };
        const currentTotals = await calculateMonthlyTotal(startOfCurrentMonth, endOfCurrentMonth);
        const previousTotals = await calculateMonthlyTotal(startOfPreviousMonth, endOfPreviousMonth);
        let totalCurrent = 0;
        let totalPrevious = 0;
        const summary = {};
        const buildByCurrency = (modeId, curRows, prevRows) => {
            const curForMode = curRows.filter((r) => r.paymentModeId === modeId);
            const prevForMode = prevRows.filter((r) => r.paymentModeId === modeId);
            const allCurrencies = new Set([
                ...curForMode.map((r) => r.currencyCode),
                ...prevForMode.map((r) => r.currencyCode),
            ]);
            return Array.from(allCurrencies).map((cc) => {
                const cur = curForMode.find((r) => r.currencyCode === cc)?.totalAmount ?? 0;
                const prev = prevForMode.find((r) => r.currencyCode === cc)?.totalAmount ?? 0;
                const pct = prev > 0
                    ? Math.round(((cur - prev) / prev) * 100)
                    : cur > 0
                        ? 100
                        : 0;
                return {
                    currencyCode: cc,
                    previousMonthAmount: prev.toFixed(2),
                    currentMonthAmount: cur.toFixed(2),
                    changePercentage: pct,
                    trend: cur > prev ? 'up' : cur < prev ? 'down' : 'equal',
                };
            });
        };
        const allModes = new Map();
        [...currentTotals, ...previousTotals].forEach((item) => {
            if (item.paymentMode) {
                allModes.set(item.paymentMode.id, item.paymentMode);
            }
        });
        for (const [modeId, mode] of allModes.entries()) {
            const current = currentTotals
                .filter((r) => r.paymentModeId === modeId)
                .reduce((s, r) => s + r.totalAmount, 0);
            const previous = previousTotals
                .filter((r) => r.paymentModeId === modeId)
                .reduce((s, r) => s + r.totalAmount, 0);
            totalCurrent += current;
            totalPrevious += previous;
            const changePercentage = previous > 0
                ? Math.round(((current - previous) / previous) * 100)
                : current > 0
                    ? 100
                    : 0;
            summary[mode.slug] = {
                paymentMode: {
                    id: mode.id,
                    name: mode.name,
                    slug: mode.slug,
                    status: mode.status,
                },
                previousMonthAmount: previous.toFixed(2),
                currentMonthAmount: current.toFixed(2),
                changePercentage,
                trend: current > previous ? 'up' : current < previous ? 'down' : 'equal',
                byCurrency: buildByCurrency(modeId, currentTotals, previousTotals),
            };
        }
        const allCurrenciesGlobal = new Set([
            ...currentTotals.map((r) => r.currencyCode),
            ...previousTotals.map((r) => r.currencyCode),
        ]);
        const grandByCurrency = Array.from(allCurrenciesGlobal).map((cc) => {
            const cur = currentTotals
                .filter((r) => r.currencyCode === cc)
                .reduce((s, r) => s + r.totalAmount, 0);
            const prev = previousTotals
                .filter((r) => r.currencyCode === cc)
                .reduce((s, r) => s + r.totalAmount, 0);
            const pct = prev > 0
                ? Math.round(((cur - prev) / prev) * 100)
                : cur > 0
                    ? 100
                    : 0;
            return {
                currencyCode: cc,
                previousMonthAmount: prev.toFixed(2),
                currentMonthAmount: cur.toFixed(2),
                changePercentage: pct,
                trend: cur > prev ? 'up' : cur < prev ? 'down' : 'equal',
            };
        });
        summary.total = {
            previousMonthAmount: totalPrevious.toFixed(2),
            currentMonthAmount: totalCurrent.toFixed(2),
            changePercentage: totalPrevious > 0
                ? Math.round(((totalCurrent - totalPrevious) / totalPrevious) * 100)
                : 0,
            trend: totalCurrent > totalPrevious
                ? 'up'
                : totalCurrent < totalPrevious
                    ? 'down'
                    : 'equal',
            byCurrency: grandByCurrency,
        };
        const payments = await prisma_1.prisma.invoicePayment.findMany({
            where: filter,
            include: {
                invoice: {
                    select: {
                        referenceNo: true,
                        customer: { select: { name: true, email: true, phone: true } },
                        contact: {
                            select: { id: true, firstName: true, lastName: true, organisation: true },
                        },
                    },
                },
                paymentMode: { select: { id: true, name: true, slug: true, status: true } },
            },
            orderBy: { received_on: 'desc' },
            skip,
            take: limitN,
        });
        const data = payments.map((p) => ({
            customer: (p.invoice?.contact ? (0, contactIdentity_1.resolveDisplayName)(p.invoice.contact) : '') ||
                p.invoice?.customer?.name ||
                'N/A',
            paymentId: p.id.toString(),
            paidDate: p.received_on.toLocaleDateString('en-GB', {
                day: '2-digit',
                month: 'short',
                year: 'numeric',
            }),
            amount: asNumber(p.amount, 0).toFixed(2),
            currencyCode: p.currencyCode ?? null,
            paymentMode: p.paymentMode
                ? {
                    id: p.paymentMode.id,
                    name: p.paymentMode.name,
                    slug: p.paymentMode.slug,
                    status: p.paymentMode.status,
                }
                : null,
            referenceNo: p.invoice?.referenceNo || '',
            createdAt: p.createdAt.toLocaleDateString('en-GB', {
                day: '2-digit',
                month: 'short',
                year: 'numeric',
            }),
        }));
        const totalRecords = await prisma_1.prisma.invoicePayment.count({ where: filter });
        res.status(200).json({
            message: 'Payment Summary Report fetched successfully',
            summary,
            filters: {
                startDate: startDate || null,
                endDate: endDate || null,
                search: search || null,
                paymentMode: paymentMode || null,
            },
            pagination: {
                page: pageN,
                limit: limitN,
                totalRecords,
                totalPages: Math.ceil(totalRecords / limitN),
            },
            data,
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('Error fetching payment summary report:', err);
        res.status(500).json({
            message: 'Internal server error',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
void tenantScope_1.tenantScope;
module.exports = {
    getIncomeStats,
    getPurchaseReport,
    getPaymentSummaryReport,
};
module.exports.getIncomeStats = getIncomeStats;
module.exports.getPurchaseReport = getPurchaseReport;
module.exports.getPaymentSummaryReport = getPaymentSummaryReport;
//# sourceMappingURL=accountingReportController.js.map