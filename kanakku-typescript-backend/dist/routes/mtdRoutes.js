"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const authMiddleware_1 = require("../middleware/authMiddleware");
const requirePermission_1 = require("../middleware/requirePermission");
const mtdController_1 = require("../controllers/mtdController");
const router = (0, express_1.Router)();
router.use(authMiddleware_1.protect);
const edit = (0, requirePermission_1.requirePermission)('accounting-reports', 'edit');
const requireOwner = (req, res, next) => {
    if (req.actor?.isOwner) {
        next();
        return;
    }
    res.status(403).json({ success: false, message: 'Owner role required' });
};
router.get('/mtd/config', edit, mtdController_1.getConfig);
router.put('/mtd/config', edit, requireOwner, mtdController_1.putConfig);
router.get('/mtd/auth-url', edit, requireOwner, mtdController_1.getAuthUrl);
router.get('/mtd/callback', edit, requireOwner, mtdController_1.callback);
router.post('/mtd/callback', edit, requireOwner, mtdController_1.callback);
router.get('/mtd/obligations', edit, mtdController_1.obligations);
router.post('/mtd/submit', edit, mtdController_1.submit);
router.get('/mtd/liabilities', edit, mtdController_1.liabilities);
exports.default = router;
module.exports = router;
//# sourceMappingURL=mtdRoutes.js.map