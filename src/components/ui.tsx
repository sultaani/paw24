"use client";
import { useState } from "react";
import { Check, Copy } from "lucide-react";

export function CopyButton({ value, label = "Copy" }: { value: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try { await navigator.clipboard.writeText(value); } catch {
          const t = document.createElement("textarea"); t.value = value; document.body.appendChild(t); t.select(); try { document.execCommand("copy"); } catch {} t.remove();
        }
        setDone(true);
        setTimeout(() => setDone(false), 1800);
      }}
      className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-line bg-white px-3 py-1.5 text-xs font-semibold text-deep transition-colors hover:border-plum"
      aria-live="polite"
    >
      {done ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}
      {done ? "Copied" : label}
    </button>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const map: Record<string, [string, string]> = {
    pending: ["badge-pending", "Pending"],
    active: ["badge-active", "Active"],
    cancelled: ["badge-cancelled", "Cancelled"],
    awaiting: ["badge-pending", "Awaiting activation"],
    valid: ["badge-active", "Valid"],
    checked_in: ["badge-checked", "Checked in"],
    revoked: ["badge-revoked", "Revoked"],
  };
  const [cls, text] = map[status] ?? ["badge-neutral", status];
  return <span className={`badge ${cls}`}>{text}</span>;
}
