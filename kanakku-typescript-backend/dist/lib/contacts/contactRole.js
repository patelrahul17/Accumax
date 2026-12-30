"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.deriveRole = deriveRole;
exports.contactViewWhere = contactViewWhere;
function deriveRole(flags) {
    return { isClient: flags.hasClientTxn, isSupplier: flags.hasSupplierTxn };
}
const CLIENT_SOME = {
    OR: [
        { invoicesAsContact: { some: { isDeleted: false } } },
        { quotationsAsContact: { some: { isDeleted: false } } },
        { challansAsContact: { some: { isDeleted: false } } },
    ],
};
const SUPPLIER_SOME = {
    OR: [
        { purchasesAsContact: { some: { isDeleted: false } } },
        { purchaseOrdersAsContact: { some: { isDeleted: false } } },
        { debitNotesAsContact: { some: { isDeleted: false } } },
        { expensesAsContact: { some: { isDeleted: false } } },
    ],
};
function contactViewWhere(userId, view) {
    const base = { userId, isDeleted: false };
    switch (view) {
        case 'all': return { userId };
        case 'all-active': return { ...base, status: 'ACTIVE' };
        case 'hidden': return { ...base, status: 'HIDDEN' };
        case 'clients': return { ...base, status: 'ACTIVE', ...CLIENT_SOME };
        case 'suppliers': return { ...base, status: 'ACTIVE', ...SUPPLIER_SOME };
        case 'clients-open-invoices':
            return { ...base, status: 'ACTIVE', invoicesAsContact: { some: { isDeleted: false, status: { not: 'PAID' } } } };
        case 'suppliers-open-bills':
            return { ...base, status: 'ACTIVE', purchasesAsContact: { some: { isDeleted: false, status: { not: 'paid' } } } };
    }
}
//# sourceMappingURL=contactRole.js.map