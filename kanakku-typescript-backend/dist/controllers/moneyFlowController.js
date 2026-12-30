"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getTransactionTypes = getTransactionTypes;
exports.explain = explain;
exports.unexplainTxn = unexplainTxn;
const types_1 = require("../lib/moneyFlow/types");
const tenantScope_1 = require("../lib/tenantScope");
const prismaError_1 = require("../middleware/prismaError");
const httpErrors_1 = require("../lib/httpErrors");
const explainPosting_1 = require("../lib/moneyFlow/explainPosting");
async function getTransactionTypes(_req, res) {
    res.status(200).json({ success: true, data: types_1.TRANSACTION_TYPES, userPaymentReasons: types_1.USER_PAYMENT_REASONS });
}
async function explain(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const body = req.body;
        const out = await (0, explainPosting_1.explainAndPost)({
            bankTxnId: id,
            userId,
            transactionTypeKey: body.transactionTypeKey,
            categoryId: body.categoryId,
            payToUserId: body.payToUserId,
            taxTreatment: body.taxTreatment,
            manualTaxAmount: body.manualTaxAmount,
            explainedDescription: body.explainedDescription,
            attachment: body.attachment,
            assetType: body.assetType,
            depreciationMethod: body.depreciationMethod,
            assetLifeMonths: body.assetLifeMonths,
            invoiceId: body.invoiceId,
            billId: body.billId,
            creditNoteId: body.creditNoteId,
            assetId: body.assetId,
            reason: body.reason,
        });
        res.status(200).json({ success: true, data: out });
    }
    catch (err) {
        if (err instanceof explainPosting_1.ExplainError) {
            res.status(err.status).json({ success: false, message: err.message });
            return;
        }
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(err.status).json({ success: false, message: err.message });
            return;
        }
        if ((0, httpErrors_1.handleLedgerError)(res, err))
            return;
        (0, prismaError_1.sendPrismaError)(res, err);
    }
}
async function unexplainTxn(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        await (0, explainPosting_1.unexplain)({ bankTxnId: id, userId });
        res.status(200).json({ success: true, message: 'Transaction un-explained' });
    }
    catch (err) {
        if (err instanceof explainPosting_1.ExplainError) {
            res.status(err.status).json({ success: false, message: err.message });
            return;
        }
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(err.status).json({ success: false, message: err.message });
            return;
        }
        if ((0, httpErrors_1.handleLedgerError)(res, err))
            return;
        (0, prismaError_1.sendPrismaError)(res, err);
    }
}
module.exports = { getTransactionTypes, explain, unexplainTxn };
module.exports.getTransactionTypes = getTransactionTypes;
module.exports.explain = explain;
module.exports.unexplainTxn = unexplainTxn;
//# sourceMappingURL=moneyFlowController.js.map