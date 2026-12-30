"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.requireAiEnabled = requireAiEnabled;
const prisma_1 = require("../lib/prisma");
const tenantScope_1 = require("../lib/tenantScope");
const registry_1 = require("../lib/aiProviders/registry");
async function requireAiEnabled(req, res, next) {
    try {
        const userId = (0, tenantScope_1.requireUserId)(req);
        const config = await prisma_1.prisma.aiConfig.findUnique({ where: { userId } });
        if (!config || !config.enabled) {
            res.status(412).json({
                success: false,
                error: 'AI features disabled',
                message: 'Configure in Settings → AI',
            });
            return;
        }
        req.aiConfig = config;
        req.aiProvider = await (0, registry_1.getProviderForUser)(userId);
        next();
    }
    catch (err) {
        console.error('requireAiEnabled error:', err);
        res.status(500).json({ success: false, message: 'Failed to load AI configuration' });
    }
}
module.exports = requireAiEnabled;
module.exports.requireAiEnabled = requireAiEnabled;
module.exports.default = requireAiEnabled;
//# sourceMappingURL=requireAiEnabled.js.map