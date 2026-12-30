"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.createOrUpdateEmailSettings = createOrUpdateEmailSettings;
exports.getEmailSettings = getEmailSettings;
exports.sendTestEmail = sendTestEmail;
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const prisma_1 = require("../lib/prisma");
const tenantScope_1 = require("../lib/tenantScope");
const prismaError_1 = require("../middleware/prismaError");
const emailSecret_1 = require("../lib/emailSecret");
function handleUnauthorized(res, err) {
    if (err instanceof tenantScope_1.UnauthorizedError) {
        res.status(err.status).json({ success: false, message: err.message });
        return true;
    }
    return false;
}
function toNullableString(value) {
    if (value === undefined || value === null || value === '')
        return undefined;
    return String(value);
}
function maskSettings(settings) {
    if (!settings)
        return settings;
    const { smtpPassword, nodePassword, resendApiKey, ...rest } = settings;
    return {
        ...rest,
        smtpPassword: '',
        nodePassword: '',
        resendApiKey: '',
        hasSmtpPassword: !!smtpPassword,
        hasNodePassword: !!nodePassword,
        hasResendApiKey: !!resendApiKey,
    };
}
function toOptionalBoolean(value) {
    if (value === undefined || value === null || value === '')
        return undefined;
    if (typeof value === 'boolean')
        return value;
    return value === 'true' || value === '1' || value === 1;
}
function updateEnvFile(newVars) {
    try {
        const envPath = path_1.default.join(__dirname, '../.env');
        const envData = fs_1.default.existsSync(envPath) ? fs_1.default.readFileSync(envPath, 'utf-8') : '';
        const envObj = {};
        envData.split('\n').forEach((line) => {
            const [key, value] = line.split('=');
            if (key)
                envObj[key.trim()] = value ? value.trim() : '';
        });
        Object.keys(newVars).forEach((key) => {
            const v = newVars[key];
            envObj[key] = v === undefined || v === null ? '' : String(v);
        });
        const updatedData = Object.entries(envObj)
            .map(([key, value]) => `${key}=${value}`)
            .join('\n');
        fs_1.default.writeFileSync(envPath, updatedData, 'utf-8');
    }
    catch (err) {
        console.warn('[emailSettings] could not update .env (non-fatal):', err instanceof Error ? err.message : err);
    }
}
async function createOrUpdateEmailSettings(req, res) {
    try {
        const body = req.body;
        let userId;
        try {
            userId = (0, tenantScope_1.requireUserId)(req);
        }
        catch (err) {
            if (body.userId) {
                userId = body.userId;
            }
            else {
                throw err;
            }
        }
        const data = {
            provider_type: body.provider_type,
            nodeFromName: body.nodeFromName,
            nodeFromEmail: body.nodeFromEmail,
            nodeReplyTo: body.nodeReplyTo,
            nodeHost: body.nodeHost,
            nodePort: toNullableString(body.nodePort),
            nodeUsername: body.nodeUsername,
            smtpFromName: body.smtpFromName,
            smtpFromEmail: body.smtpFromEmail,
            smtpReplyTo: body.smtpReplyTo,
            smtpHost: body.smtpHost,
            smtpPort: toNullableString(body.smtpPort),
            smtpUsername: body.smtpUsername,
            resendFromName: body.resendFromName,
            resendFromEmail: body.resendFromEmail,
            resendReplyTo: body.resendReplyTo,
            smtp_status: toOptionalBoolean(body.smtp_status),
            node_status: toOptionalBoolean(body.node_status),
            resend_status: toOptionalBoolean(body.resend_status),
            userId,
        };
        const secretInputs = {
            nodePassword: body.nodePassword,
            smtpPassword: body.smtpPassword,
            resendApiKey: body.resendApiKey,
        };
        for (const [field, value] of Object.entries(secretInputs)) {
            if (typeof value === 'string' && value.trim() !== '') {
                data[field] = (0, emailSecret_1.encryptSecret)(value);
            }
        }
        const existing = await prisma_1.prisma.emailSettings.findFirst({ where: { userId } });
        const settings = existing
            ? await prisma_1.prisma.emailSettings.update({
                where: { id: existing.id },
                data,
            })
            : await prisma_1.prisma.emailSettings.create({ data });
        try {
            const mailer = require('../utils/mailer');
            mailer.clearMailerCache?.();
        }
        catch {
        }
        if (body.provider_type === 'SMTP') {
            updateEnvFile({
                SMTP_HOST: body.smtpHost,
                SMTP_PORT: body.smtpPort,
                SMTP_SECURE: body.smtp_status || false,
                SMTP_EMAIL: body.smtpFromEmail,
            });
        }
        else if (body.provider_type === 'NODE') {
            updateEnvFile({
                NODE_HOST: body.nodeHost,
                NODE_PORT: body.nodePort,
                NODE_EMAIL: body.nodeFromEmail,
            });
        }
        else if (body.provider_type === 'RESEND') {
            updateEnvFile({
                RESEND_FROM_EMAIL: body.resendFromEmail,
                RESEND_FROM_NAME: body.resendFromName,
            });
        }
        res.status(200).json({
            success: true,
            message: 'Email settings saved successfully',
            data: maskSettings(settings),
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        (0, prismaError_1.sendPrismaError)(res, err);
    }
}
async function getEmailSettings(req, res) {
    try {
        let userId = req.query.userId ?? undefined;
        if (!userId) {
            try {
                userId = (0, tenantScope_1.requireUserId)(req);
            }
            catch {
                userId = undefined;
            }
        }
        const settings = userId
            ? await prisma_1.prisma.emailSettings.findFirst({ where: { userId } })
            : null;
        res.status(200).json({
            success: true,
            data: maskSettings(settings) ?? {},
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        res.status(500).json({
            success: false,
            message: 'Error fetching email settings',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function sendTestEmail(req, res) {
    try {
        let userId;
        try {
            userId = (0, tenantScope_1.requireUserId)(req);
        }
        catch {
            userId = req.body.userId;
        }
        let recipient = req.body.to?.trim();
        if (!recipient && userId) {
            const u = await prisma_1.prisma.user.findUnique({ where: { id: userId }, select: { email: true } });
            recipient = u?.email ?? undefined;
        }
        if (!recipient) {
            res.status(400).json({ success: false, message: 'A recipient email is required.' });
            return;
        }
        const mailer = require('../utils/mailer');
        await mailer.sendMail({
            to: recipient,
            subject: 'Kanakku test email',
            html: '<p>This is a test email from your Kanakku email configuration.</p>' +
                '<p>If you received this, your active email provider is working correctly.</p>',
        });
        res.status(200).json({ success: true, message: `Test email sent to ${recipient}.` });
    }
    catch (err) {
        if (err.code === 'EMAIL_NOT_CONFIGURED') {
            res.status(422).json({ success: false, message: err.message });
            return;
        }
        res.status(500).json({
            success: false,
            message: 'Failed to send test email. Check your provider configuration.',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
module.exports = {
    createOrUpdateEmailSettings,
    getEmailSettings,
    sendTestEmail,
};
module.exports.createOrUpdateEmailSettings = createOrUpdateEmailSettings;
module.exports.getEmailSettings = getEmailSettings;
module.exports.sendTestEmail = sendTestEmail;
//# sourceMappingURL=emailSettingsController.js.map