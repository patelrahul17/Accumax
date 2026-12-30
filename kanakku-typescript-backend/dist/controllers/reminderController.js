"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getReminders = getReminders;
exports.getReminderById = getReminderById;
exports.createReminder = createReminder;
exports.createReminderQuotation = createReminderQuotation;
exports.updateReminder = updateReminder;
exports.updateReminderQuotation = updateReminderQuotation;
exports.deleteReminder = deleteReminder;
exports.toggleReminderStatus = toggleReminderStatus;
exports.sendManualReminder = sendManualReminder;
exports.getRemindersByType = getRemindersByType;
exports.getReminderStats = getReminderStats;
exports.getInvoicePlaceholders = getInvoicePlaceholders;
exports.getQuotationPlaceholders = getQuotationPlaceholders;
exports.triggerReminderCron = triggerReminderCron;
const prisma_1 = require("../lib/prisma");
const tenantScope_1 = require("../lib/tenantScope");
const contactIdentity_1 = require("../lib/contacts/contactIdentity");
const cronModule = require('../invoiceReminderCron');
function handleUnauthorized(res, err) {
    if (err instanceof tenantScope_1.UnauthorizedError) {
        res.status(err.status).json({ success: false, message: err.message });
        return true;
    }
    return false;
}
function toOptionalInt(value) {
    if (value === undefined || value === null || value === '')
        return undefined;
    const n = Number(value);
    return Number.isFinite(n) ? Math.trunc(n) : undefined;
}
const VALID_REMINDER_TYPES = new Set([
    'automatic',
    'manual',
    'automatic_Purchase',
    'manual_purchase',
    'automatic_quotation',
    'manual_quotation',
]);
const REMINDER_BY_TYPE_ALLOWED = new Set([
    'automatic',
    'manual',
    'automatic_Purchase',
    'manual_purchase',
]);
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const partyContactSelect = {
    id: true,
    firstName: true,
    lastName: true,
    organisation: true,
    email: true,
    mobile: true,
    telephone: true,
    image: true,
};
const listInclude = {
    targetInvoiceRel: {
        select: {
            invoiceNumber: true,
            TotalAmount: true,
            customer: { select: { name: true } },
            contact: { select: partyContactSelect },
            billToContact: { select: partyContactSelect },
        },
    },
    targetCustomerRel: { select: { name: true, email: true } },
    targetContactRel: { select: partyContactSelect },
    createdByUser: { select: { firstName: true, lastName: true, email: true } },
};
const detailInclude = {
    targetInvoiceRel: {
        select: {
            invoiceNumber: true,
            TotalAmount: true,
            dueDate: true,
            customer: { select: { name: true } },
            contact: { select: partyContactSelect },
            billToContact: { select: partyContactSelect },
        },
    },
    targetCustomerRel: { select: { name: true, email: true, phone: true } },
    targetContactRel: { select: partyContactSelect },
    createdByUser: { select: { firstName: true, lastName: true, email: true } },
    company: { select: { companyName: true } },
};
const quotationCreateInclude = {
    targetInvoiceRel: {
        select: {
            invoiceNumber: true,
            TotalAmount: true,
            customer: { select: { name: true } },
        },
    },
    targetQuotationRel: {
        select: {
            quotationId: true,
            TotalAmount: true,
            customer: { select: { name: true } },
        },
    },
    targetCustomerRel: { select: { name: true, email: true } },
    createdByUser: { select: { firstName: true, lastName: true, email: true } },
};
const quotationUpdateInclude = {
    targetQuotationRel: {
        select: {
            quotationId: true,
            TotalAmount: true,
            customer: { select: { name: true } },
        },
    },
    targetCustomerRel: { select: { name: true, email: true } },
    createdByUser: { select: { firstName: true, lastName: true, email: true } },
};
const manualReminderInclude = {
    targetInvoiceRel: true,
    targetCustomerRel: true,
    createdByUser: true,
};
function resolveContactName(contact) {
    return contact ? (0, contactIdentity_1.resolveDisplayName)(contact) : '';
}
function synthesizeCustomer(contact) {
    const name = resolveContactName(contact);
    return name ? { name, email: contact?.email ?? null } : null;
}
function synthesizeCustomerWithPhone(contact) {
    const name = resolveContactName(contact);
    return name
        ? { name, email: contact?.email ?? null, phone: (contact?.mobile || contact?.telephone) ?? null }
        : null;
}
function synthesizeCustomerNameOnly(contact) {
    const name = resolveContactName(contact);
    return name ? { name } : null;
}
async function getReminders(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { search = '', type = '', status = '' } = req.query;
        const where = { createdBy: userId };
        if (type)
            where.type = type;
        if (status)
            where.status = status;
        if (search) {
            where.OR = [
                { name: { contains: search } },
                {
                    emailConfig: {
                        path: ['subject'],
                        string_contains: search,
                        mode: 'insensitive',
                    },
                },
            ];
        }
        const reminders = await prisma_1.prisma.reminder.findMany({
            where,
            include: listInclude,
            orderBy: { createdAt: 'desc' },
        });
        const resolvedReminders = reminders.map((r) => ({
            ...r,
            targetCustomerRel: r.targetCustomerRel ?? synthesizeCustomer(r.targetContactRel),
            targetInvoiceRel: r.targetInvoiceRel
                ? {
                    ...r.targetInvoiceRel,
                    customer: r.targetInvoiceRel.customer ??
                        synthesizeCustomerNameOnly(r.targetInvoiceRel.contact ?? r.targetInvoiceRel.billToContact),
                }
                : r.targetInvoiceRel,
        }));
        res.status(200).json({
            success: true,
            message: 'Reminders fetched successfully',
            data: {
                reminders: resolvedReminders,
            },
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        res.status(500).json({
            success: false,
            message: 'Failed to fetch reminders',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function getReminderById(req, res) {
    try {
        const { id } = req.params;
        const reminder = await prisma_1.prisma.reminder.findUnique({
            where: { id },
            include: detailInclude,
        });
        if (!reminder) {
            res.status(404).json({
                success: false,
                message: 'Reminder not found',
            });
            return;
        }
        if (reminder.createdBy !== (0, tenantScope_1.requireUserId)(req)) {
            res.status(403).json({
                success: false,
                message: 'Access denied',
            });
            return;
        }
        const resolvedReminder = {
            ...reminder,
            targetCustomerRel: reminder.targetCustomerRel ?? synthesizeCustomerWithPhone(reminder.targetContactRel),
            targetInvoiceRel: reminder.targetInvoiceRel
                ? {
                    ...reminder.targetInvoiceRel,
                    customer: reminder.targetInvoiceRel.customer ??
                        synthesizeCustomerNameOnly(reminder.targetInvoiceRel.contact ?? reminder.targetInvoiceRel.billToContact),
                }
                : reminder.targetInvoiceRel,
        };
        res.status(200).json({
            success: true,
            message: 'Reminder fetched successfully',
            data: resolvedReminder,
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        res.status(500).json({
            success: false,
            message: 'Failed to fetch reminder',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function createReminder(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { name, type, remindDays, remindTiming, remindEvent, isEnabled, emailConfig, targetInvoice, targetCustomer, manualReminderData, } = req.body;
        const user = await prisma_1.prisma.user.findUnique({ where: { id: userId } });
        if (!user) {
            res.status(404).json({
                success: false,
                message: 'User not found',
            });
            return;
        }
        const company = await prisma_1.prisma.companySettings.findFirst({ where: { userId } });
        if (!company) {
            res.status(404).json({
                success: false,
                message: 'Company settings not found',
            });
            return;
        }
        if (type === 'manual') {
            if (targetInvoice) {
                const invoice = await prisma_1.prisma.invoice.findUnique({ where: { id: targetInvoice } });
                if (!invoice) {
                    res.status(404).json({
                        success: false,
                        message: 'Target invoice not found',
                    });
                    return;
                }
            }
            if (targetCustomer) {
                const customer = await prisma_1.prisma.customer.findUnique({ where: { id: targetCustomer } });
                if (!customer) {
                    res.status(404).json({
                        success: false,
                        message: 'Target customer not found',
                    });
                    return;
                }
            }
        }
        const data = {
            name: name ?? '',
            type: (type ?? 'automatic'),
            isEnabled: isEnabled ?? true,
            emailConfig: (emailConfig ?? {}),
            createdByUser: { connect: { id: userId } },
            company: { connect: { id: company.id } },
        };
        if (type === 'automatic' || type === 'automatic_Purchase') {
            if (remindDays !== undefined)
                data.remindDays = toOptionalInt(remindDays);
            if (remindTiming !== undefined)
                data.remindTiming = remindTiming;
            if (remindEvent !== undefined)
                data.remindEvent = remindEvent;
        }
        else if (type === 'manual' || type === 'manual_purchase') {
            if (targetInvoice)
                data.targetInvoiceRel = { connect: { id: targetInvoice } };
            if (targetCustomer)
                data.targetCustomerRel = { connect: { id: targetCustomer } };
            if (manualReminderData !== undefined) {
                data.manualReminderData = manualReminderData;
            }
        }
        const created = await prisma_1.prisma.reminder.create({ data });
        const reminder = await prisma_1.prisma.reminder.findUnique({
            where: { id: created.id },
            include: listInclude,
        });
        res.status(201).json({
            success: true,
            message: 'Reminder created successfully',
            data: reminder,
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        res.status(500).json({
            success: false,
            message: 'Failed to create reminder',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function createReminderQuotation(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { name, type, remindDays, remindTiming, remindEvent, isEnabled, emailConfig, targetInvoice, targetQuotation, targetCustomer, manualReminderData, } = req.body;
        const user = await prisma_1.prisma.user.findUnique({ where: { id: userId } });
        if (!user) {
            res.status(404).json({ success: false, message: 'User not found' });
            return;
        }
        const company = await prisma_1.prisma.companySettings.findFirst({ where: { userId } });
        if (!company) {
            res.status(404).json({ success: false, message: 'Company not found' });
            return;
        }
        if (type === 'manual' || type === 'manual_purchase' || type === 'manual_quotation') {
            if (targetInvoice) {
                const invoice = await prisma_1.prisma.invoice.findUnique({ where: { id: targetInvoice } });
                if (!invoice) {
                    res.status(404).json({ success: false, message: 'Target invoice not found' });
                    return;
                }
            }
            if (targetQuotation) {
                const quotation = await prisma_1.prisma.quotation.findUnique({ where: { id: targetQuotation } });
                if (!quotation) {
                    res.status(404).json({ success: false, message: 'Target quotation not found' });
                    return;
                }
            }
            if (targetCustomer) {
                const customer = await prisma_1.prisma.customer.findUnique({ where: { id: targetCustomer } });
                if (!customer) {
                    res.status(404).json({ success: false, message: 'Target customer not found' });
                    return;
                }
            }
        }
        const data = {
            name: name ?? '',
            type: (type ?? 'automatic'),
            isEnabled: isEnabled ?? true,
            emailConfig: (emailConfig ?? {}),
            createdByUser: { connect: { id: userId } },
            company: { connect: { id: company.id } },
        };
        if (type === 'automatic' ||
            type === 'automatic_Purchase' ||
            type === 'automatic_quotation') {
            if (remindDays !== undefined)
                data.remindDays = toOptionalInt(remindDays);
            if (remindTiming !== undefined)
                data.remindTiming = remindTiming;
            if (remindEvent !== undefined)
                data.remindEvent = remindEvent;
        }
        else {
            if (targetInvoice)
                data.targetInvoiceRel = { connect: { id: targetInvoice } };
            if (targetQuotation)
                data.targetQuotationRel = { connect: { id: targetQuotation } };
            if (targetCustomer)
                data.targetCustomerRel = { connect: { id: targetCustomer } };
            if (manualReminderData !== undefined) {
                data.manualReminderData = manualReminderData;
            }
        }
        const created = await prisma_1.prisma.reminder.create({ data });
        const reminder = await prisma_1.prisma.reminder.findUnique({
            where: { id: created.id },
            include: quotationCreateInclude,
        });
        res.status(201).json({
            success: true,
            message: 'Reminder created successfully',
            data: reminder,
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        res.status(500).json({
            success: false,
            message: 'Failed to create reminder',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function updateReminder(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id: reminderId } = req.params;
        const updateBody = req.body;
        const reminder = await prisma_1.prisma.reminder.findUnique({ where: { id: reminderId } });
        if (!reminder) {
            res.status(404).json({
                success: false,
                message: 'Reminder not found',
            });
            return;
        }
        if (reminder.createdBy !== userId) {
            res.status(403).json({
                success: false,
                message: 'Access denied',
            });
            return;
        }
        const data = {};
        if (updateBody.name !== undefined)
            data.name = updateBody.name;
        if (updateBody.type !== undefined)
            data.type = updateBody.type;
        if (updateBody.isEnabled !== undefined)
            data.isEnabled = Boolean(updateBody.isEnabled);
        if (updateBody.emailConfig !== undefined) {
            data.emailConfig = updateBody.emailConfig;
        }
        if (updateBody.remindDays !== undefined)
            data.remindDays = toOptionalInt(updateBody.remindDays);
        if (updateBody.remindTiming !== undefined) {
            data.remindTiming = updateBody.remindTiming;
        }
        if (updateBody.remindEvent !== undefined) {
            data.remindEvent = updateBody.remindEvent;
        }
        if (updateBody.status !== undefined)
            data.status = updateBody.status;
        if (updateBody.manualReminderData !== undefined) {
            data.manualReminderData = updateBody.manualReminderData;
        }
        if (updateBody.targetInvoice !== undefined) {
            if (updateBody.targetInvoice) {
                data.targetInvoiceRel = { connect: { id: updateBody.targetInvoice } };
            }
            else {
                data.targetInvoiceRel = { disconnect: true };
            }
        }
        if (updateBody.targetCustomer !== undefined) {
            if (updateBody.targetCustomer) {
                data.targetCustomerRel = { connect: { id: updateBody.targetCustomer } };
            }
            else {
                data.targetCustomerRel = { disconnect: true };
            }
        }
        if (updateBody.targetQuotation !== undefined) {
            if (updateBody.targetQuotation) {
                data.targetQuotationRel = { connect: { id: updateBody.targetQuotation } };
            }
            else {
                data.targetQuotationRel = { disconnect: true };
            }
        }
        const updatedReminder = await prisma_1.prisma.reminder.update({
            where: { id: reminderId },
            data,
            include: listInclude,
        });
        res.status(200).json({
            success: true,
            message: 'Reminder updated successfully',
            data: updatedReminder,
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        res.status(500).json({
            success: false,
            message: 'Failed to update reminder',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function updateReminderQuotation(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id: reminderId } = req.params;
        const updateBody = req.body;
        const reminder = await prisma_1.prisma.reminder.findUnique({ where: { id: reminderId } });
        if (!reminder) {
            res.status(404).json({
                success: false,
                message: 'Quotation reminder not found',
            });
            return;
        }
        if (!['manual_quotation', 'automatic_quotation'].includes(reminder.type)) {
            res.status(400).json({
                success: false,
                message: 'This reminder is not a quotation reminder',
            });
            return;
        }
        if (reminder.createdBy !== userId) {
            res.status(403).json({
                success: false,
                message: 'Access denied',
            });
            return;
        }
        if (updateBody.targetQuotation) {
            const quotation = await prisma_1.prisma.quotation.findUnique({
                where: { id: updateBody.targetQuotation },
            });
            if (!quotation) {
                res.status(404).json({
                    success: false,
                    message: 'Target quotation not found',
                });
                return;
            }
        }
        if (updateBody.targetCustomer) {
            const customer = await prisma_1.prisma.customer.findUnique({
                where: { id: updateBody.targetCustomer },
            });
            if (!customer) {
                res.status(404).json({
                    success: false,
                    message: 'Target customer not found',
                });
                return;
            }
        }
        if (updateBody.emailConfig) {
            const { fromEmail, cc, bcc } = updateBody.emailConfig;
            if (fromEmail && !EMAIL_REGEX.test(fromEmail)) {
                res.status(400).json({
                    success: false,
                    message: 'Invalid "fromEmail" format',
                });
                return;
            }
            if (cc && !cc.every((email) => EMAIL_REGEX.test(email))) {
                res.status(400).json({
                    success: false,
                    message: 'Invalid "cc" email format',
                });
                return;
            }
            if (bcc && !bcc.every((email) => EMAIL_REGEX.test(email))) {
                res.status(400).json({
                    success: false,
                    message: 'Invalid "bcc" email format',
                });
                return;
            }
        }
        const data = {};
        if (updateBody.name !== undefined)
            data.name = updateBody.name;
        if (updateBody.type !== undefined)
            data.type = updateBody.type;
        if (updateBody.isEnabled !== undefined)
            data.isEnabled = Boolean(updateBody.isEnabled);
        if (updateBody.emailConfig !== undefined) {
            data.emailConfig = updateBody.emailConfig;
        }
        if (updateBody.remindDays !== undefined)
            data.remindDays = toOptionalInt(updateBody.remindDays);
        if (updateBody.remindTiming !== undefined) {
            data.remindTiming = updateBody.remindTiming;
        }
        if (updateBody.remindEvent !== undefined) {
            data.remindEvent = updateBody.remindEvent;
        }
        if (updateBody.status !== undefined)
            data.status = updateBody.status;
        if (updateBody.manualReminderData !== undefined) {
            data.manualReminderData = updateBody.manualReminderData;
        }
        if (updateBody.targetQuotation !== undefined) {
            if (updateBody.targetQuotation) {
                data.targetQuotationRel = { connect: { id: updateBody.targetQuotation } };
            }
            else {
                data.targetQuotationRel = { disconnect: true };
            }
        }
        if (updateBody.targetCustomer !== undefined) {
            if (updateBody.targetCustomer) {
                data.targetCustomerRel = { connect: { id: updateBody.targetCustomer } };
            }
            else {
                data.targetCustomerRel = { disconnect: true };
            }
        }
        if (updateBody.targetInvoice !== undefined) {
            if (updateBody.targetInvoice) {
                data.targetInvoiceRel = { connect: { id: updateBody.targetInvoice } };
            }
            else {
                data.targetInvoiceRel = { disconnect: true };
            }
        }
        const updatedReminder = await prisma_1.prisma.reminder.update({
            where: { id: reminderId },
            data,
            include: quotationUpdateInclude,
        });
        res.status(200).json({
            success: true,
            message: 'Quotation reminder updated successfully',
            data: updatedReminder,
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        res.status(500).json({
            success: false,
            message: 'Failed to update quotation reminder',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function deleteReminder(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id: reminderId } = req.params;
        const reminder = await prisma_1.prisma.reminder.findUnique({ where: { id: reminderId } });
        if (!reminder) {
            res.status(404).json({
                success: false,
                message: 'Reminder not found',
            });
            return;
        }
        if (reminder.createdBy !== userId) {
            res.status(403).json({
                success: false,
                message: 'Access denied',
            });
            return;
        }
        await prisma_1.prisma.reminder.delete({ where: { id: reminderId } });
        res.status(200).json({
            success: true,
            message: 'Reminder deleted successfully',
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        res.status(500).json({
            success: false,
            message: 'Failed to delete reminder',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function toggleReminderStatus(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id: reminderId } = req.params;
        const { isEnabled } = req.body;
        const reminder = await prisma_1.prisma.reminder.findUnique({ where: { id: reminderId } });
        if (!reminder) {
            res.status(404).json({
                success: false,
                message: 'Reminder not found',
            });
            return;
        }
        if (reminder.createdBy !== userId) {
            res.status(403).json({
                success: false,
                message: 'Access denied',
            });
            return;
        }
        const updatedReminder = await prisma_1.prisma.reminder.update({
            where: { id: reminderId },
            data: { isEnabled: Boolean(isEnabled) },
            include: listInclude,
        });
        res.status(200).json({
            success: true,
            message: `Reminder ${isEnabled ? 'enabled' : 'disabled'} successfully`,
            data: updatedReminder,
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        res.status(500).json({
            success: false,
            message: 'Failed to toggle reminder status',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function sendManualReminder(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id: reminderId } = req.params;
        const reminder = await prisma_1.prisma.reminder.findUnique({
            where: { id: reminderId },
            include: manualReminderInclude,
        });
        if (!reminder) {
            res.status(404).json({
                success: false,
                message: 'Reminder not found',
            });
            return;
        }
        if (reminder.createdBy !== userId) {
            res.status(403).json({
                success: false,
                message: 'Access denied',
            });
            return;
        }
        if (reminder.type !== 'manual') {
            res.status(400).json({
                success: false,
                message: 'This endpoint is only for manual reminders',
            });
            return;
        }
        const manualData = (reminder.manualReminderData ?? {});
        if (manualData.status === 'sent') {
            res.status(400).json({
                success: false,
                message: 'Reminder has already been sent',
            });
            return;
        }
        const nextManualData = { ...manualData, status: 'sent' };
        const updated = await prisma_1.prisma.reminder.update({
            where: { id: reminderId },
            data: {
                manualReminderData: nextManualData,
                lastSent: new Date(),
            },
            include: manualReminderInclude,
        });
        res.status(200).json({
            success: true,
            message: 'Manual reminder sent successfully',
            data: updated,
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        res.status(500).json({
            success: false,
            message: 'Failed to send manual reminder',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function getRemindersByType(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { type } = req.params;
        const { page = '1', limit = '10', search = '' } = req.query;
        if (!REMINDER_BY_TYPE_ALLOWED.has(type)) {
            res.status(400).json({
                success: false,
                message: 'Invalid reminder type',
            });
            return;
        }
        const pageN = Number(page);
        const limitN = Number(limit);
        const where = {
            createdBy: userId,
            type: type,
            status: { not: 'archived' },
        };
        if (search) {
            where.OR = [
                { name: { contains: search } },
                {
                    emailConfig: {
                        path: ['subject'],
                        string_contains: search,
                        mode: 'insensitive',
                    },
                },
            ];
        }
        const total = await prisma_1.prisma.reminder.count({ where });
        const reminders = await prisma_1.prisma.reminder.findMany({
            where,
            include: listInclude,
            orderBy: { createdAt: 'desc' },
            skip: (pageN - 1) * limitN,
            take: limitN,
        });
        const resolvedReminders = reminders.map((r) => ({
            ...r,
            targetCustomerRel: r.targetCustomerRel ?? synthesizeCustomer(r.targetContactRel),
            targetInvoiceRel: r.targetInvoiceRel
                ? {
                    ...r.targetInvoiceRel,
                    customer: r.targetInvoiceRel.customer ??
                        synthesizeCustomerNameOnly(r.targetInvoiceRel.contact ?? r.targetInvoiceRel.billToContact),
                }
                : r.targetInvoiceRel,
        }));
        res.status(200).json({
            success: true,
            message: `${type} reminders fetched successfully`,
            data: {
                reminders: resolvedReminders,
                pagination: {
                    total,
                    page: pageN,
                    limit: limitN,
                    totalPages: Math.ceil(total / limitN),
                },
            },
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        res.status(500).json({
            success: false,
            message: 'Failed to fetch reminders by type',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function getReminderStats(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const reminders = await prisma_1.prisma.reminder.findMany({
            where: { createdBy: userId },
            select: { type: true, status: true, isEnabled: true },
        });
        const result = {
            totalReminders: reminders.length,
            automaticReminders: reminders.filter((r) => ['automatic', 'automatic_Purchase'].includes(r.type)).length,
            manualReminders: reminders.filter((r) => ['manual', 'manual_purchase'].includes(r.type)).length,
            activeReminders: reminders.filter((r) => r.status === 'active').length,
            enabledReminders: reminders.filter((r) => r.isEnabled).length,
        };
        res.status(200).json({
            success: true,
            message: 'Reminder statistics fetched successfully',
            data: result,
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        res.status(500).json({
            success: false,
            message: 'Failed to fetch reminder statistics',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function getInvoicePlaceholders(_req, res) {
    try {
        const placeholders = [
            {
                key: 'CustomerName',
                label: 'Customer Name',
                description: 'The name of the customer',
                category: 'INVOICE',
            },
            {
                key: 'CustomerEmail',
                label: 'Customer Email',
                description: 'The email address of the customer',
                category: 'INVOICE',
            },
            {
                key: 'InvoiceNumber',
                label: 'Invoice Number',
                description: 'The unique invoice number',
                category: 'INVOICE',
            },
            {
                key: 'InvoiceDate',
                label: 'Invoice Date',
                description: 'The date when the invoice was created',
                category: 'INVOICE',
            },
            {
                key: 'DueDate',
                label: 'Due Date',
                description: 'The due date for payment',
                category: 'INVOICE',
            },
            {
                key: 'OverdueDays',
                label: 'Overdue Days',
                description: 'Number of days the invoice is overdue',
                category: 'INVOICE',
            },
            {
                key: 'Balance',
                label: 'Balance',
                description: 'The outstanding balance amount',
                category: 'INVOICE',
            },
            {
                key: 'Total',
                label: 'Total Amount',
                description: 'The total invoice amount',
                category: 'INVOICE',
            },
            {
                key: 'Subject',
                label: 'Subject',
                description: 'Invoice subject/reference',
                category: 'INVOICE',
            },
            {
                key: 'ReferenceNo',
                label: 'P.O. Number',
                description: 'Reference or PO number',
                category: 'INVOICE',
            },
            {
                key: 'Vat',
                label: 'VAT/Tax',
                description: 'Total VAT or tax amount',
                category: 'INVOICE',
            },
            {
                key: 'TotalDiscount',
                label: 'Total Discount',
                description: 'Total discount applied',
                category: 'INVOICE',
            },
            {
                key: 'TaxableAmount',
                label: 'Taxable Amount',
                description: 'Amount before tax',
                category: 'INVOICE',
            },
            {
                key: 'PaymentMethod',
                label: 'Payment Method',
                description: 'Preferred payment method',
                category: 'INVOICE',
            },
            {
                key: 'Notes',
                label: 'Notes',
                description: 'Additional notes on the invoice',
                category: 'INVOICE',
            },
            {
                key: 'TermsAndCondition',
                label: 'Terms & Conditions',
                description: 'Invoice terms and conditions',
                category: 'INVOICE',
            },
            {
                key: 'CreatedBy',
                label: 'Created By',
                description: 'Name of the user who created the invoice',
                category: 'INVOICE',
            },
            {
                key: 'InvoiceUrl',
                label: 'Invoice URL',
                description: 'Link to view the invoice online',
                category: 'INVOICE',
            },
            {
                key: 'InvoicePaymentLink',
                label: 'Invoice Payment Link',
                description: 'Direct link to make payment',
                category: 'INVOICE',
            },
        ];
        res.status(200).json({
            success: true,
            message: 'Invoice placeholders fetched successfully',
            data: {
                placeholders,
                usage: 'Use %PlaceholderName% in email templates to insert dynamic content',
            },
        });
    }
    catch (err) {
        res.status(500).json({
            success: false,
            message: 'Failed to fetch invoice placeholders',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function getQuotationPlaceholders(_req, res) {
    try {
        const placeholders = [
            {
                key: 'CustomerName',
                label: 'Customer Name',
                description: 'The name of the customer',
                category: 'QUOTATION',
            },
            {
                key: 'CustomerEmail',
                label: 'Customer Email',
                description: 'The email address of the customer',
                category: 'QUOTATION',
            },
            {
                key: 'QuotationNumber',
                label: 'Quotation Number',
                description: 'The unique quotation number',
                category: 'QUOTATION',
            },
            {
                key: 'QuotationDate',
                label: 'Quotation Date',
                description: 'The date when the quotation was created',
                category: 'QUOTATION',
            },
            {
                key: 'ExpiryDate',
                label: 'Expiry Date',
                description: 'The date when the quotation expires',
                category: 'QUOTATION',
            },
            {
                key: 'Total',
                label: 'Total Amount',
                description: 'The total quotation amount',
                category: 'QUOTATION',
            },
            {
                key: 'SubTotal',
                label: 'Sub Total',
                description: 'The total amount before taxes and discounts',
                category: 'QUOTATION',
            },
            {
                key: 'Discount',
                label: 'Discount',
                description: 'Total discount applied to the quotation',
                category: 'QUOTATION',
            },
            {
                key: 'Tax',
                label: 'Tax / VAT',
                description: 'Total tax applied to the quotation',
                category: 'QUOTATION',
            },
            {
                key: 'Subject',
                label: 'Subject',
                description: 'Quotation subject or reference',
                category: 'QUOTATION',
            },
            {
                key: 'ReferenceNo',
                label: 'Reference Number',
                description: 'Reference or P.O. number for the quotation',
                category: 'QUOTATION',
            },
            {
                key: 'TermsAndCondition',
                label: 'Terms & Conditions',
                description: 'Quotation terms and conditions',
                category: 'QUOTATION',
            },
            {
                key: 'Notes',
                label: 'Notes',
                description: 'Additional notes on the quotation',
                category: 'QUOTATION',
            },
            {
                key: 'CreatedBy',
                label: 'Created By',
                description: 'Name of the user who created the quotation',
                category: 'QUOTATION',
            },
            {
                key: 'QuotationStatus',
                label: 'Quotation Status',
                description: 'Current status of the quotation (e.g., Draft, Sent, Approved, Rejected)',
                category: 'QUOTATION',
            },
            {
                key: 'CompanyName',
                label: 'Company Name',
                description: 'The name of the company',
                category: 'QUOTATION',
            },
        ];
        res.status(200).json({
            success: true,
            message: 'Quotation placeholders fetched successfully',
            data: {
                placeholders,
                usage: 'Use %PlaceholderName% in email templates to insert dynamic content',
            },
        });
    }
    catch (err) {
        res.status(500).json({
            success: false,
            message: 'Failed to fetch quotation placeholders',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function triggerReminderCron(_req, res) {
    try {
        console.log('Manual trigger of invoice reminder cron requested');
        await cronModule.runReminderCron();
        res.status(200).json({
            success: true,
            message: 'Invoice reminder cron job executed successfully',
            data: {
                executedAt: new Date().toISOString(),
                note: 'Check server logs for detailed execution results',
            },
        });
    }
    catch (err) {
        res.status(500).json({
            success: false,
            message: 'Failed to execute invoice reminder cron',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
void VALID_REMINDER_TYPES;
module.exports = {
    getReminders,
    getReminderById,
    createReminder,
    createReminderQuotation,
    updateReminder,
    updateReminderQuotation,
    deleteReminder,
    toggleReminderStatus,
    sendManualReminder,
    getRemindersByType,
    getReminderStats,
    getInvoicePlaceholders,
    getQuotationPlaceholders,
    triggerReminderCron,
};
module.exports.getReminders = getReminders;
module.exports.getReminderById = getReminderById;
module.exports.createReminder = createReminder;
module.exports.createReminderQuotation = createReminderQuotation;
module.exports.updateReminder = updateReminder;
module.exports.updateReminderQuotation = updateReminderQuotation;
module.exports.deleteReminder = deleteReminder;
module.exports.toggleReminderStatus = toggleReminderStatus;
module.exports.sendManualReminder = sendManualReminder;
module.exports.getRemindersByType = getRemindersByType;
module.exports.getReminderStats = getReminderStats;
module.exports.getInvoicePlaceholders = getInvoicePlaceholders;
module.exports.getQuotationPlaceholders = getQuotationPlaceholders;
module.exports.triggerReminderCron = triggerReminderCron;
//# sourceMappingURL=reminderController.js.map