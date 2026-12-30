import { useRef, useState } from "react";
import { toast } from "sonner";
import { ToggleLeft, ToggleRight } from "lucide-react";
import type { RecordStatus } from "../types";

interface StatusToggleProps {
  label: string;
  status: RecordStatus;
  onToggle: (status: RecordStatus) => Promise<void>;
}

export function StatusToggle({ label, status, onToggle }: StatusToggleProps) {
  const inFlight = useRef(false);
  const [pending, setPending] = useState(false);
  const nextStatus: RecordStatus = status === "Active" ? "Inactive" : "Active";

  const toggle = async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    try {
      await onToggle(nextStatus);
      toast.success(`${label} marked as ${nextStatus.toLowerCase()}.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : `Unable to update ${label}.`);
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  };

  return (
    <button
      type="button"
      aria-label={`${nextStatus === "Active" ? "Enable" : "Disable"} ${label}`}
      aria-pressed={status === "Active"}
      title={`${nextStatus === "Active" ? "Enable" : "Disable"} ${label}`}
      disabled={pending}
      onClick={() => void toggle()}
      className={`rounded-lg p-1.5 transition disabled:cursor-wait disabled:opacity-50 ${
        status === "Active"
          ? "text-emerald-600 hover:bg-rose-50 hover:text-rose-600"
          : "text-rose-600 hover:bg-emerald-50 hover:text-emerald-600"
      }`}
    >
      {status === "Active" ? <ToggleRight size={24} /> : <ToggleLeft size={24} />}
    </button>
  );
}
