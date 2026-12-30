"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.resolveEntityLabel = resolveEntityLabel;
const REGISTRY = {
    Invoice: (r) => r.invoiceNumber,
    Quotation: (r) => r.quotationNumber,
    CreditNote: (r) => r.creditNoteNumber,
    DebitNote: (r) => r.debitNoteNumber,
    Purchase: (r) => r.purchaseNumber,
    PurchaseOrder: (r) => r.orderNumber,
    Customer: (r) => r.name,
    Supplier: (r) => r.name,
    Product: (r) => r.productName ?? r.name,
    Expense: (r) => r.title ?? r.reference,
    User: (r) => r.email,
    BankDetail: (r) => r.bankName ?? r.accountHoldername ?? r.accountNumber,
    TaxRate: (r) => r.name,
    Currency: (r) => r.code ?? r.name,
    Brand: (r) => r.name,
    Category: (r) => r.name,
    Unit: (r) => r.name,
    ExpenseCategory: (r) => r.title ?? r.name,
    DeliveryChallan: (r) => r.challanNumber,
    Reminder: (r) => r.title,
};
function resolveEntityLabel(model, record) {
    if (!record)
        return null;
    const fn = REGISTRY[model];
    const value = fn ? fn(record) : undefined;
    if (value != null && value !== '')
        return String(value);
    return record.id != null ? String(record.id) : null;
}
module.exports = { resolveEntityLabel };
module.exports.resolveEntityLabel = resolveEntityLabel;
//# sourceMappingURL=auditLabels.js.map