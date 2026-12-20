"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Pause, Play } from "lucide-react";
import { sendNextBatchAction, type BatchResult } from "@/app/admin/newsletter-actions";

/** Drives sending from the browser: each call sends a small batch, so no request runs long. Safe to close and resume later. */
export function SendProgress({ id, total, initial }: { id: number; total: number; initial: { sent: number; failed: number; skipped: number; queued: number } }) {
  const router = useRouter();
  const [state, setState] = useState<BatchResult>({ ok: true, done: initial.queued === 0, ...initial });
  const [running, setRunning] = useState(initial.queued > 0);
  const [err, setErr] = useState("");
  const stop = useRef(false);

  useEffect(() => {
    if (!running) return;
    stop.current = false;
    let cancelled = false;
    (async () => {
      while (!stop.current && !cancelled) {
        const r = await sendNextBatchAction(id);
        if (cancelled) return;
        if (r.error) { setErr(r.error); setRunning(false); return; }
        setState(r);
        if (r.done) { setRunning(false); router.refresh(); return; }
        if (r.queued > 0 && r.sent + r.failed + r.skipped === 0) { await new Promise((x) => setTimeout(x, 3000)); }
      }
      setRunning(false);
    })();
    return () => { cancelled = true; };
  }, [running, id, router]);

  const handled = state.sent + state.failed + state.skipped;
  const pct = total ? Math.round((handled / total) * 100) : 100;
  return (
    <div className="space-y-3">
      <div className="h-3 overflow-hidden rounded-full bg-lilac" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Sending progress">
        <div className="h-full rounded-full bg-plum transition-all" style={{ width: `${pct}%` }} />
      </div>
      <p className="text-sm">
        <b>{state.sent}</b> sent of {total}
        {state.failed > 0 && <span className="font-semibold text-burgundy"> · {state.failed} failed</span>}
        {state.skipped > 0 && <span className="text-muted"> · {state.skipped} skipped</span>}
        {state.queued > 0 && <span className="text-muted"> · {state.queued} waiting</span>}
      </p>
      {err && <p role="alert" className="rounded-xl bg-[#FBEFF2] px-4 py-3 text-sm font-semibold text-burgundy">{err}</p>}
      {state.queued > 0 && (
        running ? (
          <div className="flex flex-wrap items-center gap-3">
            <span className="flex items-center gap-2 text-sm text-muted"><Loader2 size={16} className="animate-spin" aria-hidden /> Sending. Keep this page open.</span>
            <button className="btn btn-ghost btn-sm" onClick={() => { stop.current = true; }}><Pause size={14} aria-hidden /> Pause</button>
          </div>
        ) : (
          <button className="btn btn-primary btn-sm" onClick={() => { setErr(""); setRunning(true); }}><Play size={14} aria-hidden /> {handled ? "Continue sending" : "Start sending"}</button>
        )
      )}
    </div>
  );
}
