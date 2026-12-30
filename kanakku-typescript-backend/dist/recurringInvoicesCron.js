"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.runRecurringInvoiceCron = runRecurringInvoiceCron;
const node_cron_1 = __importDefault(require("node-cron"));
const runner_1 = require("./lib/recurring/runner");
const ENABLED = (process.env.RECURRING_INVOICES_CRON_ENABLED ?? '1') !== '0';
async function runRecurringInvoiceCron() {
    console.log(`[recurringInvoicesCron] Tick at ${new Date().toISOString()}`);
    try {
        const { processed, successes, failures } = await (0, runner_1.runDueSchedules)();
        if (processed === 0) {
            console.log('[recurringInvoicesCron] No due schedules.');
            return;
        }
        console.log(`[recurringInvoicesCron] Processed ${processed}. Successes: ${successes.length}, Failures: ${failures.length}`);
        for (const s of successes)
            console.log(`  ✓ ${s.scheduleId} → ${s.invoiceNumber} (${s.status})`);
        for (const f of failures)
            console.error(`  ✗ ${f.scheduleId}: ${f.error}`);
    }
    catch (err) {
        console.error('[recurringInvoicesCron] Top-level error:', err);
    }
}
if (ENABLED) {
    node_cron_1.default.schedule('0 0 * * *', runRecurringInvoiceCron);
    console.log('[recurringInvoicesCron] Scheduled (daily 00:00).');
}
else {
    console.log('[recurringInvoicesCron] Disabled via env.');
}
module.exports = { runRecurringInvoiceCron };
//# sourceMappingURL=recurringInvoicesCron.js.map