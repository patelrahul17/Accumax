"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DEFAULT_ROLE_BY_USER_TYPE = exports.OWNER_ROLE_NAME = void 0;
exports.ensureRole = ensureRole;
const prisma_1 = require("./prisma");
exports.OWNER_ROLE_NAME = 'Owner';
exports.DEFAULT_ROLE_BY_USER_TYPE = {
    1: 'Admin',
    2: 'Vendor',
    3: 'Staff',
    4: 'Maintainer',
    5: 'Supplier',
};
async function ensureRole(roleName, client = prisma_1.prisma) {
    const existing = await client.role.findFirst({
        where: {
            roleName: { equals: roleName },
            deletedAt: null,
        },
    });
    if (existing)
        return existing.id;
    const created = await client.role.create({
        data: {
            roleName,
            status: true,
            createdBy: 'sys-bootstrap',
        },
    });
    return created.id;
}
//# sourceMappingURL=defaultRoles.js.map