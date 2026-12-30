"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.seedFieldTypes = seedFieldTypes;
const client_1 = require("@prisma/client");
const prisma = new client_1.PrismaClient();
const FIELD_TYPES = [
    { name: 'Text', slug: 'text' },
    { name: 'Textarea', slug: 'textarea' },
    { name: 'Number', slug: 'number' },
    { name: 'Date', slug: 'datepicker' },
    { name: 'File', slug: 'file' },
    { name: 'Dropdown', slug: 'dropdown' },
    { name: 'Radio', slug: 'radio' },
    { name: 'Checkbox', slug: 'check_box' },
];
async function seedFieldTypes() {
    let created = 0;
    for (const ft of FIELD_TYPES) {
        const existing = await prisma.fieldType.findUnique({ where: { slug: ft.slug } });
        if (existing)
            continue;
        await prisma.fieldType.create({ data: { name: ft.name, slug: ft.slug } });
        created += 1;
    }
    return { created };
}
if (require.main === module) {
    seedFieldTypes()
        .then((r) => { console.log(`Field types seeded (created ${r.created} new).`); return prisma.$disconnect(); })
        .then(() => process.exit(0))
        .catch(async (e) => { console.error('seedFieldTypes error:', e); await prisma.$disconnect(); process.exit(1); });
}
//# sourceMappingURL=seedFieldTypes.js.map