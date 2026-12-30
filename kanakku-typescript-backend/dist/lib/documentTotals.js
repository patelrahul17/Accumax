"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.lineTaxableBase = lineTaxableBase;
exports.computeDocumentTotals = computeDocumentTotals;
exports.warnOnTotalsDivergence = warnOnTotalsDivergence;
exports.resolveItemTaxRates = resolveItemTaxRates;
const client_1 = require("@prisma/client");
const ROUND_HALF_UP = client_1.Prisma.Decimal.ROUND_HALF_UP;
function round2(d) {
    return d.toDecimalPlaces(2, ROUND_HALF_UP);
}
function toNum(v, fallback = 0) {
    if (v === null || v === undefined || v === '')
        return fallback;
    const n = typeof v === 'number' ? v : Number(v);
    return Number.isFinite(n) ? n : fallback;
}
function isPercentDiscount(type) {
    if (!type)
        return false;
    return /perc|%/i.test(type);
}
function lineDiscount(item, gross) {
    const dv = item.discount_value;
    const hasDv = dv !== null && dv !== undefined && dv !== '' && toNum(dv) !== 0;
    let disc;
    if (isPercentDiscount(item.discount_type)) {
        let pct = toNum(dv);
        if (pct < 0)
            pct = 0;
        if (pct > 100)
            pct = 100;
        disc = gross.times(pct).div(100);
    }
    else if (hasDv) {
        disc = new client_1.Prisma.Decimal(toNum(dv));
    }
    else {
        disc = new client_1.Prisma.Decimal(toNum(item.discount));
    }
    if (disc.lessThan(0))
        disc = new client_1.Prisma.Decimal(0);
    if (disc.greaterThan(gross))
        disc = gross;
    return disc;
}
function lineTax(item, base) {
    const comps = item.taxes;
    if (Array.isArray(comps) && comps.length > 0) {
        let sum = new client_1.Prisma.Decimal(0);
        for (const c of comps) {
            sum = sum.plus(round2(base.times(toNum(c.percent)).div(100)));
        }
        return sum;
    }
    if (item.taxRate !== null && item.taxRate !== undefined && item.taxRate !== '') {
        return round2(base.times(toNum(item.taxRate)).div(100));
    }
    return round2(new client_1.Prisma.Decimal(toNum(item.tax)));
}
function lineTaxableBase(item) {
    const qty = new client_1.Prisma.Decimal(toNum(item.qty ?? item.quantity));
    const rate = new client_1.Prisma.Decimal(toNum(item.rate));
    const gross = qty.times(rate);
    const discount = lineDiscount(item, gross);
    return round2(gross.minus(discount)).toNumber();
}
function computeDocumentTotals(items) {
    let subTotal = new client_1.Prisma.Decimal(0);
    let totalDiscount = new client_1.Prisma.Decimal(0);
    let totalTax = new client_1.Prisma.Decimal(0);
    const perLine = [];
    for (const item of items ?? []) {
        const qty = new client_1.Prisma.Decimal(toNum(item.qty ?? item.quantity));
        const rate = new client_1.Prisma.Decimal(toNum(item.rate));
        const gross = qty.times(rate);
        const discount = lineDiscount(item, gross);
        const base = gross.minus(discount);
        const tax = lineTax(item, base);
        subTotal = subTotal.plus(gross);
        totalDiscount = totalDiscount.plus(discount);
        totalTax = totalTax.plus(tax);
        perLine.push({
            gross: round2(gross).toNumber(),
            discount: round2(discount).toNumber(),
            taxable: round2(base).toNumber(),
            tax: round2(tax).toNumber(),
            total: round2(base.plus(tax)).toNumber(),
        });
    }
    const sub = round2(subTotal);
    const disc = round2(totalDiscount);
    const tx = round2(totalTax);
    const grand = round2(sub.minus(disc).plus(tx));
    return {
        subTotal: sub.toNumber(),
        totalDiscount: disc.toNumber(),
        totalTax: tx.toNumber(),
        grandTotal: grand.toNumber(),
        perLine,
    };
}
function warnOnTotalsDivergence(docType, docId, clientGrandTotal, serverGrandTotal) {
    if (clientGrandTotal === null || clientGrandTotal === undefined || Number.isNaN(clientGrandTotal)) {
        return;
    }
    if (Math.abs(clientGrandTotal - serverGrandTotal) > 0.05) {
        console.warn(`[documentTotals] ${docType} ${docId}: client grandTotal ${clientGrandTotal} diverges from ` +
            `server ${serverGrandTotal}; persisting server value.`);
    }
}
async function resolveItemTaxRates(db, items) {
    const groupIds = new Set();
    for (const item of items ?? []) {
        const hasComponents = Array.isArray(item.taxes) && item.taxes.length > 0;
        if (!hasComponents && item.tax_group_id)
            groupIds.add(item.tax_group_id);
    }
    if (groupIds.size === 0)
        return items;
    const groups = await db.taxGroup.findMany({
        where: { id: { in: [...groupIds] } },
        select: { id: true, tax_rates: { select: { rate: true, isActive: true, isDeleted: true } } },
    });
    const rateByGroup = new Map();
    for (const g of groups) {
        const total = g.tax_rates
            .filter((r) => r.isActive !== false && r.isDeleted !== true)
            .reduce((sum, r) => sum + toNum(r.rate), 0);
        rateByGroup.set(g.id, total);
    }
    return items.map((item) => {
        const hasComponents = Array.isArray(item.taxes) && item.taxes.length > 0;
        if (!hasComponents && item.tax_group_id && rateByGroup.has(item.tax_group_id)) {
            return { ...item, taxRate: rateByGroup.get(item.tax_group_id) };
        }
        return item;
    });
}
//# sourceMappingURL=documentTotals.js.map