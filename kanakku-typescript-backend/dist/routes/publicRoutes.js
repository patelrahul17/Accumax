"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || function (mod) {
    if (mod && mod.__esModule) return mod;
    var result = {};
    if (mod != null) for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
    __setModuleDefault(result, mod);
    return result;
};
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = __importStar(require("express"));
const express_rate_limit_1 = __importDefault(require("express-rate-limit"));
const prisma_1 = require("../lib/prisma");
const razorpayGateway_1 = require("../lib/paymentGateways/razorpayGateway");
const stripeGateway_1 = require("../lib/paymentGateways/stripeGateway");
const configSecret_1 = require("../lib/configSecret");
const router = (0, express_1.Router)();
const limiter = (0, express_rate_limit_1.default)({
    windowMs: 60 * 1000,
    max: 60,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, message: 'Too many requests' },
});
router.get('/invoices/:token', limiter, async (req, res) => {
    try {
        const { token } = req.params;
        if (!token || token.length < 32) {
            res.status(404).json({ success: false, message: 'Not found' });
            return;
        }
        const invoice = await prisma_1.prisma.invoice.findUnique({
            where: { publicViewToken: token },
            include: {
                billToCustomer: { select: { name: true, email: true, phone: true, billingAddress: true } },
                billFromUser: { select: { firstName: true, lastName: true } },
                bank: { select: { accountHoldername: true, bankName: true, branchName: true, accountNumber: true, IFSCCode: true } },
            },
        });
        if (!invoice || !invoice.publicViewEnabled || invoice.isDeleted) {
            res.status(404).json({ success: false, message: 'Not found' });
            return;
        }
        const company = await prisma_1.prisma.companySettings.findUnique({
            where: { userId: invoice.userId },
            select: { companyName: true, email: true, phone: true, address: true, publicBaseUrl: true, merchantUpiId: true, merchantName: true, gstin: true, vatNumber: true, abn: true, nzGstNumber: true, taxRegime: true },
        });
        const sanitized = {
            invoiceNumber: invoice.invoiceNumber,
            invoiceType: invoice.invoiceType,
            invoiceDate: invoice.invoiceDate,
            dueDate: invoice.dueDate,
            status: invoice.status,
            currency: null,
            items: invoice.items,
            taxableAmount: invoice.taxableAmount,
            totalDiscount: invoice.totalDiscount,
            vat: invoice.vat,
            TotalAmount: invoice.TotalAmount,
            paymentOptions: invoice.paymentOptions ?? [],
            customer: invoice.billToCustomer
                ? {
                    name: invoice.billToCustomer.name,
                    email: invoice.billToCustomer.email,
                    phone: invoice.billToCustomer.phone,
                    billingAddress: invoice.billToCustomer.billingAddress,
                }
                : null,
            billFrom: invoice.billFromUser
                ? { firstName: invoice.billFromUser.firstName, lastName: invoice.billFromUser.lastName }
                : null,
            notes: invoice.notes || null,
            termsAndCondition: invoice.termsAndCondition || null,
            bank: invoice.bank
                ? {
                    accountHoldername: invoice.bank.accountHoldername || '',
                    bankName: invoice.bank.bankName || '',
                    branchName: invoice.bank.branchName || '',
                    accountNumber: invoice.bank.accountNumber || '',
                    IFSCCode: invoice.bank.IFSCCode || '',
                }
                : null,
            company,
        };
        res.json({ success: true, data: { invoice: sanitized } });
    }
    catch (err) {
        console.error('public invoice fetch error:', err);
        res.status(500).json({ success: false, message: 'Failed to load invoice' });
    }
});
router.post('/razorpay/webhook', express_1.default.raw({ type: 'application/json' }), async (req, res) => {
    try {
        const rawBody = req.body instanceof Buffer ? req.body.toString('utf-8') : JSON.stringify(req.body);
        let preview = null;
        try {
            preview = JSON.parse(rawBody);
        }
        catch { }
        const orderId = preview?.payload?.payment?.entity?.order_id;
        if (!orderId) {
            res.status(400).json({ success: false, message: 'Missing order_id' });
            return;
        }
        const txn = await prisma_1.prisma.paymentTransaction.findFirst({
            where: { gatewayOrderId: orderId, kind: 'RAZORPAY' },
        });
        if (!txn) {
            res.status(200).json({ success: true, message: 'Unknown order, ignoring' });
            return;
        }
        const cfg = await prisma_1.prisma.gatewayConfig.findUnique({
            where: { userId_kind: { userId: txn.userId, kind: 'RAZORPAY' } },
        });
        if (!cfg) {
            res.status(200).json({ success: true, message: 'No config, ignoring' });
            return;
        }
        const headers = {};
        for (const [k, v] of Object.entries(req.headers)) {
            if (typeof v === 'string')
                headers[k.toLowerCase()] = v;
        }
        const decryptedConfig = (0, configSecret_1.decryptConfigSecrets)(cfg.config, (0, configSecret_1.gatewaySecretKeys)('RAZORPAY'));
        const event = razorpayGateway_1.razorpayGateway.verifyWebhook(headers, rawBody, decryptedConfig);
        if (!event) {
            res.status(400).json({ success: false, message: 'Invalid webhook signature' });
            return;
        }
        if (event.type === 'payment.captured' && event.paymentId) {
            if (txn.status !== 'CAPTURED') {
                await prisma_1.prisma.paymentTransaction.update({
                    where: { id: txn.id },
                    data: { status: 'CAPTURED', gatewayPaymentId: event.paymentId },
                });
            }
        }
        else if (event.type === 'payment.failed') {
            if (txn.status === 'CREATED' || txn.status === 'PENDING') {
                await prisma_1.prisma.paymentTransaction.update({ where: { id: txn.id }, data: { status: 'FAILED' } });
            }
        }
        else if (event.type === 'refund.processed' && event.refundId) {
            await prisma_1.prisma.refund.updateMany({
                where: { paymentTransactionId: txn.id, gatewayRefundId: event.refundId },
                data: { status: 'CAPTURED' },
            });
        }
        res.status(200).json({ success: true });
    }
    catch (err) {
        console.error('razorpay webhook error:', err);
        res.status(500).json({ success: false, message: 'Webhook processing error' });
    }
});
router.post('/stripe/webhook', express_1.default.raw({ type: 'application/json' }), async (req, res) => {
    try {
        const rawBody = req.body instanceof Buffer ? req.body.toString('utf-8') : JSON.stringify(req.body);
        let preview = null;
        try {
            preview = JSON.parse(rawBody);
        }
        catch { }
        const sessionId = preview?.data?.object?.id;
        if (!sessionId) {
            res.status(400).json({ success: false, message: 'Missing session id' });
            return;
        }
        const txn = await prisma_1.prisma.paymentTransaction.findFirst({
            where: { gatewayOrderId: sessionId, kind: 'STRIPE' },
        });
        if (!txn) {
            res.status(200).json({ success: true, message: 'Unknown session, ignoring' });
            return;
        }
        const cfg = await prisma_1.prisma.gatewayConfig.findUnique({
            where: { userId_kind: { userId: txn.userId, kind: 'STRIPE' } },
        });
        if (!cfg) {
            res.status(200).json({ success: true, message: 'No config, ignoring' });
            return;
        }
        const headers = {};
        for (const [k, v] of Object.entries(req.headers)) {
            if (typeof v === 'string')
                headers[k.toLowerCase()] = v;
        }
        const decryptedConfig = (0, configSecret_1.decryptConfigSecrets)(cfg.config, (0, configSecret_1.gatewaySecretKeys)('STRIPE'));
        const event = stripeGateway_1.stripeGateway.verifyWebhook(headers, rawBody, decryptedConfig);
        if (!event) {
            res.status(400).json({ success: false, message: 'Invalid webhook signature' });
            return;
        }
        if (event.type === 'checkout.session.completed' && event.paymentId) {
            if (txn.status !== 'CAPTURED') {
                await prisma_1.prisma.paymentTransaction.update({
                    where: { id: txn.id },
                    data: { status: 'CAPTURED', gatewayPaymentId: event.paymentId },
                });
            }
        }
        else if (event.type === 'charge.refunded' && event.refundId) {
            await prisma_1.prisma.refund.updateMany({
                where: { paymentTransactionId: txn.id, gatewayRefundId: event.refundId },
                data: { status: 'CAPTURED' },
            });
        }
        res.status(200).json({ success: true });
    }
    catch (err) {
        console.error('stripe webhook error:', err);
        res.status(500).json({ success: false, message: 'Webhook processing error' });
    }
});
module.exports = router;
//# sourceMappingURL=publicRoutes.js.map