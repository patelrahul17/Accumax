"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.prisma = void 0;
const client_1 = require("@prisma/client");
const auditExtension_1 = require("./auditExtension");
function buildBase() {
    return new client_1.PrismaClient({
        log: process.env.PRISMA_LOG === 'true' ? ['query', 'error', 'warn'] : ['error'],
    });
}
function buildClient() {
    const base = globalThis.__kanakkuPrismaBase ?? buildBase();
    if (process.env.NODE_ENV !== 'production')
        globalThis.__kanakkuPrismaBase = base;
    return base.$extends((0, auditExtension_1.auditExtension)(base));
}
exports.prisma = globalThis.__kanakkuPrisma ?? buildClient();
if (process.env.NODE_ENV !== 'production') {
    globalThis.__kanakkuPrisma = exports.prisma;
}
//# sourceMappingURL=prisma.js.map