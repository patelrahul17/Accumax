"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.runRecurringExpenseCron = runRecurringExpenseCron;
const node_cron_1 = __importDefault(require("node-cron"));
const recurringExpenseRunner_1 = require("./lib/recurringExpenseRunner");
const ENABLED = (process.env.RECURRING_EXPENSES_CRON_ENABLED ?? '1') !== '0';
async function runRecurringExpenseCron() {
    console.log(`[recurringExpensesCron] Tick at ${new Date().toISOString()}`);
    try {
        const { processed, successes, failures } = await (0, recurringExpenseRunner_1.runDueRecurringExpenses)();
        if (processed === 0) {
            console.log('[recurringExpensesCron] No due expenses.');
            return;
        }
        console.log(`[recurringExpensesCron] Processed ${processed}. Successes: ${successes.length}, Failures: ${failures.length}`);
        for (const s of successes)
            console.log(`  ✓ ${s}`);
        for (const f of failures)
            console.error(`  ✗ ${f.id}: ${f.error}`);
    }
    catch (err) {
        console.error('[recurringExpensesCron] Top-level error:', err);
    }
}
if (ENABLED) {
    node_cron_1.default.schedule('0 0 * * *', runRecurringExpenseCron);
    console.log('[recurringExpensesCron] Scheduled (daily 00:00).');
}
else {
    console.log('[recurringExpensesCron] Disabled via env.');
}
module.exports = { runRecurringExpenseCron };
//# sourceMappingURL=recurringExpensesCron.js.map