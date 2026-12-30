import Modal from "@components/admin/Modal";
import NoRecords from "@components/admin/NoRecords";
import LoaderSpinner from "@components/admin/LoaderSpinner";
import type { InventoryHistoryData } from "@models/inventory";
import { useRef, useCallback } from "react";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { FileDownIcon } from "lucide-react";
import useDateFormatter from "@hooks/useDateFormatter";
import { Button } from "@components/ui";

interface HistoryModalProps {
    isOpen: boolean;
    onClose: () => void;
    data: InventoryHistoryData | null;
}

export default function HistoryModal({ isOpen, onClose, data }: HistoryModalProps) {
    const printRef = useRef<HTMLDivElement>(null);
    const { formatDateTime } = useDateFormatter();

    const handleDownloadPDF = useCallback(() => {
        if (!data) return;

        const doc = new jsPDF();
        const rawName = data.productId?.name ?? "";
        const productName = rawName ? rawName[0].toUpperCase() + rawName.slice(1) : "";
        doc.text(`Inventory History - ${productName}`, 14, 10);

        autoTable(doc, {
            head: [["Date", "Unit", "Adjustment", "Stock", "Reason"]],
            body: data.history.map((h) => [
                formatDateTime(h.createdAt),
                h.unitName,
                h?.adjustment && h.adjustment > 0 ? `+${h.adjustment}` : h.adjustment || "-",
                h.quantity,
                refTypeLabel(h.referenceType, h.notes),
            ]),
        });

        doc.save(`Inventory_History_${data.productId?.code || ""}.pdf`);
    }, [data, formatDateTime]);

    if (!isOpen) return null;

    // Friendly source label — distinguishes sales return (credit note) from
    // purchase return (debit note); falls back to the raw value for legacy rows.
    const refTypeLabel = (ref?: string | null, notes?: string | null): string => {
        switch (ref) {
            case 'purchase': return 'Purchase';
            case 'invoice': return 'Invoice';
            case 'sales_return': return 'Sales Return';
            case 'purchase_return': return 'Purchase Return';
            case 'return_': return 'Return';
            case 'adjustment': return 'Adjustment';
            default: return ref || notes || '-';
        }
    };

    const getAdjustmentDisplay = (adj: number) => {
        if (adj > 0) {
            return <span className="text-success font-semibold">+{adj}</span>;
        }
        if (adj < 0) {
            return <span className="text-danger font-semibold">{adj}</span>;
        }
        return "-";
    };

    return (
        <Modal isOpen={isOpen} onClose={onClose} title="Inventory History" size="3xl">
            {!data ? (
                <div className="py-10">
                    <LoaderSpinner />
                </div>
            ) : (
                <>
                    {/* Product Info */}
                    <div className="p-4 bg-gray-50 rounded-md border border-gray-200 flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0">
                            <div className="font-semibold text-gray-950 capitalize flex flex-wrap items-center gap-x-2 gap-y-1">
                                <span className="truncate">{data.productId?.name}</span>
                                <span className="text-sm font-normal text-gray-600">
                                    - Current Stock: <span className="font-semibold text-gray-950">{data.currentQuantity}</span>
                                </span>
                            </div>
                            <div className="mt-1 text-sm text-purple-600">{data.productId?.code}</div>
                        </div>
                        <Button
                            variant="white"
                            onClick={handleDownloadPDF}
                            leftIcon={<FileDownIcon size={16} />}
                            className="shrink-0"
                        >
                            Download PDF
                        </Button>
                    </div>

                    {/* Printable Section */}
                    <div ref={printRef} className="overflow-x-auto border border-border rounded-control mt-4">
                        <table className="w-full text-sm border-collapse">
                            <thead className="bg-gray-100 text-xs uppercase text-body">
                                <tr>
                                    <th className="px-4 py-3 text-left border-b border-border">Date</th>
                                    <th className="px-4 py-3 text-center border-b border-border">Unit</th>
                                    <th className="px-4 py-3 text-center border-b border-border">Adjustments</th>
                                    <th className="px-4 py-3 text-center border-b border-border">Before Adjustment</th>
                                    <th className="px-4 py-3 text-center border-b border-border">Reason</th>
                                </tr>
                            </thead>
                            <tbody>
                                {data.history.length === 0 ? (
                                    <NoRecords colSpan={5} message="No activity history found." />
                                ) : (
                                    data.history.map((h) => (
                                        <tr key={h.id} className="border-b border-border hover:bg-gray-50">
                                            <td className="px-4 py-3 text-gray-600">
                                                {formatDateTime(h.createdAt)}
                                            </td>
                                            <td className="px-4 py-3 text-gray-600 text-center">{h.unitName}</td>
                                            <td className="px-4 py-3 text-center">{getAdjustmentDisplay(h.adjustment || 0)}</td>
                                            <td className="px-4 py-3 text-gray-600 text-center">{h.quantity}</td>
                                            <td className="px-4 py-3 text-gray-600 text-center capitalize">{refTypeLabel(h.referenceType, h.notes)}</td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>
                </>
            )}
        </Modal>
    );
}
