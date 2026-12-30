"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getAppVersionStatus = getAppVersionStatus;
const prisma_1 = require("../lib/prisma");
const APP_VERSION = process.env.APP_VERSION || '1.0.4';
async function getAppVersionStatus(_req, res) {
    try {
        const companySettingsCount = await prisma_1.prisma.companySettings.count();
        const hasCompanySettings = companySettingsCount === 0;
        const adminUserCount = await prisma_1.prisma.user.count({ where: { user_type: 1 } });
        const isNewRegister = adminUserCount === 0;
        res.status(200).json({
            success: true,
            message: 'App version fetched successfully',
            data: {
                version: APP_VERSION,
                new_register: isNewRegister,
                company_settings: hasCompanySettings,
            },
        });
    }
    catch (error) {
        console.error('App version check error:', error);
        res.status(500).json({
            success: false,
            message: 'Internal server error',
            error: error instanceof Error ? error.message : String(error),
        });
    }
}
module.exports = { getAppVersionStatus };
module.exports.getAppVersionStatus = getAppVersionStatus;
//# sourceMappingURL=appVersionController.js.map