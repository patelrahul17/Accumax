"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.listCountryPacks = listCountryPacks;
exports.ledgerStatus = ledgerStatus;
exports.applyCountryPack = applyCountryPack;
const prisma_1 = require("../../lib/prisma");
const tenantScope_1 = require("../../lib/tenantScope");
const packs_1 = require("../../lib/ledger/packs");
const applyPack_1 = require("../../lib/ledger/applyPack");
const buildLines_1 = require("../../lib/ledger/buildLines");
const seedTransactionCategories_1 = require("../../prisma/seedTransactionCategories");
const ensureDefaultTaxGroup_1 = require("../../lib/tax/ensureDefaultTaxGroup");
async function listCountryPacks(_req, res) {
    const packs = packs_1.COUNTRY_CODES.map((code) => {
        const p = packs_1.COUNTRY_PACKS[code];
        return {
            countryCode: p.countryCode, name: p.name,
            defaultFunctionalCurrency: p.defaultFunctionalCurrency,
            fiscalYearStartMonth: p.fiscalYearStartMonth,
            taxRegime: p.taxRegime, accountCount: p.accounts.length,
        };
    });
    res.json({ success: true, data: { packs } });
}
async function ledgerStatus(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const s = await prisma_1.prisma.companySettings.findFirst({
            where: { userId },
            select: {
                countryCode: true,
                functionalCurrency: true,
                fiscalYearStartMonth: true,
                goLiveDate: true,
                ledgerInitialized: true,
            },
        });
        res.json({
            success: true,
            data: {
                configured: !!s?.countryCode,
                ledgerInitialized: !!s?.ledgerInitialized,
                countryCode: s?.countryCode ?? null,
                functionalCurrency: s?.functionalCurrency ?? null,
                fiscalYearStartMonth: s?.fiscalYearStartMonth ?? null,
                goLiveDate: s?.goLiveDate ?? null,
            },
        });
    }
    catch (err) {
        const name = err?.name;
        if (name === 'UnauthorizedError') {
            res.status(401).json({ success: false, message: 'Unauthorized' });
            return;
        }
        console.error('ledgerStatus error:', err);
        res.status(500).json({ success: false, message: 'Failed to fetch ledger status' });
    }
}
async function applyCountryPack(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { countryCode, functionalCurrency, fiscalYearStartMonth, goLiveDate } = req.body ?? {};
        if (!countryCode || !packs_1.COUNTRY_CODES.includes(countryCode)) {
            res.status(400).json({ success: false, message: 'Invalid or unsupported countryCode' });
            return;
        }
        if (!goLiveDate) {
            res.status(400).json({ success: false, message: 'goLiveDate is required' });
            return;
        }
        const goLive = new Date(goLiveDate);
        if (Number.isNaN(goLive.getTime())) {
            res.status(400).json({ success: false, message: 'goLiveDate is invalid' });
            return;
        }
        await prisma_1.prisma.$transaction((tx) => (0, applyPack_1.applyPack)(tx, {
            userId, countryCode,
            functionalCurrency: functionalCurrency || undefined,
            fiscalYearStartMonth: fiscalYearStartMonth ? Number(fiscalYearStartMonth) : undefined,
            goLiveDate: goLive,
        }));
        try {
            await (0, seedTransactionCategories_1.seedTransactionCategoriesForUser)(userId);
            await (0, ensureDefaultTaxGroup_1.ensureDefaultTaxGroup)(userId);
        }
        catch (seedErr) {
            console.warn('post-applyPack seed skipped (non-fatal):', seedErr);
        }
        res.json({ success: true, message: 'Ledger configured', data: { countryCode } });
    }
    catch (err) {
        if (err instanceof buildLines_1.LedgerError) {
            res.status(400).json({ success: false, message: err.message });
            return;
        }
        const name = err?.name;
        if (name === 'UnauthorizedError') {
            res.status(401).json({ success: false, message: 'Unauthorized' });
            return;
        }
        console.error('applyCountryPack error:', err);
        res.status(500).json({ success: false, message: 'Failed to configure ledger' });
    }
}
//# sourceMappingURL=ledgerSetupController.js.map