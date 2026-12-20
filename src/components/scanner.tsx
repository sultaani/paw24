"use client";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import jsQR from "jsqr";
import { Camera, CameraOff, CheckCircle2, Loader2, Search, ShieldAlert, XCircle, Clock } from "lucide-react";
import { checkInAction, scanLookupAction, searchTicketsAction } from "@/app/admin/actions";
import type { TicketInfo, ScanState } from "@/lib/checkin";

type Shown = { state: ScanState; ticket?: TicketInfo; justCheckedIn?: boolean };

const tone: Record<string, { bg: string; fg: string; title: string }> = {
  valid: { bg: "bg-[#E9F7EE]", fg: "text-[#14663a]", title: "Valid ticket" },
  checked_in: { bg: "bg-[#FFF1D6]", fg: "text-[#7a4b00]", title: "Already checked in" },
  awaiting: { bg: "bg-[#FBEFF2]", fg: "text-burgundy", title: "Not active: payment not confirmed" },
  cancelled: { bg: "bg-[#FBEFF2]", fg: "text-burgundy", title: "Rejected: order cancelled" },
  revoked: { bg: "bg-[#FBEFF2]", fg: "text-burgundy", title: "Rejected: ticket revoked" },
  invalid: { bg: "bg-[#FBEFF2]", fg: "text-burgundy", title: "Rejected: ticket not recognised" },
};

const fmt = (d: Date | string | null) => (d ? new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Lagos", dateStyle: "medium", timeStyle: "short" }).format(new Date(d)) : "");

export function Scanner({ initialToken, stats }: { initialToken?: string; stats: { total: number; done: number } }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number>(0);
  const busyRef = useRef(false);
  const lastRef = useRef({ text: "", at: 0 });
  const [camOn, setCamOn] = useState(false);
  const [camErr, setCamErr] = useState("");
  const [shown, setShown] = useState<Shown | null>(null);
  const [auto, setAuto] = useState(false);
  const autoRef = useRef(false);
  const [counts, setCounts] = useState(stats);
  const [pending, start] = useTransition();
  const [term, setTerm] = useState("");
  const [results, setResults] = useState<TicketInfo[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => { autoRef.current = auto; }, [auto]);

  const doCheckIn = useCallback(async (t: TicketInfo) => {
    const r = await checkInAction(t.id);
    if (!r.ok) { setErr(r.error || "Check-in failed."); return; }
    if (r.checkedIn) setCounts((c) => ({ ...c, done: c.done + 1 }));
    setShown({ state: r.state!, ticket: r.ticket, justCheckedIn: r.checkedIn });
    if (navigator.vibrate) navigator.vibrate(r.checkedIn ? 80 : [60, 40, 60]);
  }, []);

  const handle = useCallback(async (text: string) => {
    setErr(""); setResults(null);
    const r = await scanLookupAction(text);
    if (!r.ok) { setErr(r.error || "Lookup failed."); return; }
    if (r.state === "valid" && r.ticket && autoRef.current) { await doCheckIn(r.ticket); return; }
    setShown({ state: r.state!, ticket: r.ticket });
    if (navigator.vibrate && r.state !== "valid") navigator.vibrate([60, 40, 60]);
  }, [doCheckIn]);

  const stop = useCallback(() => {
    cancelAnimationFrame(rafRef.current);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCamOn(false);
  }, []);

  const tick = useCallback(() => {
    const v = videoRef.current, c = canvasRef.current;
    if (v && c && v.readyState === v.HAVE_ENOUGH_DATA && !busyRef.current) {
      const scale = Math.min(1, 640 / v.videoWidth);
      c.width = Math.floor(v.videoWidth * scale); c.height = Math.floor(v.videoHeight * scale);
      const ctx = c.getContext("2d", { willReadFrequently: true })!;
      ctx.drawImage(v, 0, 0, c.width, c.height);
      const img = ctx.getImageData(0, 0, c.width, c.height);
      const code = jsQR(img.data, img.width, img.height, { inversionAttempts: "dontInvert" });
      if (code?.data) {
        const now = Date.now();
        if (code.data !== lastRef.current.text || now - lastRef.current.at > 4000) {
          lastRef.current = { text: code.data, at: now };
          busyRef.current = true;
          handle(code.data).finally(() => { setTimeout(() => { busyRef.current = false; }, 900); });
        }
      }
    }
    rafRef.current = requestAnimationFrame(tick);
  }, [handle]);

  const start_ = useCallback(async () => {
    setCamErr("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
      streamRef.current = stream;
      const v = videoRef.current!;
      v.srcObject = stream;
      v.setAttribute("playsinline", "true");
      await v.play();
      setCamOn(true);
      rafRef.current = requestAnimationFrame(tick);
    } catch (e: any) {
      setCamErr(e?.name === "NotAllowedError" ? "Camera permission was blocked. Allow camera access in your browser settings, or use the search below." : "The camera could not start on this device. Use the search below instead.");
    }
  }, [tick]);

  useEffect(() => () => stop(), [stop]);
  useEffect(() => { if (initialToken) handle(initialToken); }, [initialToken]); // eslint-disable-line react-hooks/exhaustive-deps

  async function search(e: React.FormEvent) {
    e.preventDefault();
    setSearching(true); setErr("");
    setResults(await searchTicketsAction(term));
    setSearching(false);
  }

  const t = shown ? tone[shown.justCheckedIn ? "valid" : shown.state] : null;

  return (
    <div className="mx-auto max-w-xl">
      <div className="mb-4 flex items-center justify-between rounded-2xl border border-line bg-white px-5 py-3">
        <p className="text-sm text-muted">Checked in</p>
        <p className="font-display text-2xl font-semibold text-deep">{counts.done} <span className="text-base font-normal text-muted">of {counts.total}</span></p>
      </div>

      <div className="overflow-hidden rounded-3xl border border-line bg-ink">
        <div className="relative aspect-[4/3] bg-black">
          <video ref={videoRef} muted playsInline className={`h-full w-full object-cover ${camOn ? "" : "invisible"}`} />
          <canvas ref={canvasRef} className="hidden" />
          {camOn && <div className="pointer-events-none absolute inset-[18%] rounded-3xl border-4 border-white/80 shadow-[0_0_0_999px_rgba(0,0,0,.35)]" />}
          {!camOn && (
            <div className="absolute inset-0 grid place-items-center p-6 text-center text-white">
              <div>
                <CameraOff className="mx-auto mb-3 text-white/70" size={36} aria-hidden />
                <p className="text-sm text-white/80">Point the camera at a ticket&apos;s QR code.</p>
                <button onClick={start_} className="btn btn-primary mt-4"><Camera size={18} aria-hidden /> Start scanner</button>
              </div>
            </div>
          )}
        </div>
        <div className="flex items-center justify-between gap-3 bg-ink px-4 py-3 text-white">
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} className="h-4 w-4" /> Check in automatically when valid</label>
          {camOn && <button onClick={stop} className="btn btn-sm bg-white/10 text-white hover:bg-white/20">Stop</button>}
        </div>
      </div>
      {camErr && <p role="alert" className="mt-3 rounded-xl bg-[#FBEFF2] px-4 py-3 text-sm font-semibold text-burgundy">{camErr}</p>}
      {err && <p role="alert" className="mt-3 rounded-xl bg-[#FBEFF2] px-4 py-3 text-sm font-semibold text-burgundy">{err}</p>}

      {shown && t && (
        <section className={`mt-5 rounded-3xl p-6 ${t.bg}`} aria-live="assertive">
          <div className={`flex items-center gap-3 ${t.fg}`}>
            {shown.justCheckedIn ? <CheckCircle2 size={30} aria-hidden /> : shown.state === "valid" ? <CheckCircle2 size={30} aria-hidden /> : shown.state === "checked_in" ? <Clock size={30} aria-hidden /> : <XCircle size={30} aria-hidden />}
            <p className="font-display text-2xl font-semibold">{shown.justCheckedIn ? "Checked in. Welcome!" : t.title}</p>
          </div>
          {shown.ticket && (
            <dl className="mt-4 grid grid-cols-2 gap-3 text-sm text-ink">
              <div className="col-span-2"><dt className="text-muted">Attendee</dt><dd className="font-display text-2xl font-semibold">{shown.ticket.attendee_name}</dd></div>
              <div><dt className="text-muted">Activity</dt><dd className="font-semibold">{shown.ticket.activity_name}</dd></div>
              <div><dt className="text-muted">Ticket ID</dt><dd className="font-semibold">{shown.ticket.reference}</dd></div>
              <div><dt className="text-muted">Order</dt><dd className="font-semibold">{shown.ticket.order_reference}</dd></div>
              <div><dt className="text-muted">Status</dt><dd className="font-semibold capitalize">{shown.ticket.status.replace("_", " ")}</dd></div>
              {shown.state === "checked_in" && !shown.justCheckedIn && <div className="col-span-2 rounded-xl bg-white/70 p-3 font-semibold text-[#7a4b00]">Used {fmt(shown.ticket.checked_in_at)}{shown.ticket.checked_in_by_name ? ` (scanned by ${shown.ticket.checked_in_by_name})` : ""}. Do not admit again.</div>}
            </dl>
          )}
          {shown.state === "valid" && shown.ticket && !shown.justCheckedIn && (
            <button className="btn btn-primary mt-5 w-full !min-h-14 text-lg" disabled={pending} onClick={() => start(() => doCheckIn(shown.ticket!))}>
              {pending ? <Loader2 className="animate-spin" size={20} aria-hidden /> : <CheckCircle2 size={20} aria-hidden />} Check in
            </button>
          )}
          {(shown.state === "awaiting") && <p className="mt-4 flex items-start gap-2 text-sm font-semibold text-burgundy"><ShieldAlert size={18} className="mt-0.5 shrink-0" aria-hidden /> Send this guest to the help desk to confirm payment.</p>}
          <button className="btn btn-ghost btn-sm mt-4" onClick={() => setShown(null)}>Clear</button>
        </section>
      )}

      <section className="mt-8 rounded-3xl border border-line bg-white p-5">
        <h2 className="text-xl font-semibold">No camera? Find a ticket</h2>
        <form onSubmit={search} className="mt-3 flex gap-2" role="search">
          <input value={term} onChange={(e) => setTerm(e.target.value)} className="input" placeholder="Name, ticket ID or order code" aria-label="Search tickets" />
          <button className="btn btn-dark" disabled={searching || term.trim().length < 2}><Search size={18} aria-hidden /><span className="sr-only">Search</span></button>
        </form>
        {results && (
          <ul className="mt-4 divide-y divide-line">
            {results.length === 0 && <li className="py-3 text-sm text-muted">No tickets found.</li>}
            {results.map((r) => (
              <li key={r.id}>
                <button className="flex w-full items-center justify-between gap-3 py-3 text-left hover:bg-lilac/60" onClick={() => handle(String(r.reference))}>
                  <span><b>{r.attendee_name}</b><span className="block text-xs text-muted">{r.activity_name} · {r.reference} · {r.order_reference}</span></span>
                  <span className={`badge ${r.status === "checked_in" ? "badge-checked" : r.status === "valid" && r.order_status === "active" ? "badge-active" : "badge-pending"}`}>{r.order_status !== "active" ? "Unpaid" : r.status.replace("_", " ")}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
