"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.seedUserOwner = seedUserOwner;
const client_1 = require("@prisma/client");
const prisma = new client_1.PrismaClient();
async function seedUserOwner() {
    const owner = await prisma.user.findFirst({
        where: { user_type: 1, isDeleted: false },
        orderBy: { createdAt: 'asc' },
        select: { id: true },
    });
    if (!owner) {
        return { ownerId: null, backfilled: 0 };
    }
    const result = await prisma.user.updateMany({
        where: {
            ownerId: null,
            user_type: { notIn: [1, 999] },
        },
        data: { ownerId: owner.id },
    });
    return { ownerId: owner.id, backfilled: result.count };
}
if (require.main === module) {
    seedUserOwner()
        .then((r) => {
        console.log(r.ownerId
            ? `User owner backfill: linked ${r.backfilled} user(s) to owner ${r.ownerId}.`
            : 'User owner backfill: no user_type:1 owner found yet — skipped.');
        return prisma.$disconnect();
    })
        .then(() => process.exit(0))
        .catch(async (e) => {
        console.error('seedUserOwner error:', e);
        await prisma.$disconnect();
        process.exit(1);
    });
}
//# sourceMappingURL=seedUserOwner.js.map