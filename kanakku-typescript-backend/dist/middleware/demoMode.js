"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.blockSettingsWriteInDemo = exports.isDemoMode = void 0;
const isDemoMode = () => process.env.DEMO_MODE === 'true';
exports.isDemoMode = isDemoMode;
const SETTINGS_WRITE_PREFIXES = [
    '/profile',
    '/tax-rates',
    '/tax-groups',
    '/signatures',
    '/paymentmode',
    '/currency',
    '/bank-accounts',
    '/company-details',
    '/company/setup',
    '/create-general-settings',
    '/document-defaults',
    '/gateway-configs',
    '/localizations',
    '/email-settings',
    '/email-template',
    '/staff',
    '/roles',
    '/security',
    '/accounting-integrations',
    '/messaging',
    '/ai/config',
];
const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const isSettingsWritePath = (path) => SETTINGS_WRITE_PREFIXES.some((p) => path === p || path.startsWith(`${p}/`));
const blockSettingsWriteInDemo = (req, res, next) => {
    if ((0, exports.isDemoMode)() && MUTATING_METHODS.has(req.method) && isSettingsWritePath(req.path)) {
        res.status(403).json({
            success: false,
            demo: true,
            message: 'This is a read-only demo — settings changes are disabled.',
        });
        return;
    }
    next();
};
exports.blockSettingsWriteInDemo = blockSettingsWriteInDemo;
module.exports = { isDemoMode: exports.isDemoMode, blockSettingsWriteInDemo: exports.blockSettingsWriteInDemo };
module.exports.isDemoMode = exports.isDemoMode;
module.exports.blockSettingsWriteInDemo = exports.blockSettingsWriteInDemo;
//# sourceMappingURL=demoMode.js.map