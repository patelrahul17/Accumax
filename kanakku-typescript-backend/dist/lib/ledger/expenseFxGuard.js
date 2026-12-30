"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.resolveExpenseFxRate = resolveExpenseFxRate;
const exchangeRates_1 = require("./exchangeRates");
async function resolveExpenseFxRate(db, userId, currencyCode, suppliedRate, date) {
    if (!currencyCode)
        return { rate: undefined };
    const baseCurrencyRow = await db.currency.findFirst({
        where: { isDefault: true, isDeleted: false },
        select: { code: true },
    });
    const baseCurrencyCode = baseCurrencyRow?.code ?? null;
    if (baseCurrencyCode && currencyCode === baseCurrencyCode)
        return { rate: undefined };
    if (suppliedRate !== undefined)
        return { rate: suppliedRate };
    const toCurrency = baseCurrencyCode ?? 'BASE';
    const dbRate = await (0, exchangeRates_1.loadRate)(db, userId, currencyCode, toCurrency, date);
    if (dbRate !== null)
        return { rate: dbRate };
    return {
        rate: undefined,
        error: `No exchange rate configured for ${currencyCode}. ` +
            `Add one under Exchange Rates before recording foreign-currency expenses.`,
    };
}
//# sourceMappingURL=expenseFxGuard.js.map