"use client";
import { useState } from "react";
import { CheckCircle2, Upload } from "lucide-react";

export function ReceiptUpload({ reference, k, verification, already }: { reference: string; k?: string; verification?: string; already?: boolean }) {
  const [state, setState] = useState<"idle" | "busy" | "done">(already ? "done" : "idle");
  const [err, setErr] = useState("");

  async function onFile(file: File | undefined) {
    if (!file) return;
    setErr("");
    if (file.size > 4 * 1024 * 1024) { setErr("That file is too large. The limit is 4 MB."); return; }
    setState("busy");
    const fd = new FormData();
    fd.set("reference", reference);
    if (k) fd.set("k", k);
    if (verification) fd.set("verification", verification);
    fd.set("file", file);
    try {
      const res = await fetch("/api/public/orders/receipt", { method: "POST", body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setErr(data.error || "Upload failed. Please try again."); setState("idle"); return; }
      setState("done");
    } catch {
      setErr("Upload failed. Check your connection and try again.");
      setState("idle");
    }
  }

  if (state === "done") {
    return (
      <p className="flex items-start gap-2 rounded-2xl bg-[#DDF3E4] px-4 py-3 text-sm font-medium text-[#14663a]" role="status">
        <CheckCircle2 size={18} className="mt-0.5 shrink-0" aria-hidden />
        Receipt received. We will check it against our bank account and activate your order. Please also send it on WhatsApp if you can.
      </p>
    );
  }
  return (
    <div>
      <label className="btn btn-ghost w-full cursor-pointer sm:w-auto">
        <Upload size={17} aria-hidden /> {state === "busy" ? "Uploading…" : "Upload your receipt"}
        <input type="file" accept="image/*,application/pdf" className="sr-only" disabled={state === "busy"} onChange={(e) => onFile(e.target.files?.[0])} />
      </label>
      <p className="field-hint">Optional. A screenshot, photo or PDF up to 4 MB.</p>
      {err && <p className="error-text" role="alert">{err}</p>}
    </div>
  );
}
