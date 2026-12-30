"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getAllVehicles = getAllVehicles;
exports.getVehiclesForCustomer = getVehiclesForCustomer;
exports.getVehicleById = getVehicleById;
exports.createVehicle = createVehicle;
exports.updateVehicle = updateVehicle;
exports.deleteVehicle = deleteVehicle;
const prisma_1 = require("../lib/prisma");
const tenantScope_1 = require("../lib/tenantScope");
const contactIdentity_1 = require("../lib/contacts/contactIdentity");
function formatVehicle(v) {
    return {
        id: v.id,
        customerId: v.customerId,
        customerName: (v.contact ? (0, contactIdentity_1.resolveDisplayName)(v.contact) : '') || v.customer?.name || null,
        name: v.name,
        make: v.make,
        model: v.model,
        year: v.year,
        registrationNumber: v.registrationNumber,
        vin: v.vin,
        mileage: v.mileage,
        notes: v.notes,
        status: v.status,
        createdAt: v.createdAt,
        updatedAt: v.updatedAt,
    };
}
async function getAllVehicles(req, res) {
    try {
        (0, tenantScope_1.requireUserId)(req);
        const page = Math.max(1, parseInt(req.query.page ?? '1', 10));
        const limit = Math.min(100, Math.max(1, parseInt(req.query.limit ?? '10', 10)));
        const search = (req.query.search ?? '').trim();
        const customerIdFilter = req.query.customerId ?? undefined;
        const statusFilter = req.query.status ?? undefined;
        const where = { ...(0, tenantScope_1.tenantScope)(req) };
        if (customerIdFilter)
            where.customerId = customerIdFilter;
        if (statusFilter === 'true' || statusFilter === 'false')
            where.status = statusFilter === 'true';
        if (search) {
            where.OR = [
                { name: { contains: search } },
                { registrationNumber: { contains: search } },
                { vin: { contains: search } },
                { make: { contains: search } },
                { model: { contains: search } },
            ];
        }
        const [rows, total] = await Promise.all([
            prisma_1.prisma.vehicle.findMany({
                where,
                include: {
                    customer: { select: { id: true, name: true } },
                    contact: {
                        select: {
                            id: true,
                            firstName: true,
                            lastName: true,
                            organisation: true,
                            email: true,
                            mobile: true,
                            telephone: true,
                            image: true,
                        },
                    },
                },
                orderBy: { createdAt: 'desc' },
                skip: (page - 1) * limit,
                take: limit,
            }),
            prisma_1.prisma.vehicle.count({ where }),
        ]);
        res.json({
            success: true,
            data: {
                vehicles: rows.map(formatVehicle),
                pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
            },
        });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('getAllVehicles error:', err);
        res.status(500).json({ success: false, message: 'Failed to list vehicles' });
    }
}
async function getVehiclesForCustomer(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { customerId } = req.params;
        const rows = await prisma_1.prisma.vehicle.findMany({
            where: { customerId, userId, isDeleted: false, status: true },
            include: {
                customer: { select: { id: true, name: true } },
                contact: {
                    select: {
                        id: true,
                        firstName: true,
                        lastName: true,
                        organisation: true,
                        email: true,
                        mobile: true,
                        telephone: true,
                        image: true,
                    },
                },
            },
            orderBy: { createdAt: 'desc' },
        });
        res.json({
            success: true,
            data: { vehicles: rows.map(formatVehicle) },
        });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('getVehiclesForCustomer error:', err);
        res.status(500).json({ success: false, message: 'Failed to list customer vehicles' });
    }
}
async function getVehicleById(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const row = await prisma_1.prisma.vehicle.findFirst({
            where: { id, userId, isDeleted: false },
            include: {
                customer: { select: { id: true, name: true } },
                contact: {
                    select: {
                        id: true,
                        firstName: true,
                        lastName: true,
                        organisation: true,
                        email: true,
                        mobile: true,
                        telephone: true,
                        image: true,
                    },
                },
            },
        });
        if (!row) {
            res.status(404).json({ success: false, message: 'Vehicle not found' });
            return;
        }
        res.json({ success: true, data: { vehicle: { ...formatVehicle(row) } } });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('getVehicleById error:', err);
        res.status(500).json({ success: false, message: 'Failed to load vehicle' });
    }
}
async function createVehicle(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const body = req.body;
        const created = await prisma_1.prisma.vehicle.create({
            data: {
                customerId: body.customerId,
                name: body.name ?? null,
                make: body.make ?? null,
                model: body.model ?? null,
                year: body.year !== undefined && body.year !== null ? Number(body.year) : null,
                registrationNumber: body.registrationNumber ?? null,
                vin: body.vin ?? null,
                mileage: body.mileage !== undefined && body.mileage !== null ? Number(body.mileage) : null,
                notes: body.notes ?? null,
                status: body.status === undefined ? true : body.status === true || body.status === 'true',
                userId,
            },
            include: {
                customer: { select: { id: true, name: true } },
                contact: {
                    select: {
                        id: true,
                        firstName: true,
                        lastName: true,
                        organisation: true,
                        email: true,
                        mobile: true,
                        telephone: true,
                        image: true,
                    },
                },
            },
        });
        res.status(201).json({
            success: true,
            message: 'Vehicle created',
            data: { vehicle: { ...formatVehicle(created) } },
        });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('createVehicle error:', err);
        res.status(500).json({ success: false, message: 'Failed to create vehicle' });
    }
}
async function updateVehicle(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const body = req.body;
        const existing = await prisma_1.prisma.vehicle.findFirst({ where: { id, userId, isDeleted: false } });
        if (!existing) {
            res.status(404).json({ success: false, message: 'Vehicle not found' });
            return;
        }
        const data = {};
        if (body.customerId !== undefined)
            data.customer = { connect: { id: body.customerId } };
        if (body.name !== undefined)
            data.name = body.name ?? null;
        if (body.make !== undefined)
            data.make = body.make ?? null;
        if (body.model !== undefined)
            data.model = body.model ?? null;
        if (body.year !== undefined)
            data.year = body.year === null ? null : Number(body.year);
        if (body.registrationNumber !== undefined)
            data.registrationNumber = body.registrationNumber ?? null;
        if (body.vin !== undefined)
            data.vin = body.vin ?? null;
        if (body.mileage !== undefined)
            data.mileage = body.mileage === null ? null : Number(body.mileage);
        if (body.notes !== undefined)
            data.notes = body.notes ?? null;
        if (body.status !== undefined)
            data.status = body.status === true || body.status === 'true';
        const updated = await prisma_1.prisma.vehicle.update({
            where: { id },
            data,
            include: {
                customer: { select: { id: true, name: true } },
                contact: {
                    select: {
                        id: true,
                        firstName: true,
                        lastName: true,
                        organisation: true,
                        email: true,
                        mobile: true,
                        telephone: true,
                        image: true,
                    },
                },
            },
        });
        res.json({
            success: true,
            message: 'Vehicle updated',
            data: { vehicle: { ...formatVehicle(updated) } },
        });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('updateVehicle error:', err);
        res.status(500).json({ success: false, message: 'Failed to update vehicle' });
    }
}
async function deleteVehicle(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const { id } = req.params;
        const existing = await prisma_1.prisma.vehicle.findFirst({ where: { id, userId, isDeleted: false } });
        if (!existing) {
            res.status(404).json({ success: false, message: 'Vehicle not found' });
            return;
        }
        await prisma_1.prisma.vehicle.update({ where: { id }, data: { isDeleted: true } });
        res.json({ success: true, message: 'Vehicle deleted' });
    }
    catch (err) {
        if (err instanceof tenantScope_1.UnauthorizedError) {
            res.status(401).json({ success: false, message: err.message });
            return;
        }
        console.error('deleteVehicle error:', err);
        res.status(500).json({ success: false, message: 'Failed to delete vehicle' });
    }
}
const handlers = {
    getAllVehicles,
    getVehiclesForCustomer,
    getVehicleById,
    createVehicle,
    updateVehicle,
    deleteVehicle,
};
module.exports = handlers;
module.exports.default = handlers;
//# sourceMappingURL=vehicleController.js.map