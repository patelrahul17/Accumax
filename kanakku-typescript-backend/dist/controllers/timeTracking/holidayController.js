"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.listHolidays = listHolidays;
exports.createHoliday = createHoliday;
exports.updateHoliday = updateHoliday;
exports.deleteHoliday = deleteHoliday;
const client_1 = require("@prisma/client");
const prisma_1 = require("../../lib/prisma");
const tenantScope_1 = require("../../lib/tenantScope");
function handleUnauthorized(res, err) {
    if (err instanceof tenantScope_1.UnauthorizedError) {
        res.status(err.status).json({ success: false, message: err.message });
        return true;
    }
    return false;
}
function parseUtcDate(value) {
    if (value === undefined || value === null || value === '')
        return undefined;
    const d = new Date(String(value));
    if (Number.isNaN(d.getTime()))
        return undefined;
    return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}
async function listHolidays(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const holidays = await prisma_1.prisma.holiday.findMany({
            where: { userId },
            orderBy: { date: 'asc' },
        });
        res.json({ success: true, data: { holidays } });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('listHolidays error:', err);
        res.status(500).json({ success: false, message: 'Failed to list holidays' });
    }
}
async function createHoliday(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { name, date, recurringYearly } = req.body;
        const parsedDate = parseUtcDate(date);
        if (!name || !parsedDate) {
            res.status(400).json({ success: false, message: 'name and a valid date are required' });
            return;
        }
        const holiday = await prisma_1.prisma.holiday.create({
            data: {
                userId,
                name,
                date: parsedDate,
                recurringYearly: recurringYearly ?? false,
            },
        });
        res.status(201).json({ success: true, data: { holiday } });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        if (err instanceof client_1.Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
            res.status(409).json({ success: false, message: 'A holiday already exists for this date' });
            return;
        }
        console.error('createHoliday error:', err);
        res.status(500).json({ success: false, message: 'Failed to create holiday' });
    }
}
async function updateHoliday(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const id = String(req.params.id);
        const existing = await prisma_1.prisma.holiday.findFirst({ where: { id, userId } });
        if (!existing) {
            res.status(404).json({ success: false, message: 'Holiday not found' });
            return;
        }
        const { name, date, recurringYearly } = req.body;
        const parsedDate = date !== undefined ? parseUtcDate(date) : undefined;
        if (date !== undefined && !parsedDate) {
            res.status(400).json({ success: false, message: 'date must be a valid date' });
            return;
        }
        if (name === undefined && parsedDate === undefined && recurringYearly === undefined) {
            res.status(400).json({ success: false, message: 'At least one field required' });
            return;
        }
        const holiday = await prisma_1.prisma.holiday.update({
            where: { id },
            data: {
                ...(name !== undefined && { name }),
                ...(parsedDate !== undefined && { date: parsedDate }),
                ...(recurringYearly !== undefined && { recurringYearly }),
            },
        });
        res.json({ success: true, data: { holiday } });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        if (err instanceof client_1.Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
            res.status(409).json({ success: false, message: 'A holiday already exists for this date' });
            return;
        }
        console.error('updateHoliday error:', err);
        res.status(500).json({ success: false, message: 'Failed to update holiday' });
    }
}
async function deleteHoliday(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const id = String(req.params.id);
        const existing = await prisma_1.prisma.holiday.findFirst({ where: { id, userId } });
        if (!existing) {
            res.status(404).json({ success: false, message: 'Holiday not found' });
            return;
        }
        await prisma_1.prisma.holiday.delete({ where: { id } });
        res.json({ success: true, message: 'Holiday removed' });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error('deleteHoliday error:', err);
        res.status(500).json({ success: false, message: 'Failed to remove holiday' });
    }
}
module.exports = { listHolidays, createHoliday, updateHoliday, deleteHoliday };
module.exports.listHolidays = listHolidays;
module.exports.createHoliday = createHoliday;
module.exports.updateHoliday = updateHoliday;
module.exports.deleteHoliday = deleteHoliday;
//# sourceMappingURL=holidayController.js.map