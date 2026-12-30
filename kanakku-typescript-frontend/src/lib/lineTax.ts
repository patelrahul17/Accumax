/**
 * Shared line-item tax utilities for invoice forms.
 *
 * Extracted from CreateInvoice.tsx / EditInvoice.tsx so that both forms use
 * identical logic and so the group-expand path can reuse the same engine.
 */

import type { TaxRate, TaxLine } from '@models/taxRate';
import { round2 } from '@utils/round2';

/** Minimal line shape that recomputeLineTaxes needs. */
export interface LineTaxable {
    qty: number;
    rate: number;
    /** Absolute discount amount (already computed from discount_value / discount_type). */
    discount: number;
}

export interface RecomputeResult {
    taxes: TaxLine[];
    totalTax: number;
    /** Post-tax line total (taxable + totalTax). */
    amount: number;
}

/**
 * Given a line's taxable inputs and the full TaxRate rows that apply,
 * compute the per-component taxes[] split, totalTax, and line amount.
 *
 * Identical to the inline logic in CreateInvoice / EditInvoice —
 * kept here as the single source of truth.
 */
export function recomputeLineTaxes(
    line: LineTaxable,
    appliedRates: TaxRate[],
): RecomputeResult {
    const qty = Number(line.qty || 0);
    const rate = Number(line.rate || 0);
    const discount = Number(line.discount || 0);
    // Full-precision discounted base. The backend (lib/documentTotals.ts) taxes
    // the UNROUNDED (gross − discount) base and rounds each tax component to 2dp;
    // rounding the base first (e.g. 26.973 → 26.97) diverges from that by up to a
    // cent (26.97×18% = 4.85 vs 26.973×18% = 4.86). Do NOT round `base` here.
    const base = qty * rate - discount;

    const taxes: TaxLine[] = appliedRates.map((r) => ({
        taxRateId: r.id,
        name: r.name,
        kind: r.taxKind ?? null,
        percent: Number(r.rate),
        amount: round2((base * Number(r.rate)) / 100),
    }));

    const totalTax = round2(taxes.reduce((s, t) => s + t.amount, 0));
    const amount = round2(base + totalTax);

    return { taxes, totalTax, amount };
}

/**
 * Recompute an existing line's per-component tax amounts on a new discounted
 * base, PRESERVING each component's taxRateId/name/kind/percent. Used by the
 * edit-item modal: when qty/rate/discount change but the tax components were
 * already resolved (tax group / resolve-line endpoint), we must re-scale each
 * component rather than leave stale amounts. Mirrors the backend component path
 * exactly — round2(base × percent/100) per component, on the unrounded base.
 */
export function recomputeLineTaxesFromComponents(
    line: LineTaxable,
    components: TaxLine[],
): RecomputeResult {
    const base = Number(line.qty || 0) * Number(line.rate || 0) - Number(line.discount || 0);

    const taxes: TaxLine[] = components.map((t) => ({
        ...t,
        amount: round2((base * Number(t.percent)) / 100),
    }));

    const totalTax = round2(taxes.reduce((s, t) => s + t.amount, 0));
    const amount = round2(base + totalTax);

    return { taxes, totalTax, amount };
}

/**
 * Convenience wrapper that accepts a library map (id → TaxRate) and
 * a list of applied rate IDs, resolves the TaxRate objects, then delegates
 * to recomputeLineTaxes. Returns null entries for IDs not found in the library.
 */
export function recomputeLineTaxesByIds(
    line: LineTaxable,
    appliedTaxRateIds: string[],
    taxRateLibrary: TaxRate[],
): RecomputeResult & { appliedTaxRateIds: string[] } {
    const appliedRates = appliedTaxRateIds
        .map((id) => taxRateLibrary.find((r) => r.id === id))
        .filter((r): r is TaxRate => !!r);

    return {
        ...recomputeLineTaxes(line, appliedRates),
        appliedTaxRateIds,
    };
}

/**
 * Serialize a list of line items (with taxes[] / appliedTaxRateIds) into a
 * multipart FormData under the `items[N][…]` key scheme expected by the API.
 *
 * Ported verbatim from CreateInvoice.tsx lines ~909-929.
 */
export function appendLineTaxFormData(
    formData: FormData,
    items: Array<{
        taxes?: TaxLine[];
        appliedTaxRateIds?: string[];
        [key: string]: unknown;
    }>,
    indexOffset = 0,
): void {
    items.forEach((item, i) => {
        const index = indexOffset + i;
        Object.entries(item).forEach(([itemKey, itemValue]) => {
            if (itemValue === undefined || itemValue === null) return;

            if (itemKey === 'taxes' && Array.isArray(itemValue)) {
                (itemValue as TaxLine[]).forEach((t, tIdx) => {
                    formData.append(`items[${index}][taxes][${tIdx}][taxRateId]`, String(t.taxRateId));
                    formData.append(`items[${index}][taxes][${tIdx}][name]`, String(t.name));
                    formData.append(`items[${index}][taxes][${tIdx}][kind]`, t.kind ? String(t.kind) : '');
                    formData.append(`items[${index}][taxes][${tIdx}][percent]`, String(t.percent));
                    formData.append(`items[${index}][taxes][${tIdx}][amount]`, String(t.amount));
                });
                return;
            }

            if (itemKey === 'appliedTaxRateIds' && Array.isArray(itemValue)) {
                (itemValue as string[]).forEach((id, iIdx) => {
                    formData.append(`items[${index}][appliedTaxRateIds][${iIdx}]`, String(id));
                });
                return;
            }

            formData.append(`items[${index}][${itemKey}]`, String(itemValue));
        });
    });
}
