"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getInvoiceSalesReport = getInvoiceSalesReport;
exports.getCreditNoteSalesReport = getCreditNoteSalesReport;
exports.getPurchaseReport = getPurchaseReport;
exports.getPurchaseOrderReport = getPurchaseOrderReport;
exports.getDebitNoteReport = getDebitNoteReport;
exports.getQuotationSalesReport = getQuotationSalesReport;
const client_1 = require("@prisma/client");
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
function safeDate(value) {
    if (!value)
        return null;
    const d = new Date(String(value));
    return Number.isNaN(d.getTime()) ? null : d;
}
function normaliseItems(raw) {
    if (!Array.isArray(raw))
        return [];
    return raw.map((it) => {
        const i = (it ?? {});
        return {
            id: typeof i.id === 'string' ? i.id : (typeof i.productId === 'string' ? i.productId : null),
            name: typeof i.name === 'string' ? i.name : null,
            qty: asNumber(i.qty, 0),
            rate: asNumber(i.rate, 0),
            amount: asNumber(i.amount, asNumber(i.rate, 0) * asNumber(i.qty, 0)),
        };
    });
}
async function fetchProductMap(items) {
    const ids = new Set();
    for (const list of items) {
        for (const it of list) {
            if (it.id)
                ids.add(it.id);
        }
    }
    if (ids.size === 0)
        return {};
    const products = await prisma_1.prisma.product.findMany({
        where: { id: { in: Array.from(ids) } },
        select: {
            id: true,
            name: true,
            code: true,
            selling_price: true,
            product_image: true,
            category: { select: { category_name: true } },
        },
    });
    const map = {};
    for (const p of products)
        map[p.id] = { ...p, selling_price: Number(p.selling_price) };
    return map;
}
function calculateChange(previous, current) {
    if (previous === 0 && current === 0)
        return { change: '0%', trend: 'equal' };
    if (previous === 0)
        return { change: '100%', trend: 'up' };
    const change = (((current - previous) / previous) * 100).toFixed(0);
    return {
        change: Number(change),
        trend: current > previous ? 'up' : current < previous ? 'down' : 'equal',
    };
}
function calculateChangePercentage(previous, current) {
    if (previous === 0 && current === 0)
        return { percentage: 0, ratio: 'equal' };
    if (previous === 0)
        return { percentage: 100, ratio: 'up' };
    const percentage = (((current - previous) / previous) * 100).toFixed(0);
    return {
        percentage: Number(percentage),
        ratio: current > previous ? 'up' : current < previous ? 'down' : 'equal',
    };
}
async function getInvoiceSalesReport(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { page = '1', limit = '10', startDate, endDate, search, } = req.query;
        const pageN = Number(page);
        const limitN = Number(limit);
        const skip = (pageN - 1) * limitN;
        const now = new Date();
        const filters = { userId, isDeleted: false };
        if (startDate || endDate) {
            const dateFilter = {};
            if (startDate)
                dateFilter.gte = new Date(startDate);
            if (endDate) {
                const end = new Date(endDate);
                end.setHours(23, 59, 59, 999);
                dateFilter.lte = end;
            }
            filters.invoiceDate = dateFilter;
        }
        if (search) {
            filters.OR = [
                { invoiceNumber: { contains: search } },
            ];
        }
        const startOfCurrentMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
        const endOfCurrentMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0, 23, 59, 59, 999));
        const startOfPreviousMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
        const endOfPreviousMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0, 23, 59, 59, 999));
        const hasUserFilter = Boolean(startDate || endDate || search);
        const totalInvoices = await prisma_1.prisma.invoice.count({ where: filters });
        const invoiceInclude = {
            billToCustomer: {
                select: { id: true, name: true, email: true, phone: true, image: true },
            },
            contact: {
                select: { id: true, firstName: true, lastName: true, organisation: true, email: true, mobile: true, telephone: true, image: true },
            },
        };
        const currentCardWhere = hasUserFilter
            ? filters
            : {
                userId,
                invoiceDate: { gte: startOfCurrentMonth, lte: endOfCurrentMonth },
                isDeleted: false,
            };
        const previousCardWhere = hasUserFilter
            ?
                { id: { in: [] } }
            : {
                userId,
                invoiceDate: { gte: startOfPreviousMonth, lte: endOfPreviousMonth },
                isDeleted: false,
            };
        const [currentInvoices, previousInvoices, allInvoices] = await Promise.all([
            prisma_1.prisma.invoice.findMany({
                where: currentCardWhere,
                include: invoiceInclude,
            }),
            prisma_1.prisma.invoice.findMany({
                where: previousCardWhere,
                include: invoiceInclude,
            }),
            prisma_1.prisma.invoice.findMany({
                where: filters,
                include: invoiceInclude,
                orderBy: { createdAt: 'desc' },
                skip,
                take: limitN,
            }),
        ]);
        const productMap = await fetchProductMap([
            ...currentInvoices.map((i) => normaliseItems(i.items)),
            ...previousInvoices.map((i) => normaliseItems(i.items)),
            ...allInvoices.map((i) => normaliseItems(i.items)),
        ]);
        const allInvoiceIds = [
            ...currentInvoices.map((i) => i.id),
            ...previousInvoices.map((i) => i.id),
            ...allInvoices.map((i) => i.id),
        ];
        const payments = allInvoiceIds.length
            ? await prisma_1.prisma.invoicePayment.findMany({
                where: { invoiceId: { in: allInvoiceIds }, isVoided: false, invoice: { userId } },
                select: {
                    invoiceId: true,
                    amount: true,
                    paymentMode: { select: { name: true } },
                },
            })
            : [];
        const paymentsByInvoice = {};
        for (const p of payments) {
            const list = paymentsByInvoice[p.invoiceId] ?? (paymentsByInvoice[p.invoiceId] = []);
            list.push({
                amount: Number(p.amount ?? 0),
                payment_method: p.paymentMode?.name ?? null,
            });
        }
        const processInvoices = (invoices) => {
            const report = [];
            const localProducts = {};
            let totalRevenue = 0;
            for (const invoice of invoices) {
                const items = normaliseItems(invoice.items);
                let invoiceRevenue = 0;
                items.forEach((item) => {
                    const product = item.id ? productMap[item.id] ?? null : null;
                    const qty = item.qty ?? 0;
                    const revenue = item.amount ?? qty * (item.rate ?? 0);
                    invoiceRevenue += revenue;
                    totalRevenue += revenue;
                    if (product) {
                        if (!localProducts[product.id]) {
                            localProducts[product.id] = {
                                id: product.id,
                                name: product.name,
                                sku: product.code,
                                category: product.category?.category_name ?? '-',
                                sellingPrice: Number(product.selling_price),
                                image: product.product_image
                                    ? `${process.env.BASE_URL}${product.product_image}`
                                    : '',
                                soldQuantity: 0,
                                revenue: 0,
                            };
                        }
                        localProducts[product.id].soldQuantity += qty;
                        localProducts[product.id].revenue += revenue;
                    }
                });
                const invoicePayments = paymentsByInvoice[invoice.id] ?? [];
                const paidAmount = invoicePayments.reduce((sum, p) => sum + p.amount, 0);
                const paymentModes = [
                    ...new Set(invoicePayments.map((p) => p.payment_method).filter((v) => Boolean(v))),
                ];
                const totalAmount = Number(invoice.TotalAmount ?? 0);
                let status = 'UNPAID';
                if (paidAmount >= totalAmount)
                    status = 'PAID';
                else if (paidAmount > 0)
                    status = 'PARTIALLY_PAID';
                report.push({
                    invoiceId: invoice.id,
                    invoiceNumber: invoice.invoiceNumber,
                    customer: invoice.contact
                        ? {
                            name: (0, contactIdentity_1.resolveDisplayName)(invoice.contact) || '-',
                            email: invoice.contact.email || '',
                            phone: invoice.contact.mobile || invoice.contact.telephone || '',
                            image: invoice.contact.image
                                ? `${process.env.BASE_URL}/${invoice.contact.image}`
                                : '',
                        }
                        : {
                            name: invoice.billToCustomer?.name || '-',
                            email: invoice.billToCustomer?.email || '',
                            phone: invoice.billToCustomer?.phone || '',
                            image: invoice.billToCustomer?.image
                                ? `${process.env.BASE_URL}/${invoice.billToCustomer.image}`
                                : '',
                        },
                    amount: totalAmount || 0,
                    currencyCode: invoice.currencyCode ?? null,
                    paidAmount,
                    remainingBalance: (totalAmount || 0) - paidAmount,
                    paymentModes,
                    createdAt: invoice.createdAt,
                    status,
                    invoiceDate: invoice.invoiceDate,
                    revenue: invoiceRevenue,
                    products: items.map((item) => {
                        const product = item.id ? productMap[item.id] ?? null : null;
                        return {
                            id: product?.id ?? null,
                            name: product?.name || '-',
                            sku: product?.code || '-',
                            sellingPrice: Number(product?.selling_price ?? 0),
                            categoryName: product?.category?.category_name || '-',
                            soldQuantity: item.qty || 0,
                            revenue: item.amount || (item.qty ?? 0) * (item.rate ?? 0) || 0,
                            image: product?.product_image
                                ? `${process.env.BASE_URL}${product.product_image}`
                                : '',
                        };
                    }),
                });
            }
            return { report, totalRevenue, productMap: localProducts };
        };
        const { totalRevenue: currentTotal, productMap: currentProducts } = processInvoices(currentInvoices);
        const { totalRevenue: previousTotal, productMap: previousProducts } = processInvoices(previousInvoices);
        const { report: allReport } = processInvoices(allInvoices);
        const getBestSelling = (products) => {
            const productArray = Object.values(products);
            if (!productArray.length)
                return { name: '-', soldQuantity: 0 };
            return productArray.reduce((max, p) => (p.soldQuantity > max.soldQuantity ? p : max));
        };
        const bestCurrent = getBestSelling(currentProducts);
        const bestPrevious = getBestSelling(previousProducts);
        res.status(200).json({
            success: true,
            message: 'Invoice sales report fetched successfully',
            data: {
                TotalRevenue: {
                    currentMonthAmount: currentTotal,
                    previousMonthAmount: previousTotal,
                    ...calculateChange(previousTotal, currentTotal),
                },
                ActiveInvoices: {
                    currentMonthCount: currentInvoices.length,
                    previousMonthCount: previousInvoices.length,
                    ...calculateChange(previousInvoices.length, currentInvoices.length),
                },
                BestSellingProduct: {
                    name: bestCurrent.name,
                    currentMonthQty: bestCurrent.soldQuantity || 0,
                    previousMonthQty: bestPrevious.soldQuantity || 0,
                    ...calculateChange(bestPrevious.soldQuantity || 0, bestCurrent.soldQuantity || 0),
                },
            },
            records: allReport,
            filters: {
                startDate: startDate || null,
                endDate: endDate || null,
                search: search || null,
            },
            pagination: {
                total: totalInvoices,
                page: pageN,
                limit: limitN,
                totalPages: Math.ceil(totalInvoices / limitN),
            },
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('Error fetching invoice sales report:', err);
        res.status(500).json({
            message: 'Error generating report',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function getCreditNoteSalesReport(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { page = '1', limit = '10', startDate, endDate, search, } = req.query;
        const pageN = Number(page);
        const limitN = Number(limit);
        const skip = (pageN - 1) * limitN;
        const now = new Date();
        const startOfCurrentMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
        const endOfCurrentMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0, 23, 59, 59, 999));
        const startOfPreviousMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
        const endOfPreviousMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0, 23, 59, 59, 999));
        const filters = { userId, isDeleted: false };
        if (startDate || endDate) {
            const dateFilter = {};
            if (startDate)
                dateFilter.gte = new Date(startDate);
            if (endDate) {
                const end = new Date(endDate);
                end.setHours(23, 59, 59, 999);
                dateFilter.lte = end;
            }
            filters.creditNoteDate = dateFilter;
        }
        if (search) {
            filters.OR = [
                { creditNoteNumber: { contains: search } },
            ];
        }
        const totalCreditNotes = await prisma_1.prisma.creditNote.count({ where: filters });
        const noteInclude = {
            billToCustomer: {
                select: { id: true, name: true, email: true, phone: true, image: true },
            },
            contact: {
                select: { id: true, firstName: true, lastName: true, organisation: true, email: true, mobile: true, telephone: true, image: true },
            },
        };
        const hasUserFilter = Boolean(startDate || endDate || search);
        const currentCardWhere = hasUserFilter
            ? filters
            : {
                userId,
                creditNoteDate: { gte: startOfCurrentMonth, lte: endOfCurrentMonth },
                isDeleted: false,
            };
        const previousCardWhere = hasUserFilter
            ? { id: { in: [] } }
            : {
                userId,
                creditNoteDate: { gte: startOfPreviousMonth, lte: endOfPreviousMonth },
                isDeleted: false,
            };
        const [currentNotes, previousNotes, allNotes] = await Promise.all([
            prisma_1.prisma.creditNote.findMany({
                where: currentCardWhere,
                include: noteInclude,
                orderBy: { createdAt: 'desc' },
            }),
            prisma_1.prisma.creditNote.findMany({
                where: previousCardWhere,
                include: noteInclude,
            }),
            prisma_1.prisma.creditNote.findMany({
                where: filters,
                include: noteInclude,
                orderBy: { createdAt: 'desc' },
                skip,
                take: limitN,
            }),
        ]);
        const productMap = await fetchProductMap([
            ...currentNotes.map((n) => normaliseItems(n.items)),
            ...previousNotes.map((n) => normaliseItems(n.items)),
            ...allNotes.map((n) => normaliseItems(n.items)),
        ]);
        const processCreditNotes = (notes) => {
            const report = [];
            const localProducts = {};
            let totalRefund = 0;
            for (const note of notes) {
                const noteRefund = Number(note.totalAmount ?? 0);
                totalRefund += noteRefund;
                const items = normaliseItems(note.items);
                items.forEach((item) => {
                    const product = item.id ? productMap[item.id] ?? null : null;
                    const qty = item.qty ?? 0;
                    const amount = item.amount ?? qty * (item.rate ?? 0);
                    if (product) {
                        if (!localProducts[product.id]) {
                            localProducts[product.id] = {
                                id: product.id,
                                name: product.name,
                                sku: product.code,
                                category: product.category?.category_name ?? '-',
                                sellingPrice: Number(product.selling_price),
                                image: product.product_image
                                    ? `${process.env.BASE_URL}${product.product_image}`
                                    : '',
                                returnedQuantity: 0,
                                refundAmount: 0,
                            };
                        }
                        localProducts[product.id].returnedQuantity += qty;
                        localProducts[product.id].refundAmount += amount;
                    }
                });
                report.push({
                    creditNoteId: note.id,
                    creditNoteNumber: note.creditNoteNumber,
                    customer: note.contact
                        ? {
                            name: (0, contactIdentity_1.resolveDisplayName)(note.contact) || '-',
                            email: note.contact.email || '',
                            phone: note.contact.mobile || note.contact.telephone || '',
                            image: note.contact.image
                                ? `${process.env.BASE_URL}/${note.contact.image}`
                                : '',
                        }
                        : {
                            name: note.billToCustomer?.name || '-',
                            email: note.billToCustomer?.email || '',
                            phone: note.billToCustomer?.phone || '',
                            image: note.billToCustomer?.image
                                ? `${process.env.BASE_URL}/${note.billToCustomer.image}`
                                : '',
                        },
                    refundAmount: Number(note.totalAmount ?? 0) || 0,
                    currencyCode: note.currencyCode ?? null,
                    reason: note.reason,
                    status: note.status,
                    creditNoteDate: note.creditNoteDate,
                    createdAt: note.createdAt,
                    items: items.map((item) => {
                        const product = item.id ? productMap[item.id] ?? null : null;
                        return {
                            id: product?.id ?? null,
                            name: product?.name || item.name,
                            sku: product?.code || '-',
                            sellingPrice: Number(product?.selling_price ?? 0),
                            categoryName: product?.category?.category_name || '-',
                            returnedQuantity: item.qty || 0,
                            refundAmount: item.amount || (item.qty ?? 0) * (item.rate ?? 0) || 0,
                            image: product?.product_image
                                ? `${process.env.BASE_URL}${product.product_image}`
                                : '',
                        };
                    }),
                });
            }
            return { report, totalRefund, productMap: localProducts };
        };
        const { totalRefund: currentTotalRefund, productMap: currentProducts } = processCreditNotes(currentNotes);
        const { totalRefund: previousTotalRefund, productMap: previousProducts } = processCreditNotes(previousNotes);
        const { report: allReport } = processCreditNotes(allNotes);
        const getMostReturned = (products) => {
            const productArray = Object.values(products);
            if (!productArray.length)
                return { name: '-', returnedQuantity: 0 };
            return productArray.reduce((max, p) => p.returnedQuantity > max.returnedQuantity ? p : max);
        };
        const bestCurrent = getMostReturned(currentProducts);
        const bestPrevious = getMostReturned(previousProducts);
        res.status(200).json({
            success: true,
            message: 'Credit note sales return report fetched successfully',
            data: {
                TotalRefund: {
                    currentMonthAmount: currentTotalRefund,
                    previousMonthAmount: previousTotalRefund,
                    ...calculateChange(previousTotalRefund, currentTotalRefund),
                },
                ActiveCreditNotes: {
                    currentMonthCount: currentNotes.length,
                    previousMonthCount: previousNotes.length,
                    ...calculateChange(previousNotes.length, currentNotes.length),
                },
                MostReturnedProduct: {
                    name: bestCurrent.name,
                    currentMonthQty: bestCurrent.returnedQuantity || 0,
                    previousMonthQty: bestPrevious.returnedQuantity || 0,
                    ...calculateChange(bestPrevious.returnedQuantity || 0, bestCurrent.returnedQuantity || 0),
                },
            },
            records: allReport,
            filters: {
                startDate: startDate || null,
                endDate: endDate || null,
                search: search || null,
            },
            pagination: {
                total: totalCreditNotes,
                page: pageN,
                limit: limitN,
                totalPages: Math.ceil(totalCreditNotes / limitN),
            },
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('Error fetching credit note sales return report:', err);
        res.status(500).json({
            message: 'Error generating report',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function getPurchaseReport(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { page = '1', limit = '10', startDate, endDate, search, } = req.query;
        const pageN = Number(page);
        const limitN = Number(limit);
        const skip = (pageN - 1) * limitN;
        const now = new Date();
        const filters = { userId, isDeleted: false };
        if (startDate || endDate) {
            const dateFilter = {};
            if (startDate)
                dateFilter.gte = new Date(startDate);
            if (endDate) {
                const end = new Date(endDate);
                end.setHours(23, 59, 59, 999);
                dateFilter.lte = end;
            }
            filters.purchaseDate = dateFilter;
        }
        if (search) {
            filters.OR = [{ purchaseId: { contains: search } }];
        }
        const totalPurchases = await prisma_1.prisma.purchase.count({ where: filters });
        const startOfCurrentMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
        const endOfCurrentMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0, 23, 59, 59, 999));
        const startOfPreviousMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
        const endOfPreviousMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0, 23, 59, 59, 999));
        const purchaseInclude = {
            supplier: {
                select: { id: true, supplier_name: true, supplier_email: true, supplier_phone: true, profileImage: true },
            },
            contact: {
                select: { id: true, firstName: true, lastName: true, organisation: true, email: true, mobile: true, telephone: true, image: true },
            },
        };
        const [currentPurchases, previousPurchases, allPurchases] = await Promise.all([
            prisma_1.prisma.purchase.findMany({
                where: {
                    userId,
                    purchaseDate: { gte: startOfCurrentMonth, lte: endOfCurrentMonth },
                    isDeleted: false,
                },
                include: purchaseInclude,
                orderBy: { createdAt: 'desc' },
            }),
            prisma_1.prisma.purchase.findMany({
                where: {
                    userId,
                    purchaseDate: { gte: startOfPreviousMonth, lte: endOfPreviousMonth },
                    isDeleted: false,
                },
                include: purchaseInclude,
            }),
            prisma_1.prisma.purchase.findMany({
                where: filters,
                include: purchaseInclude,
                orderBy: { createdAt: 'desc' },
                skip,
                take: limitN,
            }),
        ]);
        const productMap = await fetchProductMap([
            ...currentPurchases.map((p) => normaliseItems(p.items)),
            ...previousPurchases.map((p) => normaliseItems(p.items)),
            ...allPurchases.map((p) => normaliseItems(p.items)),
        ]);
        const purchaseIds = [
            ...currentPurchases.map((p) => p.id),
            ...previousPurchases.map((p) => p.id),
            ...allPurchases.map((p) => p.id),
        ];
        const supplierPayments = purchaseIds.length
            ? await prisma_1.prisma.supplierPayment.findMany({
                where: { purchaseId: { in: purchaseIds }, isDeleted: false, isVoided: false, purchase: { userId } },
                select: { purchaseId: true, paidAmount: true },
            })
            : [];
        const paymentsByPurchase = {};
        for (const sp of supplierPayments) {
            paymentsByPurchase[sp.purchaseId] =
                (paymentsByPurchase[sp.purchaseId] ?? 0) + Number(sp.paidAmount ?? 0);
        }
        const processPurchases = (purchases) => {
            const report = [];
            let totalAmount = 0;
            for (const purchase of purchases) {
                const purchaseTotal = Number(purchase.totalAmount ?? 0);
                totalAmount += purchaseTotal;
                const items = normaliseItems(purchase.items);
                const paidAmount = paymentsByPurchase[purchase.id] ?? 0;
                const balance = purchaseTotal - paidAmount;
                let status = 'UNPAID';
                if (paidAmount >= purchaseTotal)
                    status = 'PAID';
                else if (paidAmount > 0)
                    status = 'PARTIALLY_PAID';
                report.push({
                    purchaseId: purchase.purchaseId,
                    vendor: purchase.contact
                        ? {
                            name: (0, contactIdentity_1.resolveDisplayName)(purchase.contact),
                            email: purchase.contact.email ?? null,
                            phone: purchase.contact.mobile ?? purchase.contact.telephone ?? null,
                            image: purchase.contact.image
                                ? `${process.env.BASE_URL}/${purchase.contact.image}`
                                : '',
                        }
                        : purchase.supplier
                            ? {
                                name: purchase.supplier.supplier_name,
                                email: purchase.supplier.supplier_email,
                                phone: purchase.supplier.supplier_phone,
                                image: purchase.supplier.profileImage
                                    ? `${process.env.BASE_URL}/${purchase.supplier.profileImage}`
                                    : '',
                            }
                            : null,
                    totalAmount: purchaseTotal,
                    currencyCode: purchase.currencyCode ?? null,
                    paidAmount,
                    balance,
                    status,
                    purchaseDate: purchase.purchaseDate,
                    items: items.map((item) => {
                        const product = item.id ? productMap[item.id] ?? null : null;
                        return {
                            name: item.name,
                            sku: product?.code || '-',
                            quantity: item.qty || 0,
                            amount: item.amount || 0,
                            image: product?.product_image
                                ? `${process.env.BASE_URL}${product.product_image}`
                                : '',
                        };
                    }),
                });
            }
            return { report, totalAmount };
        };
        processPurchases(currentPurchases);
        const { report: allReport } = processPurchases(allPurchases);
        const summaryPurchases = await prisma_1.prisma.purchase.findMany({
            where: filters,
            select: { status: true, totalAmount: true },
        });
        const tileFor = (match) => {
            let count = 0;
            let total = new client_1.Prisma.Decimal(0);
            for (const p of summaryPurchases) {
                if (!match(String(p.status).toLowerCase()))
                    continue;
                count += 1;
                total = total.plus(p.totalAmount ?? 0);
            }
            return { count, totalAmount: Number(total) };
        };
        const grandTotal = summaryPurchases.reduce((sum, p) => sum.plus(p.totalAmount ?? 0), new client_1.Prisma.Decimal(0));
        const responseData = {
            totalPurchases: {
                count: totalPurchases,
                totalAmount: Number(grandTotal),
            },
            completedOrders: tileFor((s) => s === 'paid'),
            cancelledOrders: tileFor((s) => s === 'cancelled'),
            pendingOrders: tileFor((s) => ['new', 'pending', 'partially_paid'].includes(s)),
        };
        res.status(200).json({
            success: true,
            message: 'Purchase report fetched successfully',
            data: responseData,
            records: allReport,
            filters: {
                startDate: startDate || null,
                endDate: endDate || null,
                search: search || null,
            },
            pagination: {
                total: totalPurchases,
                page: pageN,
                limit: limitN,
                totalPages: Math.ceil(totalPurchases / limitN),
            },
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('Error fetching purchase report:', err);
        res.status(500).json({
            message: 'Error generating purchase report',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function getPurchaseOrderReport(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { page = '1', limit = '10', startDate, endDate, search, } = req.query;
        const pageN = Number(page);
        const limitN = Number(limit);
        const skip = (pageN - 1) * limitN;
        const now = new Date();
        const filters = { userId, isDeleted: false };
        if (startDate || endDate) {
            const dateFilter = {};
            if (startDate)
                dateFilter.gte = new Date(startDate);
            if (endDate) {
                const end = new Date(endDate);
                end.setHours(23, 59, 59, 999);
                dateFilter.lte = end;
            }
            filters.purchaseOrderDate = dateFilter;
        }
        if (search) {
            filters.OR = [{ purchaseOrderId: { contains: search } }];
        }
        const totalOrders = await prisma_1.prisma.purchaseOrder.count({ where: filters });
        const startOfCurrentMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
        const endOfCurrentMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0, 23, 59, 59, 999));
        const startOfPreviousMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
        const endOfPreviousMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0, 23, 59, 59, 999));
        const orderInclude = {
            billToUser: {
                select: { id: true, firstName: true, lastName: true, email: true, phone: true, profileImage: true },
            },
            contact: {
                select: { id: true, firstName: true, lastName: true, organisation: true, email: true, mobile: true, telephone: true, image: true },
            },
        };
        const [currentOrders, previousOrders, allOrders] = await Promise.all([
            prisma_1.prisma.purchaseOrder.findMany({
                where: {
                    userId,
                    purchaseOrderDate: { gte: startOfCurrentMonth, lte: endOfCurrentMonth },
                    isDeleted: false,
                },
                include: orderInclude,
                orderBy: { createdAt: 'desc' },
            }),
            prisma_1.prisma.purchaseOrder.findMany({
                where: {
                    userId,
                    purchaseOrderDate: { gte: startOfPreviousMonth, lte: endOfPreviousMonth },
                    isDeleted: false,
                },
                include: orderInclude,
            }),
            prisma_1.prisma.purchaseOrder.findMany({
                where: filters,
                include: orderInclude,
                orderBy: { createdAt: 'desc' },
                skip,
                take: limitN,
            }),
        ]);
        const productMap = await fetchProductMap([
            ...currentOrders.map((o) => normaliseItems(o.items)),
            ...previousOrders.map((o) => normaliseItems(o.items)),
            ...allOrders.map((o) => normaliseItems(o.items)),
        ]);
        const processOrders = (orders) => {
            const report = [];
            let totalAmount = 0;
            orders.forEach((order) => {
                const orderTotal = Number(order.TotalAmount ?? 0);
                totalAmount += orderTotal;
                const items = normaliseItems(order.items);
                report.push({
                    purchaseOrderId: order.purchaseOrderId,
                    vendor: order.contact
                        ? {
                            name: (0, contactIdentity_1.resolveDisplayName)(order.contact),
                            email: order.contact.email ?? null,
                            phone: order.contact.mobile ?? order.contact.telephone ?? null,
                            image: order.contact.image
                                ? `${process.env.BASE_URL}/${order.contact.image}`
                                : '',
                        }
                        : order.billToUser
                            ? {
                                name: `${order.billToUser.firstName || ''} ${order.billToUser.lastName || ''}`.trim(),
                                email: order.billToUser.email,
                                phone: order.billToUser.phone,
                                image: order.billToUser.profileImage
                                    ? `${process.env.BASE_URL}/${order.billToUser.profileImage}`
                                    : '',
                            }
                            : null,
                    totalAmount: orderTotal,
                    currencyCode: order.currencyCode ?? null,
                    status: order.status,
                    purchaseOrderDate: order.purchaseOrderDate,
                    items: items.map((item) => {
                        const product = item.id ? productMap[item.id] ?? null : null;
                        return {
                            name: item.name,
                            sku: product?.code || '-',
                            quantity: item.qty || 0,
                            amount: item.amount || 0,
                            image: product?.product_image
                                ? `${process.env.BASE_URL}${product.product_image}`
                                : '',
                        };
                    }),
                });
            });
            return { report, totalAmount };
        };
        processOrders(currentOrders);
        const { report: allReport } = processOrders(allOrders);
        const summaryOrders = await prisma_1.prisma.purchaseOrder.findMany({
            where: filters,
            select: { status: true, TotalAmount: true },
        });
        const tileFor = (match) => {
            let count = 0;
            let total = new client_1.Prisma.Decimal(0);
            for (const o of summaryOrders) {
                if (!match(String(o.status).toLowerCase()))
                    continue;
                count += 1;
                total = total.plus(o.TotalAmount ?? 0);
            }
            return { count, totalAmount: Number(total) };
        };
        const grandTotal = summaryOrders.reduce((sum, o) => sum.plus(o.TotalAmount ?? 0), new client_1.Prisma.Decimal(0));
        const responseData = {
            totalOrders: {
                count: totalOrders,
                totalAmount: Number(grandTotal),
            },
            completedOrders: tileFor((s) => s === 'completed'),
            cancelledOrders: tileFor((s) => s === 'cancelled'),
            pendingOrders: tileFor((s) => ['pending', 'new'].includes(s)),
        };
        res.status(200).json({
            success: true,
            message: 'Purchase order report fetched successfully',
            data: responseData,
            records: allReport,
            filters: {
                startDate: startDate || null,
                endDate: endDate || null,
                search: search || null,
            },
            pagination: {
                total: totalOrders,
                page: pageN,
                limit: limitN,
                totalPages: Math.ceil(totalOrders / limitN),
            },
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('Error fetching purchase order report:', err);
        res.status(500).json({
            message: 'Error generating purchase order report',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function getDebitNoteReport(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { page = '1', limit = '10', startDate, endDate, search, } = req.query;
        const pageN = Number(page);
        const limitN = Number(limit);
        const skip = (pageN - 1) * limitN;
        const now = new Date();
        const filters = { userId, isDeleted: false };
        if (startDate || endDate) {
            const dateFilter = {};
            if (startDate)
                dateFilter.gte = new Date(startDate);
            if (endDate) {
                const end = new Date(endDate);
                end.setHours(23, 59, 59, 999);
                dateFilter.lte = end;
            }
            filters.debitNoteDate = dateFilter;
        }
        if (search) {
            filters.OR = [{ debitNoteId: { contains: search } }];
        }
        const totalAllNotes = await prisma_1.prisma.debitNote.count({ where: filters });
        const startOfCurrentMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
        const endOfCurrentMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0, 23, 59, 59, 999));
        const startOfPreviousMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
        const endOfPreviousMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0, 23, 59, 59, 999));
        const noteInclude = {
            supplier: {
                select: { id: true, supplier_name: true, supplier_email: true, supplier_phone: true, profileImage: true },
            },
            contact: {
                select: { id: true, firstName: true, lastName: true, organisation: true, email: true, mobile: true, telephone: true, image: true },
            },
        };
        const [currentNotes, previousNotes, allNotesPaginated, allNotes] = await Promise.all([
            prisma_1.prisma.debitNote.findMany({
                where: {
                    userId,
                    debitNoteDate: { gte: startOfCurrentMonth, lte: endOfCurrentMonth },
                    isDeleted: false,
                },
                include: noteInclude,
            }),
            prisma_1.prisma.debitNote.findMany({
                where: {
                    userId,
                    debitNoteDate: { gte: startOfPreviousMonth, lte: endOfPreviousMonth },
                    isDeleted: false,
                },
                include: noteInclude,
            }),
            prisma_1.prisma.debitNote.findMany({
                where: filters,
                include: noteInclude,
                orderBy: { createdAt: 'desc' },
                skip,
                take: limitN,
            }),
            prisma_1.prisma.debitNote.findMany({ where: filters }),
        ]);
        const productMap = await fetchProductMap([
            ...currentNotes.map((n) => normaliseItems(n.items)),
            ...previousNotes.map((n) => normaliseItems(n.items)),
            ...allNotesPaginated.map((n) => normaliseItems(n.items)),
        ]);
        const processNotes = (notes) => {
            const report = [];
            const vendorMap = {};
            const localProducts = {};
            let totalAmount = 0;
            notes.forEach((note) => {
                const noteTotal = Number(note.totalAmount ?? 0);
                totalAmount += noteTotal;
                const party = note.contact
                    ? {
                        id: note.contact.id,
                        name: (0, contactIdentity_1.resolveDisplayName)(note.contact),
                        email: note.contact.email ?? null,
                        phone: note.contact.mobile ?? note.contact.telephone ?? null,
                        image: note.contact.image ?? null,
                    }
                    : note.supplier
                        ? {
                            id: note.supplier.id,
                            name: note.supplier.supplier_name,
                            email: note.supplier.supplier_email || null,
                            phone: note.supplier.supplier_phone || null,
                            image: note.supplier.profileImage || null,
                        }
                        : null;
                if (party) {
                    const vendorId = party.id;
                    if (!vendorMap[vendorId]) {
                        vendorMap[vendorId] = {
                            id: vendorId,
                            name: party.name,
                            email: party.email,
                            phone: party.phone,
                            image: party.image,
                            totalAmount: 0,
                        };
                    }
                    vendorMap[vendorId].totalAmount += noteTotal;
                }
                const items = normaliseItems(note.items);
                items.forEach((item) => {
                    const product = item.id ? productMap[item.id] ?? null : null;
                    if (product) {
                        const productId = product.id;
                        if (!localProducts[productId]) {
                            localProducts[productId] = {
                                id: productId,
                                name: product.name,
                                sku: product.code,
                                category: product.category?.category_name ?? '-',
                                quantity: 0,
                                totalAmount: 0,
                                image: product.product_image
                                    ? `${process.env.BASE_URL}${product.product_image}`
                                    : '',
                            };
                        }
                        localProducts[productId].quantity += item.qty || 0;
                        localProducts[productId].totalAmount += item.amount || 0;
                    }
                });
                report.push({
                    Id: note.id,
                    debitNoteId: note.debitNoteId,
                    vendor: party
                        ? {
                            name: party.name,
                            email: party.email,
                            phone: party.phone,
                            image: party.image
                                ? `${process.env.BASE_URL}/${party.image}`
                                : '',
                        }
                        : null,
                    totalAmount: noteTotal,
                    currencyCode: note.currencyCode ?? null,
                    status: note.status,
                    debitNoteDate: note.debitNoteDate,
                    items: items.map((item) => {
                        const product = item.id ? productMap[item.id] ?? null : null;
                        return {
                            name: item.name,
                            sku: product?.code || '-',
                            quantity: item.qty || 0,
                            amount: item.amount || 0,
                            image: product?.product_image
                                ? `${process.env.BASE_URL}${product.product_image}`
                                : '',
                        };
                    }),
                });
            });
            return { report, totalAmount, vendorMap, productMap: localProducts };
        };
        const { totalAmount: currentTotal, vendorMap: currentVendors, productMap: currentProducts } = processNotes(currentNotes);
        const { totalAmount: previousTotal } = processNotes(previousNotes);
        const { report: allNotesReport } = processNotes(allNotesPaginated);
        const allFilteredTotal = allNotes.reduce((sum, n) => sum + Number(n.totalAmount ?? 0), 0);
        const bestVendor = Object.values(currentVendors).reduce((max, v) => (v.totalAmount > (max.totalAmount ?? 0) ? v : max), { totalAmount: 0 });
        const bestProduct = Object.values(currentProducts).reduce((max, p) => (p.quantity > (max.quantity ?? 0) ? p : max), { quantity: 0 });
        res.status(200).json({
            success: true,
            message: 'Debit note report fetched successfully',
            data: {
                TotalDebit: {
                    currentMonthAmount: currentTotal,
                    previousMonthAmount: previousTotal,
                    allFilteredAmount: allFilteredTotal,
                    ...calculateChange(previousTotal, currentTotal),
                },
                ActiveDebitNotes: {
                    currentMonthCount: currentNotes.length,
                    previousMonthCount: previousNotes.length,
                    ...calculateChange(previousNotes.length, currentNotes.length),
                },
                BestVendor: {
                    name: bestVendor.name || '-',
                    currentMonthAmount: bestVendor.totalAmount || 0,
                },
                BestProduct: {
                    name: bestProduct.name || '-',
                    currentMonthQty: bestProduct.quantity || 0,
                },
            },
            records: allNotesReport,
            filters: {
                startDate: startDate || null,
                endDate: endDate || null,
                search: search || null,
            },
            pagination: {
                total: totalAllNotes,
                page: pageN,
                limit: limitN,
                totalPages: Math.ceil(totalAllNotes / limitN),
            },
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('Error fetching debit note report:', err);
        res.status(500).json({
            message: 'Error generating debit note report',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function getQuotationSalesReport(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { page = '1', limit = '10', startDate, endDate, search, } = req.query;
        const pageN = Number(page);
        const limitN = Number(limit);
        const skip = (pageN - 1) * limitN;
        const now = new Date();
        const filters = { userId, isDeleted: false };
        if (startDate || endDate) {
            const dateFilter = {};
            if (startDate)
                dateFilter.gte = new Date(startDate);
            if (endDate) {
                const end = new Date(endDate);
                end.setHours(23, 59, 59, 999);
                dateFilter.lte = end;
            }
            filters.quotationDate = dateFilter;
        }
        if (search) {
            filters.OR = [{ quotationId: { contains: search } }];
        }
        const startOfCurrentMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
        const endOfCurrentMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0, 23, 59, 59, 999));
        const startOfPreviousMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
        const endOfPreviousMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0, 23, 59, 59, 999));
        const totalQuotations = await prisma_1.prisma.quotation.count({ where: filters });
        const quotationInclude = {
            billToCustomer: {
                select: { id: true, name: true, email: true, phone: true, image: true },
            },
            contact: {
                select: { id: true, firstName: true, lastName: true, organisation: true, email: true, mobile: true, telephone: true, image: true },
            },
        };
        const [currentQuotations, previousQuotations, allQuotations] = await Promise.all([
            prisma_1.prisma.quotation.findMany({
                where: {
                    userId,
                    quotationDate: { gte: startOfCurrentMonth, lte: endOfCurrentMonth },
                    isDeleted: false,
                },
                include: quotationInclude,
            }),
            prisma_1.prisma.quotation.findMany({
                where: {
                    userId,
                    quotationDate: { gte: startOfPreviousMonth, lte: endOfPreviousMonth },
                    isDeleted: false,
                },
                include: quotationInclude,
            }),
            prisma_1.prisma.quotation.findMany({
                where: filters,
                include: quotationInclude,
                orderBy: { createdAt: 'desc' },
                skip,
                take: limitN,
            }),
        ]);
        const productMap = await fetchProductMap([
            ...currentQuotations.map((q) => normaliseItems(q.items)),
            ...previousQuotations.map((q) => normaliseItems(q.items)),
            ...allQuotations.map((q) => normaliseItems(q.items)),
        ]);
        const processQuotations = (quotations) => {
            const report = [];
            let totalAmount = 0;
            quotations.forEach((quotation) => {
                const qTotal = Number(quotation.TotalAmount ?? 0);
                totalAmount += qTotal;
                const items = normaliseItems(quotation.items);
                report.push({
                    quotationId: quotation.quotationId,
                    customer: quotation.contact
                        ? {
                            name: (0, contactIdentity_1.resolveDisplayName)(quotation.contact),
                            email: quotation.contact.email ?? null,
                            phone: quotation.contact.mobile ?? quotation.contact.telephone ?? null,
                            image: quotation.contact.image
                                ? `${process.env.BASE_URL}/${quotation.contact.image}`
                                : '',
                        }
                        : quotation.billToCustomer
                            ? {
                                name: quotation.billToCustomer.name,
                                email: quotation.billToCustomer.email,
                                phone: quotation.billToCustomer.phone,
                                image: quotation.billToCustomer.image
                                    ? `${process.env.BASE_URL}/${quotation.billToCustomer.image}`
                                    : '',
                            }
                            : null,
                    totalAmount: qTotal,
                    currencyCode: quotation.currencyCode ?? null,
                    status: quotation.status,
                    quotationDate: quotation.quotationDate,
                    expiryDate: quotation.expiryDate,
                    items: items.map((item) => {
                        const product = item.id ? productMap[item.id] ?? null : null;
                        return {
                            name: item.name,
                            sku: product?.code || '-',
                            quantity: item.qty || 0,
                            amount: item.amount || 0,
                            image: product?.product_image
                                ? `${process.env.BASE_URL}${product.product_image}`
                                : '',
                        };
                    }),
                });
            });
            return { report, totalAmount };
        };
        const { totalAmount: currentTotal } = processQuotations(currentQuotations);
        const { totalAmount: previousTotal } = processQuotations(previousQuotations);
        const { report: allReport } = processQuotations(allQuotations);
        const getStatusCount = (quotations, status) => quotations.filter((q) => String(q.status) === status).length;
        const stats = {
            total: {
                current: currentTotal,
                previous: previousTotal,
                ...calculateChangePercentage(previousTotal, currentTotal),
            },
            pending: {
                current: getStatusCount(currentQuotations, 'pending'),
                previous: getStatusCount(previousQuotations, 'pending'),
                ...calculateChangePercentage(getStatusCount(previousQuotations, 'pending'), getStatusCount(currentQuotations, 'pending')),
            },
            completed: {
                current: getStatusCount(currentQuotations, 'completed'),
                previous: getStatusCount(previousQuotations, 'completed'),
                ...calculateChangePercentage(getStatusCount(previousQuotations, 'completed'), getStatusCount(currentQuotations, 'completed')),
            },
            cancelled: {
                current: getStatusCount(currentQuotations, 'cancelled'),
                previous: getStatusCount(previousQuotations, 'cancelled'),
                ...calculateChangePercentage(getStatusCount(previousQuotations, 'cancelled'), getStatusCount(currentQuotations, 'cancelled')),
            },
        };
        res.status(200).json({
            success: true,
            message: 'Quotation sales report fetched successfully',
            data: stats,
            records: allReport,
            filters: {
                startDate: startDate || null,
                endDate: endDate || null,
                search: search || null,
            },
            pagination: {
                total: totalQuotations,
                page: pageN,
                limit: limitN,
                totalPages: Math.ceil(totalQuotations / limitN),
            },
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('Error fetching quotation sales report:', err);
        res.status(500).json({
            success: false,
            message: 'Error generating quotation sales report',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
module.exports = {
    getInvoiceSalesReport,
    getCreditNoteSalesReport,
    getPurchaseReport,
    getPurchaseOrderReport,
    getDebitNoteReport,
    getQuotationSalesReport,
};
module.exports.getInvoiceSalesReport = getInvoiceSalesReport;
module.exports.getCreditNoteSalesReport = getCreditNoteSalesReport;
module.exports.getPurchaseReport = getPurchaseReport;
module.exports.getPurchaseOrderReport = getPurchaseOrderReport;
module.exports.getDebitNoteReport = getDebitNoteReport;
module.exports.getQuotationSalesReport = getQuotationSalesReport;
void safeDate;
//# sourceMappingURL=transactionReportController.js.map