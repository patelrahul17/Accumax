import React, { useState } from 'react';
import type { TaxRate } from '@models/taxRate';

interface TaxPickerProps {
    taxRates: TaxRate[];
    selectedIds: string[];
    onChange: (ids: string[]) => void;
}

/**
 * Shared per-line tax-rate picker used in invoice forms.
 *
 * Renders an "Edit" button that opens a floating checkbox list of available
 * TaxRate rows. Selecting / deselecting a rate calls onChange with the new
 * set of IDs; the parent is responsible for recomputing the line total via
 * recomputeLineTaxesByIds from src/lib/lineTax.ts.
 *
 * Extracted from the inline TaxPicker in CreateInvoice.tsx / EditInvoice.tsx.
 */
const TaxPicker: React.FC<TaxPickerProps> = ({ taxRates, selectedIds, onChange }) => {
    const [open, setOpen] = useState(false);

    return (
        <div className="relative inline-block">
            <button
                type="button"
                onClick={() => setOpen((o) => !o)}
                className="text-xs text-purple-700 underline"
            >
                Edit
            </button>
            {open && (
                <div className="absolute z-10 mt-1 bg-white border rounded-md shadow-lg p-2 max-h-60 overflow-y-auto w-64">
                    {taxRates.length === 0 && (
                        <div className="text-xs text-gray-500">No tax rates configured.</div>
                    )}
                    {taxRates.map((r) => (
                        <label
                            key={r.id}
                            className="flex items-center gap-2 text-sm py-1 hover:bg-gray-50 px-2 cursor-pointer"
                        >
                            <input
                                type="checkbox"
                                checked={selectedIds.includes(r.id)}
                                onChange={(e) => {
                                    const next = e.target.checked
                                        ? [...selectedIds, r.id]
                                        : selectedIds.filter((x) => x !== r.id);
                                    onChange(next);
                                }}
                            />
                            <span>{r.name}</span>
                            <span className="ml-auto text-xs text-gray-500">
                                {Number(r.rate).toFixed(2)}%
                            </span>
                        </label>
                    ))}
                </div>
            )}
        </div>
    );
};

export default TaxPicker;
