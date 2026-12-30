"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.OUTSTANDING_TOLERANCE = void 0;
exports.deriveInvoiceStatus = deriveInvoiceStatus;
exports.getInvoiceSettlement = getInvoiceSettlement;
exports.recomputeInvoiceStatus = recomputeInvoiceStatus;
const client_1 = require("@prisma/client");
const aging_1 = require("./reports/aging");
exports.OUTSTANDING_TOLERANCE = new client_1.Prisma.Decimal('0.005');
const ZERO = new client_1.Prisma.Decimal(0);
function deriveInvoiceStatus(totalAmount, totalPaid, creditNoted, currentStatus) {
    const outstanding = (0, aging_1.netInvoiceOutstanding)(totalAmount, totalPaid, creditNoted);
    const settled = new client_1.Prisma.Decimal(totalPaid.toString()).add(new client_1.Prisma.Decimal(creditNoted.toString()));
    let status;
    if (outstanding.lte(exports.OUTSTANDING_TOLERANCE)) {
        status = 'PAID';
    }
    else if (settled.gt(exports.OUTSTANDING_TOLERANCE)) {
        status = 'PARTIALLY_PAID';
    }
    else if (currentStatus && currentStatus !== 'PAID' && currentStatus !== 'PARTIALLY_PAID') {
        status = currentStatus;
    }
    else {
        status = 'UNPAID';
    }
    return { outstanding, status };
}
async function getInvoiceSettlement(db, invoiceId, userId) {
    const [paymentAgg, creditNotes] = await Promise.all([
        db.invoicePayment.aggregate({
            where: { invoiceId, isVoided: false },
            _sum: { amount: true },
        }),
        db.creditNote.findMany({
            where: { userId, isDeleted: false, invoiceId },
            select: { invoiceId: true, totalAmount: true },
        }),
    ]);
    const totalPaid = new client_1.Prisma.Decimal((paymentAgg._sum.amount ?? 0).toString());
    const creditNoted = (0, aging_1.creditNoteTotalsByInvoice)(creditNotes).get(invoiceId) ?? ZERO;
    return { totalPaid, creditNoted };
}
async function recomputeInvoiceStatus(db, invoiceId, userId) {
    const invoice = await db.invoice.findFirst({
        where: { id: invoiceId, userId },
        select: { id: true, TotalAmount: true, status: true },
    });
    if (!invoice)
        return null;
    if (invoice.status === 'CANCELLED')
        return null;
    const { totalPaid, creditNoted } = await getInvoiceSettlement(db, invoiceId, userId);
    const derived = deriveInvoiceStatus(invoice.TotalAmount, totalPaid, creditNoted, invoice.status);
    if (derived.status !== invoice.status) {
        await db.invoice.update({ where: { id: invoiceId }, data: { status: derived.status } });
    }
    return derived;
}
//# sourceMappingURL=invoiceOutstanding.js.map