"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.register = register;
exports.login = login;
exports.logout = logout;
const express_validator_1 = require("express-validator");
const ua_parser_js_1 = require("ua-parser-js");
const geoip_lite_1 = __importDefault(require("geoip-lite"));
const prisma_1 = require("../lib/prisma");
const password_1 = require("../utils/password");
const generateToken_1 = require("../utils/generateToken");
const defaultRoles_1 = require("../lib/defaultRoles");
function badInput(res, errors) {
    res.status(400).json({
        errors: errors.array().map((err) => err.msg),
    });
}
async function register(req, res) {
    const errors = (0, express_validator_1.validationResult)(req);
    if (!errors.isEmpty()) {
        badInput(res, errors);
        return;
    }
    const { firstName, lastName, email, phone, password } = req.body;
    try {
        const existingUser = await prisma_1.prisma.user.findUnique({
            where: { email },
        });
        if (existingUser) {
            res.status(400).json({
                message: 'Email already exists',
            });
            return;
        }
        const hashed = await (0, password_1.hashPassword)(password);
        let roleId = null;
        try {
            roleId = await (0, defaultRoles_1.ensureRole)(defaultRoles_1.OWNER_ROLE_NAME);
        }
        catch (roleErr) {
            console.warn('register: ensureRole failed (non-fatal, roleId will be null)', roleErr);
        }
        const user = await prisma_1.prisma.user.create({
            data: {
                firstName,
                lastName,
                email,
                phone,
                password: hashed,
                user_type: 1,
                ...(roleId ? { roleId } : {}),
            },
        });
        const { password: _pw, ...safeUser } = user;
        res.status(201).json({
            message: 'Admin account created successfully',
            token: (0, generateToken_1.generateToken)(user.id, user.ownerId ?? user.id),
            user: safeUser,
        });
    }
    catch (err) {
        console.error('register error', err);
        res.status(500).json({
            message: 'Server error',
        });
    }
}
async function login(req, res) {
    const errors = (0, express_validator_1.validationResult)(req);
    if (!errors.isEmpty()) {
        badInput(res, errors);
        return;
    }
    const { email, password } = req.body;
    try {
        const user = await prisma_1.prisma.user.findUnique({
            where: { email },
        });
        if (!user || !(await (0, password_1.comparePassword)(password, user.password))) {
            res.status(401).json({
                message: 'Invalid credentials',
            });
            return;
        }
        try {
            const forwardedFor = req.headers['x-forwarded-for'];
            const ipAddress = (Array.isArray(forwardedFor)
                ? forwardedFor[0]
                : forwardedFor?.split(',')[0]) ||
                req.socket.remoteAddress ||
                'Unknown';
            const ua = new ua_parser_js_1.UAParser(req.headers['user-agent']).getResult();
            const browser = ua.browser.name || 'Unknown';
            const device = ua.device.model
                ? `${ua.device.vendor || 'Unknown'} ${ua.device.model}`
                : 'Desktop';
            const geo = geoip_lite_1.default.lookup(ipAddress);
            const location = geo
                ? `${geo.city || 'Unknown'}, ${geo.country || 'Unknown'}`
                : 'Unknown';
            await prisma_1.prisma.loginActivity.create({
                data: {
                    userId: user.id,
                    ipAddress,
                    browser,
                    device,
                    location,
                },
            });
        }
        catch (activityErr) {
            console.warn('LoginActivity recording failed (non-fatal)', activityErr);
        }
        const { password: _pw, ...safeUser } = user;
        res.json({
            message: 'Login successful',
            token: (0, generateToken_1.generateToken)(user.id, user.ownerId ?? user.id),
            user: {
                ...safeUser,
                profileImageUrl: user.profileImage
                    ? `${req.protocol}://${req.get('host')}/${user.profileImage}`
                    : null,
            },
        });
    }
    catch (err) {
        console.error('login error', err);
        res.status(500).json({
            message: 'Server error',
        });
    }
}
function logout(_req, res) {
    res.json({
        message: 'Logout successful (handled client-side)',
    });
}
module.exports = { register, login, logout };
module.exports.register = register;
module.exports.login = login;
module.exports.logout = logout;
//# sourceMappingURL=authController.js.map