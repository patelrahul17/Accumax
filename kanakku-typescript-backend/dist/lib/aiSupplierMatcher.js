"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.matchSupplier = matchSupplier;
const fastest_levenshtein_1 = require("fastest-levenshtein");
const prisma_1 = require("./prisma");
const FUZZY_THRESHOLD = 0.85;
function levenshteinRatio(a, b) {
    const lower = (s) => s.toLowerCase().trim();
    const aa = lower(a);
    const bb = lower(b);
    if (!aa || !bb)
        return 0;
    const maxLen = Math.max(aa.length, bb.length);
    if (maxLen === 0)
        return 1;
    const d = (0, fastest_levenshtein_1.distance)(aa, bb);
    return 1 - d / maxLen;
}
async function matchSupplier(extracted, userId) {
    const vendorName = (extracted.vendorName ?? '').trim();
    if (!vendorName) {
        return { matchType: 'none' };
    }
    const suppliers = await prisma_1.prisma.supplier.findMany({
        where: { user_id: userId, isDeleted: false, status: true },
        select: { id: true, supplier_name: true },
    });
    let best = null;
    for (const s of suppliers) {
        const score = levenshteinRatio(vendorName, s.supplier_name);
        if (!best || score > best.score) {
            best = { id: s.id, name: s.supplier_name, score };
        }
    }
    if (best && best.score >= FUZZY_THRESHOLD) {
        return {
            supplierId: best.id,
            supplierName: best.name,
            matchType: 'fuzzy',
            score: best.score,
        };
    }
    return { matchType: 'none', score: best?.score };
}
//# sourceMappingURL=aiSupplierMatcher.js.map