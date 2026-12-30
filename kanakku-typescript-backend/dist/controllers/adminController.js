"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.dashboard = dashboard;
exports.getCountries = getCountries;
exports.getStates = getStates;
exports.getCities = getCities;
exports.getProfile = getProfile;
exports.updateProfile = updateProfile;
exports.getCountryById = getCountryById;
exports.getStateById = getStateById;
exports.getCityById = getCityById;
const prisma_1 = require("../lib/prisma");
const tenantScope_1 = require("../lib/tenantScope");
function handleUnauthorized(res, err) {
    if (err instanceof tenantScope_1.UnauthorizedError) {
        res.status(err.status).json({ success: false, message: err.message });
        return true;
    }
    return false;
}
async function dashboard(req, res) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const userData = await prisma_1.prisma.user.findUnique({ where: { id: userId } });
        res.json({
            message: 'Admin dashboard',
            user: userData,
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        res.status(500).json({
            message: 'Error fetching dashboard',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function getCountries(req, res) {
    try {
        const search = req.query.search ?? '';
        const where = {};
        const select = { id: true, name: true };
        if (search) {
            where.name = { contains: search };
        }
        const countries = await prisma_1.prisma.country.findMany({ where, select, take: 1000 });
        res.json(countries);
    }
    catch (err) {
        res.status(500).json({
            message: 'Error fetching countries',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function getStates(req, res) {
    const { countryId } = req.params;
    try {
        const search = req.query.search ?? '';
        const where = { country_id: countryId };
        const select = { id: true, name: true };
        if (search) {
            where.name = { contains: search };
        }
        const states = await prisma_1.prisma.state.findMany({ where, select, take: 1000 });
        res.json(states);
    }
    catch (err) {
        res.status(500).json({
            message: 'Error fetching states',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function getCities(req, res) {
    const { stateId } = req.params;
    try {
        const search = req.query.search ?? '';
        const where = { state_id: stateId };
        const select = { id: true, name: true };
        if (search) {
            where.name = { contains: search };
        }
        const cities = await prisma_1.prisma.city.findMany({ where, select, take: 1000 });
        res.json(cities);
    }
    catch (err) {
        res.status(500).json({
            message: 'Error fetching cities',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function getProfile(req, res) {
    try {
        const userId = (0, tenantScope_1.requireActingUserId)(req);
        const user = await prisma_1.prisma.user.findUnique({
            where: { id: userId },
            include: {
                country: { select: { id: true, name: true } },
                state: { select: { id: true, name: true } },
                city: { select: { id: true, name: true } },
            },
        });
        if (!user) {
            res.status(404).json({ message: 'User not found' });
            return;
        }
        const { password: _password, ...userWithoutPassword } = user;
        void _password;
        res.json({
            ...userWithoutPassword,
            profileImageUrl: user.profileImage
                ? `${req.protocol}://${req.get('host')}/${user.profileImage}`
                : null,
        });
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        res.status(500).json({
            message: 'Error fetching user profile',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function updateProfile(req, res) {
    try {
        const userId = (0, tenantScope_1.requireActingUserId)(req);
        const body = req.body;
        const updateData = {};
        if (body.firstName !== undefined)
            updateData.firstName = body.firstName;
        if (body.lastName !== undefined)
            updateData.lastName = body.lastName;
        if (body.email !== undefined)
            updateData.email = body.email;
        if (body.gender !== undefined) {
            const g = body.gender;
            updateData.gender = g === 'male' || g === 'female' || g === 'other' ? g : null;
        }
        if (body.address !== undefined)
            updateData.address = body.address;
        if (body.dateOfBirth !== undefined && body.dateOfBirth) {
            updateData.dateOfBirth = new Date(body.dateOfBirth);
        }
        if (body.phone !== undefined)
            updateData.phone = body.phone;
        if (body.postalCode !== undefined)
            updateData.postalCode = body.postalCode;
        if (body.country !== undefined) {
            updateData.country = body.country
                ? { connect: { id: body.country } }
                : { disconnect: true };
        }
        if (body.state !== undefined) {
            updateData.state = body.state
                ? { connect: { id: body.state } }
                : { disconnect: true };
        }
        if (body.city !== undefined) {
            updateData.city = body.city
                ? { connect: { id: body.city } }
                : { disconnect: true };
        }
        if (req.file) {
            updateData.profileImage = `uploads/${req.file.filename}`;
        }
        try {
            const updatedUser = await prisma_1.prisma.user.update({
                where: { id: userId },
                data: updateData,
            });
            res.json({
                message: 'User profile updated successfully',
                user: {
                    ...updatedUser,
                    profileImageUrl: updatedUser.profileImage
                        ? `${req.protocol}://${req.get('host')}/${updatedUser.profileImage}`
                        : null,
                },
            });
        }
        catch (prismaErr) {
            if (prismaErr &&
                typeof prismaErr === 'object' &&
                'code' in prismaErr &&
                prismaErr.code === 'P2002') {
                res.status(409).json({
                    message: 'Email address is already in use.',
                    error: prismaErr instanceof Error ? prismaErr.message : String(prismaErr),
                });
                return;
            }
            if (prismaErr &&
                typeof prismaErr === 'object' &&
                'code' in prismaErr &&
                prismaErr.code === 'P2025') {
                res.status(404).json({ message: 'User not found' });
                return;
            }
            throw prismaErr;
        }
    }
    catch (err) {
        if (handleUnauthorized(res, err))
            return;
        console.error(err);
        res.status(500).json({
            message: 'Error updating user profile',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function getCountryById(req, res) {
    const { id } = req.params;
    try {
        const country = await prisma_1.prisma.country.findUnique({ where: { id } });
        if (!country) {
            res.status(404).json({ message: 'Country not found' });
            return;
        }
        res.json(country);
    }
    catch (err) {
        res.status(500).json({
            message: 'Error fetching country',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function getStateById(req, res) {
    const { id } = req.params;
    try {
        const state = await prisma_1.prisma.state.findUnique({ where: { id } });
        if (!state) {
            res.status(404).json({ message: 'State not found' });
            return;
        }
        res.json(state);
    }
    catch (err) {
        res.status(500).json({
            message: 'Error fetching state',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
async function getCityById(req, res) {
    const { id } = req.params;
    try {
        const city = await prisma_1.prisma.city.findUnique({ where: { id } });
        if (!city) {
            res.status(404).json({ message: 'City not found' });
            return;
        }
        res.json(city);
    }
    catch (err) {
        res.status(500).json({
            message: 'Error fetching city',
            error: err instanceof Error ? err.message : String(err),
        });
    }
}
module.exports = {
    dashboard,
    getCountries,
    getStates,
    getCities,
    getProfile,
    updateProfile,
    getCountryById,
    getStateById,
    getCityById,
};
module.exports.dashboard = dashboard;
module.exports.getCountries = getCountries;
module.exports.getStates = getStates;
module.exports.getCities = getCities;
module.exports.getProfile = getProfile;
module.exports.updateProfile = updateProfile;
module.exports.getCountryById = getCountryById;
module.exports.getStateById = getStateById;
module.exports.getCityById = getCityById;
//# sourceMappingURL=adminController.js.map