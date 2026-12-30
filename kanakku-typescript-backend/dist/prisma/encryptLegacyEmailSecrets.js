"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.encryptLegacyEmailSecrets = encryptLegacyEmailSecrets;
const prisma_1 = require("../lib/prisma");
const emailSecret_1 = require("../lib/emailSecret");
const SECRET_FIELDS = ['smtpPassword', 'nodePassword', 'resendApiKey'];
async function encryptLegacyEmailSecrets() {
    const rows = await prisma_1.prisma.emailSettings.findMany();
    let encrypted = 0;
    for (const row of rows) {
        const updates = {};
        for (const field of SECRET_FIELDS) {
            const value = row[field];
            if (typeof value === 'string' && value.length > 0 && !(0, emailSecret_1.isEncrypted)(value)) {
                updates[field] = (0, emailSecret_1.encryptSecret)(value);
            }
        }
        if (Object.keys(updates).length > 0) {
            await prisma_1.prisma.emailSettings.update({ where: { id: row.id }, data: updates });
            encrypted += Object.keys(updates).length;
        }
    }
    return { encrypted };
}
if (require.main === module) {
    encryptLegacyEmailSecrets()
        .then((r) => { console.log(`Encrypted ${r.encrypted} legacy email secret(s).`); return prisma_1.prisma.$disconnect(); })
        .then(() => process.exit(0))
        .catch(async (e) => { console.error('encryptLegacyEmailSecrets error:', e); await prisma_1.prisma.$disconnect(); process.exit(1); });
}
//# sourceMappingURL=encryptLegacyEmailSecrets.js.map