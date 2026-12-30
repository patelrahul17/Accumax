"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ensureDefaultTaxGroup = ensureDefaultTaxGroup;
const prisma_1 = require("../prisma");
const DEFAULT_TAX_GROUP_NAME = 'No Tax';
const DEFAULT_TAX_RATE_NAME = 'No Tax 0%';
async function ensureDefaultTaxGroup(userId, db = prisma_1.prisma) {
    const existingRate = await db.taxRate.findFirst({
        where: { userId, isDeleted: false, tax_groups: { some: {} } },
        select: { tax_groups: { select: { id: true }, take: 1 } },
    });
    if (existingRate && existingRate.tax_groups.length > 0) {
        return { taxGroupId: existingRate.tax_groups[0].id, created: false };
    }
    let created = false;
    let group = await db.taxGroup.findFirst({ where: { tax_name: DEFAULT_TAX_GROUP_NAME } });
    if (!group) {
        group = await db.taxGroup.create({ data: { tax_name: DEFAULT_TAX_GROUP_NAME, status: true } });
        created = true;
    }
    const rate = await db.taxRate.findFirst({
        where: { userId, name: DEFAULT_TAX_RATE_NAME, isDeleted: false },
    });
    if (!rate) {
        await db.taxRate.create({
            data: {
                userId,
                regime: 'NONE',
                name: DEFAULT_TAX_RATE_NAME,
                rate: '0',
                isActive: true,
                tax_groups: { connect: { id: group.id } },
            },
        });
        created = true;
    }
    return { taxGroupId: group.id, created };
}
//# sourceMappingURL=ensureDefaultTaxGroup.js.map