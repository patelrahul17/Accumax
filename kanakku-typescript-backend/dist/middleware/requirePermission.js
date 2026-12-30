"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.requirePermission = requirePermission;
function requirePermission(moduleSlug, action) {
    return (req, res, next) => {
        const p = req.actor?.perms.get(moduleSlug);
        if (p && (p.allowAll || p[action])) {
            next();
            return;
        }
        res.status(403).json({ success: false, message: 'Permission denied' });
    };
}
module.exports = { requirePermission };
module.exports.requirePermission = requirePermission;
//# sourceMappingURL=requirePermission.js.map