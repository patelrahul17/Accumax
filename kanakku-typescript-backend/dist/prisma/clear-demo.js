"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const client_1 = require("@prisma/client");
const prisma = new client_1.PrismaClient();
const px = prisma;
const DEMO_EMAIL = 'admin@demo.kanakku.local';
const DEMO_OWNER_ID = 'demo-admin-1';
const confirm = process.argv.includes('--confirm') || process.env['CONFIRM'] === 'yes';
async function countAiChatMessages(demoUserIds) {
    const sessions = await prisma.aiChatSession.findMany({
        where: { userId: { in: demoUserIds } },
        select: { id: true },
    });
    if (!sessions.length)
        return 0;
    return prisma.aiChatMessage.count({
        where: { sessionId: { in: sessions.map((s) => s.id) } },
    });
}
async function countJournalLines(demoUserIds) {
    const entries = await prisma.journalEntry.findMany({
        where: { userId: { in: demoUserIds } },
        select: { id: true },
    });
    if (!entries.length)
        return 0;
    return prisma.journalLine.count({
        where: { journalEntryId: { in: entries.map((e) => e.id) } },
    });
}
async function main() {
    console.log('=== Kanakku demo purge ===');
    console.log(`Mode: ${confirm ? 'CONFIRMED — will delete' : 'DRY RUN — no writes'}`);
    const demoOwner = await prisma.user.findFirst({
        where: { email: DEMO_EMAIL },
    });
    if (!demoOwner) {
        console.log('Demo owner not found; nothing to purge.');
        return;
    }
    const staffUsers = await prisma.user.findMany({
        where: { ownerId: demoOwner.id },
        select: { id: true },
    });
    const demoUserIds = [demoOwner.id, ...staffUsers.map((u) => u.id)];
    console.log(`\nDemo owner: ${demoOwner.email} (${demoOwner.id})`);
    console.log(`Demo users: ${demoUserIds.length} (owner + ${staffUsers.length} staff)\n`);
    const cntAiChatMessage = await countAiChatMessages(demoUserIds);
    const cntAiChatSession = await prisma.aiChatSession.count({ where: { userId: { in: demoUserIds } } });
    const cntAiExtractionJob = await prisma.aiExtractionJob.count({ where: { userId: { in: demoUserIds } } });
    const cntAiUsageLog = await prisma.aiUsageLog.count({ where: { userId: { in: demoUserIds } } });
    const cntRefund = await prisma.refund.count({ where: { userId: { in: demoUserIds } } });
    const cntPaymentTransaction = await prisma.paymentTransaction.count({ where: { userId: { in: demoUserIds } } });
    const cntPaymentLinkMethod = await prisma.paymentLinkMethod.count({ where: { userId: { in: demoUserIds } } });
    const cntEInvoiceRecord = await prisma.eInvoiceRecord.count({ where: { userId: { in: demoUserIds } } });
    const cntInvoicePayment = await prisma.invoicePayment.count({
        where: { invoice: { userId: { in: demoUserIds } } },
    });
    const cntCreditNote = await prisma.creditNote.count({ where: { userId: { in: demoUserIds } } });
    const cntDeliveryChallan = await prisma.deliveryChallan.count({ where: { userId: { in: demoUserIds } } });
    const cntInvoice = await prisma.invoice.count({ where: { userId: { in: demoUserIds } } });
    const cntQuotation = await prisma.quotation.count({ where: { userId: { in: demoUserIds } } });
    const cntExpenseChangeLog = await prisma.expenseChangeLog.count({
        where: { expense: { userId: { in: demoUserIds } } },
    });
    const cntExpense = await prisma.expense.count({ where: { userId: { in: demoUserIds } } });
    const cntSupplierPayment = await prisma.supplierPayment.count({
        where: { purchase: { userId: { in: demoUserIds } } },
    });
    const cntDebitNote = await prisma.debitNote.count({ where: { userId: { in: demoUserIds } } });
    const cntPurchase = await prisma.purchase.count({ where: { userId: { in: demoUserIds } } });
    const cntPurchaseOrder = await prisma.purchaseOrder.count({ where: { userId: { in: demoUserIds } } });
    const cntBankTransaction = await prisma.bankTransaction.count({
        where: { bankAccount: { userId: { in: demoUserIds } } },
    });
    const cntBankDetail = await prisma.bankDetail.count({ where: { userId: { in: demoUserIds } } });
    const cntPettyCashTransaction = await prisma.pettyCashTransaction.count({
        where: { remarks: { startsWith: 'DEMO-PC' } },
    });
    const cntPettyCash = await prisma.pettyCash.count({
        where: { transactions: { none: {} } },
    });
    const cntPayRunLine = await px['payRunLine'].count({ where: { payRun: { userId: { in: demoUserIds } } } });
    const cntPayRun = await px['payRun'].count({ where: { userId: { in: demoUserIds } } });
    const cntPayrollProfile = await px['payrollProfile'].count({ where: { userId: { in: demoUserIds } } });
    const cntJournalLine = await countJournalLines(demoUserIds);
    const cntJournalEntry = await prisma.journalEntry.count({ where: { userId: { in: demoUserIds } } });
    const cntLedgerAccountMapping = await prisma.ledgerAccountMapping.count({ where: { userId: { in: demoUserIds } } });
    const cntAccountChild = await prisma.account.count({ where: { userId: { in: demoUserIds }, parentId: { not: null } } });
    const cntAccountParent = await prisma.account.count({ where: { userId: { in: demoUserIds }, parentId: null } });
    const cntAccountingPeriod = await prisma.accountingPeriod.count({ where: { userId: { in: demoUserIds } } });
    const cntBudget = await prisma.budget.count({ where: { userId: { in: demoUserIds } } });
    const cntFixedAsset = await prisma.fixedAsset.count({ where: { userId: { in: demoUserIds } } });
    const cntExchangeRate = await prisma.exchangeRate.count({ where: { userId: { in: demoUserIds } } });
    const cntCostCenter = await prisma.costCenter.count({ where: { userId: { in: demoUserIds } } });
    const cntProject = await prisma.project.count({ where: { userId: { in: demoUserIds } } });
    const cntTransactionCategory = await prisma.transactionCategory.count({ where: { userId: { in: demoUserIds } } });
    const cntInventory = await prisma.inventory.count({
        where: {
            OR: [{ userId: { in: demoUserIds } }, { product: { code: { startsWith: 'DEMO-' } } }],
        },
    });
    const cntProduct = await prisma.product.count({ where: { code: { startsWith: 'DEMO-' } } });
    const cntTaxRate = await prisma.taxRate.count({ where: { userId: { in: demoUserIds } } });
    const cntExpenseCategory = await prisma.expenseCategory.count({ where: { title: { startsWith: 'Demo ' } } });
    const cntVehicle = await prisma.vehicle.count({ where: { userId: { in: demoUserIds } } });
    const cntReminder = await prisma.reminder.count({ where: { createdBy: { in: demoUserIds } } });
    const cntCustomer = await prisma.customer.count({ where: { userId: { in: demoUserIds } } });
    const cntSupplier = await prisma.supplier.count({ where: { user_id: { in: demoUserIds } } });
    const cntGatewayConfig = await prisma.gatewayConfig.count({ where: { userId: { in: demoUserIds } } });
    const cntMessagingConfig = await prisma.messagingConfig.count({ where: { userId: { in: demoUserIds } } });
    const cntAiConfig = await prisma.aiConfig.count({ where: { userId: { in: demoUserIds } } });
    const cntAccountingIntegration = await prisma.accountingIntegration.count({ where: { userId: { in: demoUserIds } } });
    const cntLocalization = await prisma.localization.count({ where: { userId: { in: demoUserIds } } });
    const cntCompanySettings = await prisma.companySettings.count({ where: { userId: { in: demoUserIds } } });
    const cntStaffUsers = staffUsers.length;
    const cntOwnerUser = 1;
    const rows = [
        ['AiChatMessage (cascade)', cntAiChatMessage],
        ['AiChatSession', cntAiChatSession],
        ['AiExtractionJob', cntAiExtractionJob],
        ['AiUsageLog', cntAiUsageLog],
        ['Refund', cntRefund],
        ['PaymentTransaction', cntPaymentTransaction],
        ['PaymentLinkMethod', cntPaymentLinkMethod],
        ['EInvoiceRecord', cntEInvoiceRecord],
        ['InvoicePayment', cntInvoicePayment],
        ['CreditNote', cntCreditNote],
        ['DeliveryChallan', cntDeliveryChallan],
        ['Invoice', cntInvoice],
        ['Quotation', cntQuotation],
        ['ExpenseChangeLog', cntExpenseChangeLog],
        ['Expense', cntExpense],
        ['SupplierPayment', cntSupplierPayment],
        ['DebitNote', cntDebitNote],
        ['Purchase', cntPurchase],
        ['PurchaseOrder', cntPurchaseOrder],
        ['BankTransaction', cntBankTransaction],
        ['BankDetail', cntBankDetail],
        ['PettyCashTransaction (DEMO-PC*)', cntPettyCashTransaction],
        ['PettyCash (orphaned)', cntPettyCash],
        ['PayRunLine (cascade)', cntPayRunLine],
        ['PayRun', cntPayRun],
        ['PayrollProfile', cntPayrollProfile],
        ['JournalLine (cascade)', cntJournalLine],
        ['JournalEntry', cntJournalEntry],
        ['LedgerAccountMapping', cntLedgerAccountMapping],
        ['Account (child, parentId!=null)', cntAccountChild],
        ['Account (parent, parentId=null)', cntAccountParent],
        ['AccountingPeriod', cntAccountingPeriod],
        ['Budget', cntBudget],
        ['FixedAsset', cntFixedAsset],
        ['ExchangeRate', cntExchangeRate],
        ['CostCenter', cntCostCenter],
        ['Project', cntProject],
        ['TransactionCategory', cntTransactionCategory],
        ['Inventory (demo)', cntInventory],
        ['Product (DEMO-*)', cntProduct],
        ['TaxRate', cntTaxRate],
        ['ExpenseCategory (Demo *)', cntExpenseCategory],
        ['Vehicle', cntVehicle],
        ['Reminder', cntReminder],
        ['Customer', cntCustomer],
        ['Supplier', cntSupplier],
        ['GatewayConfig', cntGatewayConfig],
        ['MessagingConfig', cntMessagingConfig],
        ['AiConfig', cntAiConfig],
        ['AccountingIntegration', cntAccountingIntegration],
        ['Localization', cntLocalization],
        ['CompanySettings', cntCompanySettings],
        ['User (staff, ownerId=demo)', cntStaffUsers],
        ['User (owner)', cntOwnerUser],
    ];
    const maxLabel = Math.max(...rows.map(([l]) => l.length));
    console.log(`${'Model'.padEnd(maxLabel)}  Count`);
    console.log(`${'-'.repeat(maxLabel)}  -----`);
    for (const [label, count] of rows) {
        console.log(`${label.padEnd(maxLabel)}  ${count}`);
    }
    console.log('');
    if (!confirm) {
        console.log('DRY RUN — no rows deleted. Re-run with --confirm to execute.');
        return;
    }
    console.log('Executing purge inside a single transaction...');
    let totalDeleted = 0;
    const deletedCounts = {};
    function track(model, result) {
        deletedCounts[model] = result.count;
        totalDeleted += result.count;
        if (result.count > 0) {
            console.log(`  [OK] ${model}: ${result.count} rows`);
        }
    }
    await prisma.$transaction(async (tx) => {
        const sessionIds = (await tx.aiChatSession.findMany({
            where: { userId: { in: demoUserIds } },
            select: { id: true },
        })).map((s) => s.id);
        if (sessionIds.length) {
            track('AiChatMessage', await tx.aiChatMessage.deleteMany({ where: { sessionId: { in: sessionIds } } }));
        }
        track('AiChatSession', await tx.aiChatSession.deleteMany({ where: { userId: { in: demoUserIds } } }));
        await tx.aiExtractionJob.updateMany({
            where: { userId: { in: demoUserIds }, resultingPurchaseId: { not: null } },
            data: { resultingPurchaseId: null },
        });
        track('AiExtractionJob', await tx.aiExtractionJob.deleteMany({ where: { userId: { in: demoUserIds } } }));
        track('AiUsageLog', await tx.aiUsageLog.deleteMany({ where: { userId: { in: demoUserIds } } }));
        track('Refund', await tx.refund.deleteMany({ where: { userId: { in: demoUserIds } } }));
        await tx.invoicePayment.updateMany({
            where: {
                paymentTransactionId: { not: null },
                invoice: { userId: { in: demoUserIds } },
            },
            data: { paymentTransactionId: null },
        });
        track('PaymentTransaction', await tx.paymentTransaction.deleteMany({ where: { userId: { in: demoUserIds } } }));
        track('PaymentLinkMethod', await tx.paymentLinkMethod.deleteMany({ where: { userId: { in: demoUserIds } } }));
        track('EInvoiceRecord', await tx.eInvoiceRecord.deleteMany({ where: { userId: { in: demoUserIds } } }));
        await tx.invoice.updateMany({
            where: {
                userId: { in: demoUserIds },
                OR: [{ parentInvoice: { not: null } }, { convertedFromId: { not: null } }],
            },
            data: { parentInvoice: null, convertedFromId: null, convertedAt: null },
        });
        track('InvoicePayment', await tx.invoicePayment.deleteMany({ where: { invoice: { userId: { in: demoUserIds } } } }));
        track('CreditNote', await tx.creditNote.deleteMany({ where: { userId: { in: demoUserIds } } }));
        track('DeliveryChallan', await tx.deliveryChallan.deleteMany({ where: { userId: { in: demoUserIds } } }));
        track('Quotation', await tx.quotation.deleteMany({ where: { userId: { in: demoUserIds } } }));
        track('Invoice', await tx.invoice.deleteMany({ where: { userId: { in: demoUserIds } } }));
        track('ExpenseChangeLog', await tx.expenseChangeLog.deleteMany({ where: { expense: { userId: { in: demoUserIds } } } }));
        track('Expense (children)', await tx.expense.deleteMany({ where: { userId: { in: demoUserIds }, parentExpense: { not: null } } }));
        track('Expense (parents)', await tx.expense.deleteMany({ where: { userId: { in: demoUserIds } } }));
        track('SupplierPayment', await tx.supplierPayment.deleteMany({ where: { purchase: { userId: { in: demoUserIds } } } }));
        track('DebitNote', await tx.debitNote.deleteMany({ where: { userId: { in: demoUserIds } } }));
        track('Purchase', await tx.purchase.deleteMany({ where: { userId: { in: demoUserIds } } }));
        track('PurchaseOrder', await tx.purchaseOrder.deleteMany({ where: { userId: { in: demoUserIds } } }));
        track('BankTransaction', await tx.bankTransaction.deleteMany({ where: { bankAccount: { userId: { in: demoUserIds } } } }));
        track('BankDetail', await tx.bankDetail.deleteMany({ where: { userId: { in: demoUserIds } } }));
        track('PettyCashTransaction', await tx.pettyCashTransaction.deleteMany({ where: { remarks: { startsWith: 'DEMO-PC' } } }));
        track('PettyCash', await tx.pettyCash.deleteMany({ where: { transactions: { none: {} } } }));
        const ptx = tx;
        track('PayRunLine', await ptx['payRunLine'].deleteMany({ where: { payRun: { userId: { in: demoUserIds } } } }));
        track('PayRun', await ptx['payRun'].deleteMany({ where: { userId: { in: demoUserIds } } }));
        track('PayrollProfile', await ptx['payrollProfile'].deleteMany({ where: { userId: { in: demoUserIds } } }));
        const journalEntryIds = (await tx.journalEntry.findMany({ where: { userId: { in: demoUserIds } }, select: { id: true } })).map((e) => e.id);
        if (journalEntryIds.length) {
            track('JournalLine', await tx.journalLine.deleteMany({ where: { journalEntryId: { in: journalEntryIds } } }));
        }
        await tx.journalEntry.updateMany({
            where: { userId: { in: demoUserIds }, reversedById: { not: null } },
            data: { reversedById: null },
        });
        track('JournalEntry', await tx.journalEntry.deleteMany({ where: { userId: { in: demoUserIds } } }));
        track('LedgerAccountMapping', await tx.ledgerAccountMapping.deleteMany({ where: { userId: { in: demoUserIds } } }));
        track('TransactionCategory', await tx.transactionCategory.deleteMany({ where: { userId: { in: demoUserIds } } }));
        track('Budget', await tx.budget.deleteMany({ where: { userId: { in: demoUserIds } } }));
        track('Account (children)', await tx.account.deleteMany({ where: { userId: { in: demoUserIds }, parentId: { not: null } } }));
        track('Account (parents)', await tx.account.deleteMany({ where: { userId: { in: demoUserIds } } }));
        track('AccountingPeriod', await tx.accountingPeriod.deleteMany({ where: { userId: { in: demoUserIds } } }));
        track('FixedAsset', await tx.fixedAsset.deleteMany({ where: { userId: { in: demoUserIds } } }));
        track('ExchangeRate', await tx.exchangeRate.deleteMany({ where: { userId: { in: demoUserIds } } }));
        track('CostCenter', await tx.costCenter.deleteMany({ where: { userId: { in: demoUserIds } } }));
        track('Project', await tx.project.deleteMany({ where: { userId: { in: demoUserIds } } }));
        track('Inventory (demo-product)', await tx.inventory.deleteMany({ where: { product: { code: { startsWith: 'DEMO-' } } } }));
        track('Inventory (demo-user)', await tx.inventory.deleteMany({ where: { userId: { in: demoUserIds } } }));
        track('Product (DEMO-)', await tx.product.deleteMany({ where: { code: { startsWith: 'DEMO-' } } }));
        track('TaxRate', await tx.taxRate.deleteMany({ where: { userId: { in: demoUserIds } } }));
        track('ExpenseCategory (Demo )', await tx.expenseCategory.deleteMany({ where: { title: { startsWith: 'Demo ' } } }));
        track('Vehicle', await tx.vehicle.deleteMany({ where: { userId: { in: demoUserIds } } }));
        track('Reminder', await tx.reminder.deleteMany({ where: { createdBy: { in: demoUserIds } } }));
        track('Customer', await tx.customer.deleteMany({ where: { userId: { in: demoUserIds } } }));
        track('Supplier', await tx.supplier.deleteMany({ where: { user_id: { in: demoUserIds } } }));
        track('GatewayConfig', await tx.gatewayConfig.deleteMany({ where: { userId: { in: demoUserIds } } }));
        track('MessagingConfig', await tx.messagingConfig.deleteMany({ where: { userId: { in: demoUserIds } } }));
        track('AiConfig', await tx.aiConfig.deleteMany({ where: { userId: { in: demoUserIds } } }));
        track('AccountingIntegration', await tx.accountingIntegration.deleteMany({ where: { userId: { in: demoUserIds } } }));
        track('Localization', await tx.localization.deleteMany({ where: { userId: { in: demoUserIds } } }));
        track('CompanySettings', await tx.companySettings.deleteMany({ where: { userId: { in: demoUserIds } } }));
        if (staffUsers.length) {
            track('User (staff)', await tx.user.deleteMany({ where: { ownerId: demoOwner.id } }));
        }
        track('User (owner)', await tx.user.deleteMany({ where: { id: demoOwner.id } }));
    }, {
        timeout: 120_000,
    });
    const tablesDeleted = Object.values(deletedCounts).filter((c) => c > 0).length;
    console.log(`\nPurge complete: ${totalDeleted} rows across ${tablesDeleted} tables deleted. Demo tenant removed; baseline intact.`);
}
main()
    .then(() => prisma.$disconnect())
    .then(() => process.exit(process.exitCode ?? 0))
    .catch(async (err) => {
    console.error('Fatal error during purge:', err);
    await prisma.$disconnect();
    process.exit(1);
});
//# sourceMappingURL=clear-demo.js.map