"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.previewCutoverHandler = previewCutoverHandler;
exports.commitCutoverHandler = commitCutoverHandler;
const prisma_1 = require("../../lib/prisma");
const tenantScope_1 = require("../../lib/tenantScope");
const cutover_1 = require("../../lib/ledger/cutover");
const buildLines_1 = require("../../lib/ledger/buildLines");
const httpErrors_1 = require("../../lib/httpErrors");
async function previewCutoverHandler(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const r = await prisma_1.prisma.$transaction((tx) => (0, cutover_1.previewCutover)(tx, userId));
        res.json({ success: true, data: r });
    }
    catch (err) {
        if ((0, httpErrors_1.handleLedgerError)(res, err))
            return;
        if (err instanceof buildLines_1.LedgerError) {
            res.status(400).json({ success: false, message: err.message });
            return;
        }
        const name = err?.name;
        if (name === 'UnauthorizedError') {
            res.status(401).json({ success: false, message: 'Unauthorized' });
            return;
        }
        console.error('previewCutover error:', err);
        res.status(500).json({ success: false, message: 'Failed to preview cutover' });
    }
}
async function commitCutoverHandler(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const r = await prisma_1.prisma.$transaction((tx) => (0, cutover_1.commitCutover)(tx, userId));
        res.json({
            success: true,
            message: 'Opening balances posted; ledger is now live',
            data: { entryId: r?.id ?? null },
        });
    }
    catch (err) {
        if ((0, httpErrors_1.handleLedgerError)(res, err))
            return;
        if (err instanceof buildLines_1.LedgerError) {
            res.status(400).json({ success: false, message: err.message });
            return;
        }
        const name = err?.name;
        if (name === 'UnauthorizedError') {
            res.status(401).json({ success: false, message: 'Unauthorized' });
            return;
        }
        console.error('commitCutover error:', err);
        res.status(500).json({ success: false, message: 'Failed to commit cutover' });
    }
}
//# sourceMappingURL=ledgerCutoverController.js.map