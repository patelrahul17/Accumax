"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.exportGstr1 = exportGstr1;
exports.exportGstr3b = exportGstr3b;
const taxReportsController_1 = require("./taxReportsController");
function captureResponse() {
    const captured = { status: 200, body: null };
    const fakeRes = {
        status(code) {
            captured.status = code;
            return this;
        },
        json(payload) {
            captured.body = payload;
            return this;
        },
    };
    return { res: fakeRes, captured };
}
function escapeCsv(value) {
    if (value === null || value === undefined)
        return '';
    const s = String(value);
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
        return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
}
function gstr1ToCsv(data) {
    const b2b = (data.b2b ?? []);
    const b2c = (data.b2c ?? []);
    const lines = [];
    lines.push('Section,GSTIN,Customer,Invoice,Date,TaxableValue,IGST,CGST,SGST,CESS,Total');
    for (const r of b2b) {
        lines.push([
            'B2B',
            r.gstin, r.customerName, r.invoiceNumber,
            r.date ? new Date(r.date).toISOString().slice(0, 10) : '',
            r.taxableValue, r.igst, r.cgst, r.sgst, r.cess, r.total,
        ].map(escapeCsv).join(','));
    }
    lines.push('');
    lines.push('Section,PlaceOfSupply,InvoiceCount,TaxableValue,Tax');
    for (const r of b2c) {
        lines.push([
            'B2C',
            r.placeOfSupply, r.invoiceCount, r.taxableValue, r.tax,
        ].map(escapeCsv).join(','));
    }
    return lines.join('\n');
}
function gstr3bToCsv(data) {
    const lines = [];
    lines.push('Section,Field,Value');
    const sections = ['3.1_outwardSupplies', '3.2_interStateUnregistered', '4_itcEligible', '6.1_taxPayable'];
    for (const s of sections) {
        const section = data[s];
        if (!section)
            continue;
        for (const [k, v] of Object.entries(section)) {
            lines.push([s, k, v].map(escapeCsv).join(','));
        }
    }
    return lines.join('\n');
}
async function exportGstr1(req, res) {
    const { res: fakeRes, captured } = captureResponse();
    await (0, taxReportsController_1.gstr1)(req, fakeRes);
    if (captured.status !== 200) {
        res.status(captured.status).json(captured.body);
        return;
    }
    const body = captured.body;
    const format = req.query.format ?? 'json';
    const from = req.query.from ?? '';
    const to = req.query.to ?? '';
    if (format === 'csv') {
        res.setHeader('Content-Type', 'text/csv');
        res.setHeader('Content-Disposition', `attachment; filename="gstr1_${from}_${to}.csv"`);
        res.send(gstr1ToCsv(body.data));
    }
    else {
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Content-Disposition', `attachment; filename="gstr1_${from}_${to}.json"`);
        res.send(JSON.stringify(body.data, null, 2));
    }
}
async function exportGstr3b(req, res) {
    const { res: fakeRes, captured } = captureResponse();
    await (0, taxReportsController_1.gstr3b)(req, fakeRes);
    if (captured.status !== 200) {
        res.status(captured.status).json(captured.body);
        return;
    }
    const body = captured.body;
    const format = req.query.format ?? 'json';
    const from = req.query.from ?? '';
    const to = req.query.to ?? '';
    if (format === 'csv') {
        res.setHeader('Content-Type', 'text/csv');
        res.setHeader('Content-Disposition', `attachment; filename="gstr3b_${from}_${to}.csv"`);
        res.send(gstr3bToCsv(body.data));
    }
    else {
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Content-Disposition', `attachment; filename="gstr3b_${from}_${to}.json"`);
        res.send(JSON.stringify(body.data, null, 2));
    }
}
const handlers = { exportGstr1, exportGstr3b };
module.exports = handlers;
module.exports.default = handlers;
//# sourceMappingURL=gstFilingController.js.map