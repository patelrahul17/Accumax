"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MockProvider = void 0;
const billExtraction_1 = require("../aiPrompts/billExtraction");
class MockProvider {
    async ping() {
        return { ok: true };
    }
    async extractDocument(_file, _mimeType) {
        const fields = (0, billExtraction_1.normalizeBillExtraction)({
            vendorName: 'Acme Office Supplies',
            vendorGstin: '33ABCDE1234F1Z5',
            invoiceNumber: 'AOS-2026-0042',
            invoiceDate: '2026-05-20',
            dueDate: '2026-06-19',
            currency: 'INR',
            lineItems: [
                { description: 'Printer Paper A4 ream', quantity: 10, unitPrice: 400, amount: 4000 },
                { description: 'HP 805 Ink Cartridge', quantity: 4, unitPrice: 1500, amount: 6000 },
                { description: 'A4 File Folders', quantity: 20, unitPrice: 100, amount: 2000 },
            ],
            taxBreakdown: [
                { label: 'CGST 9%', rate: 9, amount: 1080 },
                { label: 'SGST 9%', rate: 9, amount: 1080 },
            ],
            subtotal: 12000,
            total: 14160,
            notes: 'Mock extraction — Acme Office Supplies sample bill.',
            _confidence: 0.95,
        });
        return {
            fields: fields,
            rawResponse: JSON.stringify(fields),
            confidence: fields._confidence,
            costUsd: 0,
        };
    }
    async *chatStream(_messages, _tools, _ctx) {
        yield {
            type: 'tool_call',
            data: { name: 'get_dashboard_overview', input: {}, toolUseId: 'mock-tool-1' },
        };
        yield {
            type: 'tool_result',
            data: {
                name: 'get_dashboard_overview',
                toolUseId: 'mock-tool-1',
                result: { receivables: 245000, payables: 89000, revenueMTD: 312000, expensesMTD: 178000 },
            },
        };
        const sentence = 'Based on your data, you have ₹2,45,000 in outstanding invoices and ₹89,000 in payables. ' +
            'Revenue month-to-date is ₹3,12,000 against ₹1,78,000 expenses — a healthy ₹1,34,000 net.';
        for (const token of sentence.split(/(\s+)/)) {
            if (!token)
                continue;
            yield { type: 'token', data: { delta: token } };
        }
        yield { type: 'done', data: { stopReason: 'end_turn' } };
    }
}
exports.MockProvider = MockProvider;
//# sourceMappingURL=mockProvider.js.map