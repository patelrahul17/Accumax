"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const authMiddleware_1 = require("../middleware/authMiddleware");
const requirePermission_1 = require("../middleware/requirePermission");
const exportController_1 = require("../controllers/exportController");
function requireOwner(req, res, next) {
    if (req.actor?.isOwner) {
        next();
        return;
    }
    res.status(403).json({ success: false, message: 'Owner access required' });
}
const router = (0, express_1.Router)();
router.use(authMiddleware_1.protect);
router.get('/export/journal-entries.csv', (0, requirePermission_1.requirePermission)('journal-entries', 'view'), exportController_1.exportJournalEntries);
router.get('/export/chart-of-accounts.csv', (0, requirePermission_1.requirePermission)('chart-of-accounts', 'view'), exportController_1.exportChartOfAccounts);
router.get('/export/invoices.csv', (0, requirePermission_1.requirePermission)('invoices', 'view'), exportController_1.exportInvoices);
router.get('/export/invoice-items.csv', (0, requirePermission_1.requirePermission)('invoices', 'view'), exportController_1.exportInvoiceItems);
router.get('/export/customers.csv', (0, requirePermission_1.requirePermission)('customers', 'view'), exportController_1.exportCustomers);
router.get('/export/products.csv', (0, requirePermission_1.requirePermission)('product-services', 'view'), exportController_1.exportProducts);
router.get('/export/bank-transactions.csv', (0, requirePermission_1.requirePermission)('banking', 'view'), exportController_1.exportBankTransactions);
router.get('/export/trial-balance.csv', (0, requirePermission_1.requirePermission)('accounting-reports', 'view'), exportController_1.exportTrialBalance);
router.get('/export/balance-sheet.csv', (0, requirePermission_1.requirePermission)('accounting-reports', 'view'), exportController_1.exportBalanceSheet);
router.get('/export/profit-and-loss.csv', (0, requirePermission_1.requirePermission)('accounting-reports', 'view'), exportController_1.exportProfitAndLoss);
router.get('/export/ar-aging.csv', (0, requirePermission_1.requirePermission)('accounting-reports', 'view'), exportController_1.exportArAging);
router.get('/export/ap-aging.csv', (0, requirePermission_1.requirePermission)('accounting-reports', 'view'), exportController_1.exportApAging);
router.get('/export/backup.zip', (0, requirePermission_1.requirePermission)('settings', 'view'), requireOwner, exportController_1.exportBackupZip);
exports.default = router;
module.exports = router;
//# sourceMappingURL=exportRoutes.js.map