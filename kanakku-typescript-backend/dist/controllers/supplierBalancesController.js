"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.supplierBalances = supplierBalances;
const client_1 = require("@prisma/client");
const prisma_1 = require("../lib/prisma");
const tenantScope_1 = require("../lib/tenantScope");
const contactIdentity_1 = require("../lib/contacts/contactIdentity");
const csv_1 = require("../lib/export/csv");
const ZERO = () => new client_1.Prisma.Decimal(0);
async function buildSupplierBalances(userId) {
    const buckets = new Map();
    const ensure = (contactId, identity) => {
        let b = buckets.get(contactId);
        if (!b) {
            b = {
                contactId,
                firstName: identity?.firstName,
                lastName: identity?.lastName,
                organisation: identity?.organisation,
                bills: ZERO(),
                paymentsAndReturns: ZERO(),
            };
            buckets.set(contactId, b);
        }
        else if (identity && !b.organisation && !b.firstName && !b.lastName) {
            b.firstName = identity.firstName;
            b.lastName = identity.lastName;
            b.organisation = identity.organisation;
        }
        return b;
    };
    const purchases = await prisma_1.prisma.purchase.findMany({
        where: {
            userId,
            isDeleted: false,
            status: { notIn: ['new', 'cancelled'] },
            approvalStatus: { in: ['NOT_REQUIRED', 'APPROVED'] },
            contactId: { not: null },
        },
        select: {
            contactId: true,
            totalAmount: true,
            contact: { select: { firstName: true, lastName: true, organisation: true } },
        },
    });
    for (const p of purchases) {
        if (!p.contactId)
            continue;
        const b = ensure(p.contactId, p.contact);
        b.bills = b.bills.plus(p.totalAmount ?? 0);
    }
    const payments = await prisma_1.prisma.supplierPayment.findMany({
        where: {
            isVoided: false,
            isDeleted: false,
            contactId: { not: null },
            purchase: { is: { userId } },
        },
        select: {
            contactId: true,
            paidAmount: true,
            contact: { select: { firstName: true, lastName: true, organisation: true } },
        },
    });
    for (const pay of payments) {
        if (!pay.contactId)
            continue;
        const b = ensure(pay.contactId, pay.contact);
        b.paymentsAndReturns = b.paymentsAndReturns.plus(pay.paidAmount ?? 0);
    }
    const debitNotes = await prisma_1.prisma.debitNote.findMany({
        where: {
            userId,
            isDeleted: false,
            status: { notIn: ['new', 'cancelled'] },
            contactId: { not: null },
        },
        select: {
            contactId: true,
            totalAmount: true,
            contact: { select: { firstName: true, lastName: true, organisation: true } },
        },
    });
    for (const dn of debitNotes) {
        if (!dn.contactId)
            continue;
        const b = ensure(dn.contactId, dn.contact);
        b.paymentsAndReturns = b.paymentsAndReturns.plus(dn.totalAmount ?? 0);
    }
    let runBills = ZERO();
    let runDebit = ZERO();
    const rows = [];
    for (const b of buckets.values()) {
        const balance = b.bills.minus(b.paymentsAndReturns);
        runBills = runBills.plus(b.bills);
        runDebit = runDebit.plus(b.paymentsAndReturns);
        rows.push({
            contactId: b.contactId,
            name: (0, contactIdentity_1.resolveDisplayName)(b),
            bills: b.bills.toString(),
            paymentsAndReturns: b.paymentsAndReturns.toString(),
            balance: balance.toString(),
            _balance: balance,
        });
    }
    rows.sort((a, b) => {
        const cmp = b._balance.comparedTo(a._balance);
        if (cmp !== 0)
            return cmp;
        return a.name.localeCompare(b.name);
    });
    const cleanRows = rows.map(({ _balance, ...r }) => r);
    return {
        rows: cleanRows,
        totals: {
            bills: runBills.toString(),
            paymentsAndReturns: runDebit.toString(),
            balance: runBills.minus(runDebit).toString(),
        },
    };
}
const CSV_COLUMNS = [
    { key: 'name', header: 'Supplier' },
    { key: 'bills', header: 'Credit (Bills)' },
    { key: 'paymentsAndReturns', header: 'Debit (Payments & Returns)' },
    { key: 'balance', header: 'Balance Due' },
];
function sendCsv(res, filename, csv) {
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(csv);
}
async function supplierBalances(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { rows, totals } = await buildSupplierBalances(userId);
        const wantsCsv = req.query.format === 'csv' || /\.csv$/i.test(req.path) || /\.csv$/i.test(req.originalUrl.split('?')[0]);
        if (wantsCsv) {
            const csvRows = [
                ...rows.map((r) => ({ ...r })),
                {
                    name: 'TOTAL',
                    bills: totals.bills,
                    paymentsAndReturns: totals.paymentsAndReturns,
                    balance: totals.balance,
                },
            ];
            sendCsv(res, 'supplier-balances.csv', (0, csv_1.toCsv)(csvRows, CSV_COLUMNS));
            return;
        }
        res.json({ success: true, data: { rows, totals } });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(err.status).json({ success: false, message: err.message });
            return;
        }
        console.error('Error building supplier balances report:', err);
        res.status(500).json({
            success: false,
            message: 'Failed to build supplier balances report',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
//# sourceMappingURL=supplierBalancesController.js.map