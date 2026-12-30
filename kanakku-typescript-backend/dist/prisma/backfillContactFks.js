"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.backfillContactFks = backfillContactFks;
const client_1 = require("@prisma/client");
const contactIdentity_1 = require("../lib/contacts/contactIdentity");
const prisma = new client_1.PrismaClient();
const CUSTOMER_SIDE = [
    ['Invoice', 'contactId', 'customerId'],
    ['Invoice', 'billToContactId', 'billTo'],
    ['Quotation', 'contactId', 'customerId'],
    ['Quotation', 'billToContactId', 'billTo'],
    ['CreditNote', 'contactId', 'customerId'],
    ['CreditNote', 'billToContactId', 'billTo'],
    ['DeliveryChallan', 'contactId', 'customerId'],
    ['DeliveryChallan', 'billToContactId', 'billTo'],
    ['Reminder', 'targetContactId', 'targetCustomer'],
    ['Vehicle', 'contactId', 'customerId'],
];
const SUPPLIER_SIDE = [
    ['Purchase', 'contactId', 'supplierId'],
    ['PurchaseOrder', 'contactId', 'supplierId'],
    ['SupplierPayment', 'contactId', 'supplierId'],
    ['DebitNote', 'contactId', 'supplierId'],
    ['DebitNote', 'billToContactId', 'billToSupplierId'],
    ['Expense', 'contactId', 'supplierId'],
];
async function repoint(table, newCol, oldCol, stamp) {
    const res = await prisma.$executeRawUnsafe(`UPDATE \`${table}\` t
     JOIN \`Contact\` c
       ON c.\`${stamp}\` = t.\`${oldCol}\`
     SET t.\`${newCol}\` = c.id
     WHERE t.\`${oldCol}\` IS NOT NULL
       AND t.\`${newCol}\` IS NULL`);
    return res;
}
async function orphanCount(table, newCol, oldCol) {
    const rows = await prisma.$queryRawUnsafe(`SELECT COUNT(*) AS n FROM \`${table}\` WHERE \`${oldCol}\` IS NOT NULL AND \`${newCol}\` IS NULL`);
    return Number(rows[0]?.n ?? 0);
}
async function columnExists(table, column) {
    const rows = await prisma.$queryRawUnsafe(`SELECT COUNT(*) AS n FROM information_schema.columns WHERE table_name = ? AND column_name = ?`, table, column);
    return Number(rows[0]?.n ?? 0) > 0;
}
async function backfillContactFks() {
    let orphans = 0;
    for (const [t, nc, oc] of CUSTOMER_SIDE) {
        const n = await repoint(t, nc, oc, 'legacyCustomerId');
        const o = await orphanCount(t, nc, oc);
        orphans += o;
        console.log(`[OK] ${t}.${nc}: ${n} repointed${o ? `  [ORPHAN] ${o} left null` : ''}`);
    }
    for (const [t, nc, oc] of SUPPLIER_SIDE) {
        const n = await repoint(t, nc, oc, 'legacySupplierId');
        const o = await orphanCount(t, nc, oc);
        orphans += o;
        console.log(`[OK] ${t}.${nc}: ${n} repointed${o ? `  [ORPHAN] ${o} left null` : ''}`);
    }
    const VENDOR_TABLES = ['Purchase', 'PurchaseOrder', 'DebitNote'];
    for (const t of VENDOR_TABLES) {
        const hasVendorId = await columnExists(t, 'vendorId');
        if (!hasVendorId) {
            console.log(`[backfill] vendorId column absent (dropped) — skipping vendor pass for ${t}`);
            continue;
        }
        const rows = await prisma.$queryRawUnsafe(`SELECT t.id, t.vendorId, t.userId
   FROM \`${t}\` t
   WHERE t.vendorId IS NOT NULL
   AND t.contactId IS NULL`);
        for (const r of rows) {
            const u = await prisma.user.findUnique({ where: { id: r.vendorId }, select: { firstName: true, lastName: true, email: true } });
            const organisation = (0, contactIdentity_1.resolveDisplayName)({ firstName: u?.firstName, lastName: u?.lastName }) || (u?.email ?? 'Legacy vendor');
            const contact = await prisma.contact.create({ data: { userId: r.userId, organisation, email: u?.email ?? null } });
            await prisma.$executeRawUnsafe(`UPDATE \`${t}\` SET contactId = ? WHERE id = ?`, contact.id, r.id);
            console.log(`[VENDOR->CONTACT] ${t} ${r.id}: created contact ${contact.id} from user ${r.vendorId}`);
        }
    }
    if (orphans > 0) {
        console.error(`\nFAIL: ${orphans} rows had a legacy id but no contactId — investigate before dropping legacy columns.`);
        process.exitCode = 1;
    }
    else {
        console.log(`\nBackfill complete: every legacy-referenced row now has a contactId.`);
    }
}
if (require.main === module) {
    backfillContactFks().then(() => prisma.$disconnect()).then(() => process.exit(process.exitCode ?? 0))
        .catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1); });
}
//# sourceMappingURL=backfillContactFks.js.map