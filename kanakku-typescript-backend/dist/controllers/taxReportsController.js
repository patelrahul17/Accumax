"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.taxSummary = taxSummary;
exports.gstr1 = gstr1;
exports.gstr3b = gstr3b;
const prisma_1 = require("../lib/prisma");
const tenantScope_1 = require("../lib/tenantScope");
const financialQueries_1 = require("../lib/financialQueries");
function defaultMonthRange(req) {
    const from = req.query.from;
    const to = req.query.to;
    const toDate = to ? new Date(to) : new Date();
    const fromDate = from ? new Date(from) : new Date(toDate.getFullYear(), toDate.getMonth(), 1);
    toDate.setHours(23, 59, 59, 999);
    fromDate.setHours(0, 0, 0, 0);
    return { fromDate, toDate };
}
const OUTWARD_INVOICE_STATUSES = ['UNPAID', 'PAID', 'PARTIALLY_PAID', 'OVERDUE', 'SENT'];
function decomposeGstKinds(items, vatFallback) {
    let cgst = 0, sgst = 0, igst = 0, cess = 0;
    for (const item of items ?? []) {
        for (const t of item.taxes ?? []) {
            const amt = Number(t.amount ?? 0);
            if (t.kind === 'CGST')
                cgst += amt;
            else if (t.kind === 'SGST' || t.kind === 'UTGST')
                sgst += amt;
            else if (t.kind === 'IGST')
                igst += amt;
            else if (t.kind === 'CESS')
                cess += amt;
        }
    }
    if (cgst === 0 && sgst === 0 && igst === 0 && vatFallback) {
        igst = vatFallback;
    }
    return { cgst, sgst, igst, cess };
}
async function creditNoteGstTotals(userId, fromDate, toDate) {
    const creditNotes = await prisma_1.prisma.creditNote.findMany({
        where: {
            userId,
            isDeleted: false,
            status: { not: 'CANCELLED' },
            creditNoteDate: { gte: fromDate, lte: toDate },
        },
        select: { items: true, vat: true, taxableAmount: true },
    });
    const totals = { taxableValue: 0, cgst: 0, sgst: 0, igst: 0, cess: 0 };
    for (const cn of creditNotes) {
        totals.taxableValue += Number(cn.taxableAmount ?? 0);
        const k = decomposeGstKinds(cn.items, Number(cn.vat ?? 0));
        totals.cgst += k.cgst;
        totals.sgst += k.sgst;
        totals.igst += k.igst;
        totals.cess += k.cess;
    }
    return totals;
}
async function taxSummary(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { fromDate, toDate } = defaultMonthRange(req);
        const gst = await (0, financialQueries_1.getGstSummary)(userId, fromDate, toDate);
        res.json({
            success: true,
            data: {
                period: { from: gst.from, to: gst.to },
                outwardTaxes: { ...gst.outwardByKind, TOTAL: gst.outwardTotal },
                inwardTaxes: { ...gst.inwardByKind, TOTAL: gst.inwardTotal },
                netTaxLiability: { ...gst.netByKind, TOTAL: gst.netTotal },
                reverseCharge: gst.reverseCharge,
            },
        });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('taxSummary error:', err);
        res.status(500).json({ success: false, message: 'Failed to compute tax summary' });
    }
}
async function gstr1(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { fromDate, toDate } = defaultMonthRange(req);
        const invoices = await prisma_1.prisma.invoice.findMany({
            where: {
                userId,
                isDeleted: false,
                invoiceType: 'INVOICE',
                invoiceDate: { gte: fromDate, lte: toDate },
                status: { in: [...OUTWARD_INVOICE_STATUSES] },
            },
            include: {
                billToCustomer: { select: { id: true, name: true, gstin: true, billingAddress: true } },
            },
            orderBy: { invoiceDate: 'asc' },
        });
        const b2b = [];
        const b2cMap = new Map();
        let totalTaxableValue = 0, totalCgst = 0, totalSgst = 0, totalIgst = 0, totalCess = 0;
        for (const inv of invoices) {
            const invTaxable = Number(inv.taxableAmount ?? 0);
            const { cgst: invCgst, sgst: invSgst, igst: invIgst, cess: invCess } = decomposeGstKinds(inv.items, Number(inv.vat ?? 0));
            const gstin = inv.billToCustomer?.gstin?.trim();
            totalTaxableValue += invTaxable;
            totalCgst += invCgst;
            totalSgst += invSgst;
            totalIgst += invIgst;
            totalCess += invCess;
            if (gstin) {
                b2b.push({
                    gstin,
                    customerName: inv.billToCustomer?.name ?? '',
                    invoiceNumber: inv.invoiceNumber,
                    date: inv.invoiceDate,
                    taxableValue: invTaxable,
                    igst: invIgst,
                    cgst: invCgst,
                    sgst: invSgst,
                    cess: invCess,
                    total: invTaxable + invCgst + invSgst + invIgst + invCess,
                });
            }
            else {
                const addr = inv.billToCustomer?.billingAddress;
                const place = addr?.state ?? 'Unknown';
                const cur = b2cMap.get(place);
                const tax = invCgst + invSgst + invIgst + invCess;
                if (cur) {
                    cur.invoiceCount += 1;
                    cur.taxableValue += invTaxable;
                    cur.tax += tax;
                }
                else {
                    b2cMap.set(place, { placeOfSupply: place, invoiceCount: 1, taxableValue: invTaxable, tax });
                }
            }
        }
        const cn = await creditNoteGstTotals(userId, fromDate, toDate);
        totalTaxableValue -= cn.taxableValue;
        totalCgst -= cn.cgst;
        totalSgst -= cn.sgst;
        totalIgst -= cn.igst;
        totalCess -= cn.cess;
        res.json({
            success: true,
            data: {
                period: { from: fromDate, to: toDate },
                b2b: b2b.sort((a, b) => a.date.getTime() - b.date.getTime()),
                b2c: Array.from(b2cMap.values()),
                summary: {
                    totalInvoices: invoices.length,
                    totalTaxableValue,
                    totalCgst,
                    totalSgst,
                    totalIgst,
                    totalCess,
                    totalTax: totalCgst + totalSgst + totalIgst + totalCess,
                },
            },
        });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('gstr1 error:', err);
        res.status(500).json({ success: false, message: 'Failed to compute GSTR-1' });
    }
}
async function gstr3b(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { fromDate, toDate } = defaultMonthRange(req);
        const invoices = await prisma_1.prisma.invoice.findMany({
            where: {
                userId,
                isDeleted: false,
                invoiceType: 'INVOICE',
                invoiceDate: { gte: fromDate, lte: toDate },
                status: { in: [...OUTWARD_INVOICE_STATUSES] },
            },
            select: { items: true, vat: true, taxableAmount: true, billToCustomer: { select: { gstin: true, billingAddress: true } } },
        });
        let outwardTaxable = 0, outwardCgst = 0, outwardSgst = 0, outwardIgst = 0, outwardCess = 0;
        let interStateUnregistered = 0;
        for (const inv of invoices) {
            const taxable = Number(inv.taxableAmount ?? 0);
            outwardTaxable += taxable;
            const k = decomposeGstKinds(inv.items, Number(inv.vat ?? 0));
            outwardCgst += k.cgst;
            outwardSgst += k.sgst;
            outwardIgst += k.igst;
            outwardCess += k.cess;
            if (!inv.billToCustomer?.gstin?.trim() && k.igst > 0) {
                interStateUnregistered += taxable;
            }
        }
        const cn = await creditNoteGstTotals(userId, fromDate, toDate);
        outwardTaxable -= cn.taxableValue;
        outwardCgst -= cn.cgst;
        outwardSgst -= cn.sgst;
        outwardIgst -= cn.igst;
        outwardCess -= cn.cess;
        const purchases = await prisma_1.prisma.purchase.findMany({
            where: { userId, isDeleted: false, purchaseDate: { gte: fromDate, lte: toDate } },
            select: { items: true, taxableAmount: true, totalTax: true },
        });
        let inwardTaxable = 0, inwardCgst = 0, inwardSgst = 0, inwardIgst = 0, inwardCess = 0;
        for (const p of purchases) {
            const items = p.items ?? [];
            inwardTaxable += Number(p.taxableAmount ?? 0);
            for (const item of items) {
                const taxes = item.taxes ?? [];
                for (const t of taxes) {
                    const amt = Number(t.amount ?? 0);
                    if (t.kind === 'CGST')
                        inwardCgst += amt;
                    else if (t.kind === 'SGST' || t.kind === 'UTGST')
                        inwardSgst += amt;
                    else if (t.kind === 'IGST')
                        inwardIgst += amt;
                    else if (t.kind === 'CESS')
                        inwardCess += amt;
                }
            }
        }
        const taxPayable = {
            cgst: Math.max(0, outwardCgst - inwardCgst),
            sgst: Math.max(0, outwardSgst - inwardSgst),
            igst: Math.max(0, outwardIgst - inwardIgst),
            cess: Math.max(0, outwardCess - inwardCess),
        };
        res.json({
            success: true,
            data: {
                period: { from: fromDate, to: toDate },
                '3.1_outwardSupplies': {
                    taxableValue: outwardTaxable,
                    cgst: outwardCgst,
                    sgst: outwardSgst,
                    igst: outwardIgst,
                    cess: outwardCess,
                },
                '3.2_interStateUnregistered': {
                    taxableValue: interStateUnregistered,
                },
                '4_itcEligible': {
                    taxableValue: inwardTaxable,
                    cgst: inwardCgst,
                    sgst: inwardSgst,
                    igst: inwardIgst,
                    cess: inwardCess,
                },
                '6.1_taxPayable': taxPayable,
            },
        });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('gstr3b error:', err);
        res.status(500).json({ success: false, message: 'Failed to compute GSTR-3B' });
    }
}
const handlers = { taxSummary, gstr1, gstr3b };
module.exports = handlers;
module.exports.default = handlers;
//# sourceMappingURL=taxReportsController.js.map