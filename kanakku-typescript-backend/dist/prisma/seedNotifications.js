"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.seedNotifications = seedNotifications;
const client_1 = require("@prisma/client");
const prisma = new client_1.PrismaClient();
const TAGS = [
    'Customer Name', 'Supplier Name', 'Company Name',
    'Quotation Number', 'Quotation Date', 'Expiry Date', 'Quotation Amount', 'View Quotation Link',
    'Invoice Number', 'Invoice Date', 'Due Date', 'Invoice Amount', 'Invoice Status',
    'Amount Paid', 'Balance Due', 'View Invoice Link',
    'Purchase Reference', 'Purchase Date', 'Purchase Amount',
    'PO Number', 'PO Date', 'PO Due Date', 'PO Amount',
];
const QUOTATION_TAGS = ['Quotation Number', 'Quotation Date', 'Expiry Date', 'Quotation Amount', 'Customer Name', 'Company Name', 'View Quotation Link'];
const PURCHASE_TAGS = ['Purchase Reference', 'Purchase Date', 'Purchase Amount', 'Supplier Name', 'Company Name'];
const PO_TAGS = ['PO Number', 'PO Date', 'PO Due Date', 'PO Amount', 'Supplier Name', 'Company Name'];
const TYPES = [
    { title: 'New Quotation Created', slug: 'new-quotation-created', tags: QUOTATION_TAGS },
    { title: 'Quotation Approved', slug: 'quotation-approved', tags: QUOTATION_TAGS },
    { title: 'Invoice Generated', slug: 'invoice-generated', tags: ['Invoice Number', 'Invoice Date', 'Due Date', 'Invoice Amount', 'Invoice Status', 'Balance Due', 'Customer Name', 'Company Name', 'View Invoice Link'] },
    { title: 'Invoice Payment Received', slug: 'invoice-payment-received', tags: ['Invoice Number', 'Invoice Date', 'Invoice Amount', 'Amount Paid', 'Balance Due', 'Invoice Status', 'Customer Name', 'Company Name'] },
    { title: 'Purchase Added', slug: 'purchase-added', tags: PURCHASE_TAGS },
    { title: 'Purchase Updated', slug: 'purchase-updated', tags: PURCHASE_TAGS },
    { title: 'Purchase Order Created', slug: 'purchase-order-created', tags: PO_TAGS },
    { title: 'Purchase Order Approved', slug: 'purchase-order-approved', tags: PO_TAGS },
];
async function seedNotifications() {
    let tagCount = 0;
    let typeCount = 0;
    let linkCount = 0;
    const tagIdByTitle = new Map();
    for (const title of TAGS) {
        let tag = await prisma.notificationTag.findFirst({ where: { title } });
        if (!tag) {
            tag = await prisma.notificationTag.create({ data: { title } });
            tagCount += 1;
        }
        tagIdByTitle.set(title, tag.id);
    }
    for (const t of TYPES) {
        let type = await prisma.notificationType.findUnique({ where: { slug: t.slug } });
        if (!type) {
            type = await prisma.notificationType.create({ data: { title: t.title, slug: t.slug } });
            typeCount += 1;
        }
        for (const tagTitle of t.tags) {
            const tagId = tagIdByTitle.get(tagTitle);
            if (!tagId)
                continue;
            const existing = await prisma.notificationTypeTag.findFirst({
                where: { notificationTypeId: type.id, notificationTagId: tagId },
            });
            if (!existing) {
                await prisma.notificationTypeTag.create({
                    data: { notificationTypeId: type.id, notificationTagId: tagId },
                });
                linkCount += 1;
            }
        }
    }
    return { tags: tagCount, types: typeCount, links: linkCount };
}
if (require.main === module) {
    seedNotifications()
        .then((r) => { console.log(`Notifications seeded (created ${r.types} types, ${r.tags} tags, ${r.links} links).`); return prisma.$disconnect(); })
        .then(() => process.exit(0))
        .catch(async (e) => { console.error('seedNotifications error:', e); await prisma.$disconnect(); process.exit(1); });
}
//# sourceMappingURL=seedNotifications.js.map