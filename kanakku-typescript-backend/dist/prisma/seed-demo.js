"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const client_1 = require("@prisma/client");
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const defaultRoles_1 = require("../lib/defaultRoles");
const prisma = new client_1.PrismaClient();
const DEMO_EMAIL = 'admin@demo.kanakku.local';
const DEMO_PASSWORD = 'Demo123$';
const DEMO_USER_ID = 'demo-admin-1';
const DEMO_ROLE_ID = 'seed-role-administrator';
const DEMO_COMPANY_ID = 'demo-company-1';
async function main() {
    await prisma.role.upsert({
        where: { id: DEMO_ROLE_ID },
        update: { roleName: 'Administrator', status: true },
        create: { id: DEMO_ROLE_ID, roleName: 'Administrator', status: true },
    });
    const ownerRoleId = await (0, defaultRoles_1.ensureRole)(defaultRoles_1.OWNER_ROLE_NAME, prisma);
    const passwordHash = await bcryptjs_1.default.hash(DEMO_PASSWORD, 10);
    const admin = await prisma.user.upsert({
        where: { email: DEMO_EMAIL },
        update: {
            password: passwordHash,
            firstName: 'Demo',
            lastName: 'Admin',
            user_type: 1,
            roleId: ownerRoleId,
            isDeleted: false,
        },
        create: {
            id: DEMO_USER_ID,
            email: DEMO_EMAIL,
            password: passwordHash,
            firstName: 'Demo',
            lastName: 'Admin',
            user_type: 1,
            roleId: ownerRoleId,
            balance: 0,
            isDeleted: false,
        },
    });
    await prisma.companySettings.upsert({
        where: { userId: admin.id },
        update: {},
        create: {
            id: DEMO_COMPANY_ID,
            companyName: 'Dreams Technologies',
            email: 'support@example.com',
            phone: '+91-9876543210',
            address: 'Chennai, Tamil Nadu, India',
            city: 'Chennai',
            state: 'Tamil Nadu',
            country: 'India',
            pincode: '600001',
            userId: admin.id,
        },
    });
    console.log(`Demo admin seeded: ${admin.email}`);
    console.log(`Password: ${DEMO_PASSWORD}`);
    console.log(`Login at: http://localhost:8080/admin/login`);
}
main()
    .catch((err) => {
    console.error('Demo seed failed:', err);
    process.exit(1);
})
    .finally(async () => {
    void prisma.$disconnect();
});
//# sourceMappingURL=seed-demo.js.map