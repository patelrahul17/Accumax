"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.buildUkVatBoxes = buildUkVatBoxes;
exports.buildAuBasBoxes = buildAuBasBoxes;
exports.buildNzGstBoxes = buildNzGstBoxes;
exports.buildEuVatSummary = buildEuVatSummary;
exports.ukVatReturn = ukVatReturn;
exports.auBasReturn = auBasReturn;
exports.nzGstReturn = nzGstReturn;
exports.euVatReturn = euVatReturn;
exports.buildEcSalesList = buildEcSalesList;
exports.loadEcSalesList = loadEcSalesList;
exports.euEcSalesList = euEcSalesList;
exports.buildOssReturn = buildOssReturn;
exports.loadOssReturn = loadOssReturn;
exports.euOssReturn = euOssReturn;
exports.euOssThreshold = euOssThreshold;
const client_1 = require("@prisma/client");
const tenantScope_1 = require("../lib/tenantScope");
const taxReturns_1 = require("../lib/reports/taxReturns");
const euVat_1 = require("../lib/euVat");
const csv_1 = require("../lib/export/csv");
const prisma_1 = require("../lib/prisma");
function handleUnauthorized(res, err) {
    if (err instanceof tenantScope_1.UnauthorizedError) {
        res.status(err.status).json({ success: false, message: err.message });
        return true;
    }
    return false;
}
class BadPeriodError extends Error {
}
function parseDateParam(value, kind) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        throw new BadPeriodError(`Query param "${kind}" is required as YYYY-MM-DD`);
    }
    const [y, m, d] = value.split('-').map(Number);
    const ms = kind === 'from'
        ? Date.UTC(y, m - 1, d, 0, 0, 0, 0)
        : Date.UTC(y, m - 1, d, 23, 59, 59, 999);
    const date = new Date(ms);
    if (Number.isNaN(date.getTime()) ||
        date.getUTCFullYear() !== y ||
        date.getUTCMonth() !== m - 1 ||
        date.getUTCDate() !== d) {
        throw new BadPeriodError(`Query param "${kind}" is not a valid YYYY-MM-DD date`);
    }
    return date;
}
function parsePeriod(req) {
    const from = parseDateParam(req.query.from, 'from');
    const to = parseDateParam(req.query.to, 'to');
    if (from.getTime() > to.getTime()) {
        throw new BadPeriodError('Query param "from" must not be after "to"');
    }
    return { from, to };
}
function periodPayload(p) {
    return {
        from: p.from.toISOString().slice(0, 10),
        to: p.to.toISOString().slice(0, 10),
    };
}
function floorWhole(v) {
    return v.toDecimalPlaces(0, client_1.Prisma.Decimal.ROUND_FLOOR);
}
function toMoney(v) {
    return v.toDecimalPlaces(2, client_1.Prisma.Decimal.ROUND_HALF_UP);
}
function sendCsv(res, filename, rows, columns) {
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send((0, csv_1.toCsv)(rows, columns));
}
function wantsCsv(req) {
    return req.query.format === 'csv' || req.path.endsWith('.csv');
}
function handleError(res, err, what) {
    if (err instanceof BadPeriodError) {
        res.status(400).json({ success: false, message: err.message });
        return;
    }
    if (handleUnauthorized(res, err))
        return;
    console.error(`Error building ${what}:`, err);
    res.status(500).json({
        success: false,
        message: `Failed to build ${what}`,
        error: err instanceof Error ? err.message : String(err),
    });
}
function buildUkVatBoxes(f) {
    const box1 = toMoney(f.outputTax);
    const box2 = new client_1.Prisma.Decimal(0);
    const box3 = box1.plus(box2);
    const box4 = toMoney(f.inputTax);
    const box5 = box3.minus(box4).abs();
    const box6 = floorWhole(f.salesExTax);
    const box7 = floorWhole(f.purchasesExTax);
    const box8 = new client_1.Prisma.Decimal(0);
    const box9 = new client_1.Prisma.Decimal(0);
    return {
        box1: box1.toFixed(2),
        box2: box2.toFixed(2),
        box3: box3.toFixed(2),
        box4: box4.toFixed(2),
        box5: box5.toFixed(2),
        box6: box6.toFixed(0),
        box7: box7.toFixed(0),
        box8: box8.toFixed(0),
        box9: box9.toFixed(0),
    };
}
function buildAuBasBoxes(f) {
    const oneA = toMoney(f.outputTax);
    const oneB = toMoney(f.inputTax);
    return {
        G1: toMoney(f.salesInclTax).toFixed(2),
        '1A': oneA.toFixed(2),
        '1B': oneB.toFixed(2),
        netGst: oneA.minus(oneB).toFixed(2),
    };
}
function buildNzGstBoxes(f) {
    const outputGst = toMoney(f.outputTax);
    const inputGst = toMoney(f.inputTax);
    return {
        totalSales: toMoney(f.salesInclTax).toFixed(2),
        outputGst: outputGst.toFixed(2),
        totalPurchases: toMoney(f.purchasesInclTax).toFixed(2),
        inputGst: inputGst.toFixed(2),
        netGst: outputGst.minus(inputGst).toFixed(2),
    };
}
function buildEuVatSummary(f) {
    const outputVat = toMoney(f.outputTax);
    const inputVat = toMoney(f.inputTax);
    return {
        outputVat: outputVat.toFixed(2),
        inputVat: inputVat.toFixed(2),
        netVat: outputVat.minus(inputVat).toFixed(2),
        salesExTax: toMoney(f.salesExTax).toFixed(2),
        purchasesExTax: toMoney(f.purchasesExTax).toFixed(2),
    };
}
function boxesToCsvRows(boxes) {
    return Object.entries(boxes).map(([box, value]) => ({ box, value }));
}
const BOX_CSV_COLUMNS = [
    { key: 'box', header: 'Box' },
    { key: 'value', header: 'Value' },
];
async function ukVatReturn(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const period = parsePeriod(req);
        const figures = await (0, taxReturns_1.loadTaxFigures)(userId, period.from, period.to);
        const boxes = buildUkVatBoxes(figures);
        if (wantsCsv(req)) {
            sendCsv(res, 'uk-vat-return.csv', boxesToCsvRows(boxes), BOX_CSV_COLUMNS);
            return;
        }
        res.json({ success: true, data: { ...boxes, period: periodPayload(period) } });
    }
    catch (err) {
        handleError(res, err, 'UK VAT return');
    }
}
async function auBasReturn(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const period = parsePeriod(req);
        const figures = await (0, taxReturns_1.loadTaxFigures)(userId, period.from, period.to);
        const boxes = buildAuBasBoxes(figures);
        if (wantsCsv(req)) {
            sendCsv(res, 'au-bas-return.csv', boxesToCsvRows(boxes), BOX_CSV_COLUMNS);
            return;
        }
        res.json({ success: true, data: { ...boxes, period: periodPayload(period) } });
    }
    catch (err) {
        handleError(res, err, 'AU BAS return');
    }
}
async function nzGstReturn(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const period = parsePeriod(req);
        const figures = await (0, taxReturns_1.loadTaxFigures)(userId, period.from, period.to);
        const boxes = buildNzGstBoxes(figures);
        if (wantsCsv(req)) {
            sendCsv(res, 'nz-gst-return.csv', boxesToCsvRows(boxes), BOX_CSV_COLUMNS);
            return;
        }
        res.json({ success: true, data: { ...boxes, period: periodPayload(period) } });
    }
    catch (err) {
        handleError(res, err, 'NZ GST return');
    }
}
async function euVatReturn(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const period = parsePeriod(req);
        const figures = await (0, taxReturns_1.loadTaxFigures)(userId, period.from, period.to);
        const summary = buildEuVatSummary(figures);
        if (wantsCsv(req)) {
            sendCsv(res, 'eu-vat-return.csv', boxesToCsvRows(summary), BOX_CSV_COLUMNS);
            return;
        }
        res.json({ success: true, data: { ...summary, period: periodPayload(period) } });
    }
    catch (err) {
        handleError(res, err, 'EU VAT return');
    }
}
const EC_DEFAULT_INDICATOR = 'services';
function buildEcSalesList(invoices, iso2ById) {
    const groups = new Map();
    let total = new client_1.Prisma.Decimal(0);
    for (const inv of invoices) {
        const billTo = inv.billToContact;
        const billToVat = (billTo?.vatNumber || billTo?.vatRegNumber || '').trim();
        const c = billToVat ? billTo : inv.contact;
        const vat = (c?.vatNumber || c?.vatRegNumber || '').trim();
        const country = (c?.country ||
            (c?.countryId ? iso2ById.get(c.countryId) : '') ||
            '').trim().toUpperCase();
        const net = new client_1.Prisma.Decimal(inv.taxableAmount ?? 0);
        const key = `${vat} ${country}`;
        const existing = groups.get(key);
        if (existing) {
            existing.net = existing.net.plus(net);
        }
        else {
            groups.set(key, { vat, country, net });
        }
        total = total.plus(net);
    }
    const rows = [...groups.values()]
        .sort((a, b) => a.country.localeCompare(b.country) || a.vat.localeCompare(b.vat))
        .map((g) => ({
        customerVatNumber: g.vat,
        country: g.country,
        netValue: g.net.toDecimalPlaces(2, client_1.Prisma.Decimal.ROUND_HALF_UP).toFixed(2),
        indicator: EC_DEFAULT_INDICATOR,
    }));
    return { rows, total: total.toDecimalPlaces(2, client_1.Prisma.Decimal.ROUND_HALF_UP).toFixed(2) };
}
const EC_SALES_CSV_COLUMNS = [
    { key: 'country', header: 'Country' },
    { key: 'customerVatNumber', header: 'Customer VAT Number' },
    { key: 'netValue', header: 'Net Value' },
    { key: 'indicator', header: 'Indicator' },
];
async function loadEcSalesList(userId, from, to) {
    const invoices = await prisma_1.prisma.invoice.findMany({
        where: {
            userId,
            isDeleted: false,
            reverseCharge: true,
            invoiceDate: { gte: from, lte: to },
        },
        select: {
            taxableAmount: true,
            contact: {
                select: {
                    vatNumber: true,
                    vatRegNumber: true,
                    country: true,
                    countryId: true,
                },
            },
            billToContact: {
                select: {
                    vatNumber: true,
                    vatRegNumber: true,
                    country: true,
                    countryId: true,
                },
            },
        },
    });
    const countryIds = [
        ...new Set(invoices
            .flatMap((i) => [i.contact, i.billToContact])
            .filter((c) => !!c && !c.country && !!c.countryId)
            .map((c) => c.countryId)),
    ];
    const iso2ById = new Map();
    if (countryIds.length > 0) {
        const countries = await prisma_1.prisma.country.findMany({
            where: { id: { in: countryIds } },
            select: { id: true, iso2: true },
        });
        for (const co of countries) {
            if (co.iso2)
                iso2ById.set(co.id, co.iso2);
        }
    }
    return buildEcSalesList(invoices, iso2ById);
}
async function euEcSalesList(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const period = parsePeriod(req);
        const list = await loadEcSalesList(userId, period.from, period.to);
        if (wantsCsv(req)) {
            sendCsv(res, 'eu-ec-sales-list.csv', list.rows, EC_SALES_CSV_COLUMNS);
            return;
        }
        res.json({
            success: true,
            data: { rows: list.rows, total: list.total, period: periodPayload(period) },
        });
    }
    catch (err) {
        handleError(res, err, 'EC Sales List');
    }
}
function buildOssReturn(invoices, supplierCountry, iso2ById) {
    const groups = new Map();
    for (const inv of invoices) {
        const dest = (0, taxReturns_1.resolveOssDestination)(inv, iso2ById);
        const qualifies = (0, taxReturns_1.isOssQualifyingSale)({
            supplierCountry,
            customerCountry: dest.customerCountry,
            reverseCharge: inv.reverseCharge === true,
            customerVatValid: dest.customerVatValid,
        });
        if (!qualifies)
            continue;
        const country = dest.customerCountry;
        const rate = (0, euVat_1.euStandardRate)(country) ?? 0;
        const net = new client_1.Prisma.Decimal(inv.taxableAmount ?? 0);
        const existing = groups.get(country);
        if (existing) {
            existing.net = existing.net.plus(net);
        }
        else {
            groups.set(country, { country, rate, net });
        }
    }
    let totalNet = new client_1.Prisma.Decimal(0);
    let totalVat = new client_1.Prisma.Decimal(0);
    const rows = [...groups.values()]
        .sort((a, b) => a.country.localeCompare(b.country))
        .map((g) => {
        const net = g.net.toDecimalPlaces(2, client_1.Prisma.Decimal.ROUND_HALF_UP);
        const vat = g.net
            .times(g.rate)
            .dividedBy(100)
            .toDecimalPlaces(2, client_1.Prisma.Decimal.ROUND_HALF_UP);
        totalNet = totalNet.plus(net);
        totalVat = totalVat.plus(vat);
        return {
            country: g.country,
            rate: new client_1.Prisma.Decimal(g.rate).toString(),
            netValue: net.toFixed(2),
            vatDue: vat.toFixed(2),
        };
    });
    return {
        rows,
        totals: { netValue: totalNet.toFixed(2), vatDue: totalVat.toFixed(2) },
    };
}
const OSS_CSV_COLUMNS = [
    { key: 'country', header: 'Country' },
    { key: 'rate', header: 'Rate' },
    { key: 'netValue', header: 'Net Value' },
    { key: 'vatDue', header: 'VAT Due' },
];
async function loadOssReturn(userId, from, to) {
    const settings = await prisma_1.prisma.companySettings.findUnique({
        where: { userId },
        select: { countryCode: true, countryId: true, country: true },
    });
    const supplierCountry = await (0, taxReturns_1.resolveOssSupplierCountry)(prisma_1.prisma, settings);
    const invoices = (await prisma_1.prisma.invoice.findMany({
        where: { userId, isDeleted: false, invoiceDate: { gte: from, lte: to } },
        select: {
            taxableAmount: true,
            reverseCharge: true,
            contact: { select: { vatNumber: true, vatRegNumber: true, country: true, countryId: true } },
            billToContact: { select: { vatNumber: true, vatRegNumber: true, country: true, countryId: true } },
        },
    }));
    const iso2ById = await (0, taxReturns_1.loadIso2ById)(prisma_1.prisma, invoices);
    return buildOssReturn(invoices, supplierCountry, iso2ById);
}
async function euOssReturn(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const period = parsePeriod(req);
        const oss = await loadOssReturn(userId, period.from, period.to);
        if (wantsCsv(req)) {
            sendCsv(res, 'eu-oss-return.csv', oss.rows, OSS_CSV_COLUMNS);
            return;
        }
        res.json({
            success: true,
            data: { rows: oss.rows, totals: oss.totals, period: periodPayload(period) },
        });
    }
    catch (err) {
        handleError(res, err, 'EU OSS return');
    }
}
function parseYearParam(value) {
    if (typeof value !== 'string' || !/^\d{4}$/.test(value)) {
        throw new BadPeriodError('Query param "year" is required as YYYY');
    }
    return Number(value);
}
async function euOssThreshold(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const year = parseYearParam(req.query.year);
        const t = await (0, taxReturns_1.loadOssThreshold)(userId, year);
        res.json({
            success: true,
            data: {
                ytdB2cCrossBorder: t.ytdB2cCrossBorder.toFixed(2),
                threshold: t.threshold,
                exceeded: t.exceeded,
                year: t.year,
            },
        });
    }
    catch (err) {
        handleError(res, err, 'EU OSS threshold');
    }
}
//# sourceMappingURL=taxReturnController.js.map