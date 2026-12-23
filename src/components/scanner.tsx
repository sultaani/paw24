"use client";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { Camera, CameraOff, CheckCircle2, Download, Loader2, Search, ShieldAlert, Upload, XCircle, Clock } from "lucide-react";
import { checkInAction, scanLookupAction, searchTicketsAction } from "@/app/admin/actions";
import type { TicketInfo, ScanState } from "@/lib/checkin";
import {
  buildIndex, fetchJson, findLocal, listStats, newKey, searchLocal, store, toTicketInfo, withTimeout,
  type GateList, type GateTicket, type Index, type Issue, type QueueItem,
} from "@/lib/gate-offline";

type Shown = { state: ScanState; ticket?: TicketInfo; justCheckedIn?: boolean; notice?: string };

const tone: Record<string, { bg: string; fg: string; title: string }> = {
  valid: { bg: "bg-[#E9F7EE]", fg: "text-[#14663a]", title: "Valid ticket" },
  checked_in: { bg: "bg-[#FFF1D6]", fg: "text-[#7a4b00]", title: "Already checked in" },
  awaiting: { bg: "bg-[#FBEFF2]", fg: "text-burgundy", title: "Not active: payment not confirmed" },
  cancelled: { bg: "bg-[#FBEFF2]", fg: "text-burgundy", title: "Rejected: order cancelled" },
  revoked: { bg: "bg-[#FBEFF2]", fg: "text-burgundy", title: "Rejected: ticket revoked" },
  invalid: { bg: "bg-[#FBEFF2]", fg: "text-burgundy", title: "Rejected: ticket not recognised" },
};

const fmt = (d: Date | string | null) => (d ? new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Lagos", dateStyle: "medium", timeStyle: "short" }).format(new Date(d)) : "");

const ago = (iso: string) => {
  const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : `${Math.round(m / 60)} h ago`;
};

export function Scanner({ initialToken, stats }: { initialToken?: string; stats: { total: number; done: number } }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number>(0);
  const busyRef = useRef(false);
  const lastRef = useRef({ text: "", at: 0 });
  const jsqrRef = useRef<typeof import("jsqr").default | null>(null);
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

  // ---- offline gate list: lives in the browser, so it keeps working with no signal
  const listRef = useRef<GateList | null>(null);
  const idxRef = useRef<Index>(buildIndex(null));
  const queueRef = useRef<QueueItem[]>([]);
  const [, bump] = useState(0);
  const refresh = () => bump((n) => n + 1);
  const [issues, setIssues] = useState<Issue[]>([]);
  const [mode, setMode] = useState<"offline" | "live">("live");
  const [online, setOnline] = useState(true);
  const [busyNet, setBusyNet] = useState<"" | "list" | "sync">("");
  const [netMsg, setNetMsg] = useState("");
  const syncingRef = useRef(false);
  const modeRef = useRef(mode);
  useEffect(() => { modeRef.current = mode; }, [mode]);
  useEffect(() => { autoRef.current = auto; }, [auto]);

  const useList = () => !!listRef.current && modeRef.current === "offline";

  const setList = (l: GateList | null) => { listRef.current = l; idxRef.current = buildIndex(l); refresh(); };
  const saveAll = () => {
    const okList = listRef.current ? store.saveList(listRef.current) : true;
    const okQ = store.saveQueue(queueRef.current);
    if (!okList || !okQ) setNetMsg("This phone could not save data (storage is full or blocked). Offline scanning may not survive a restart.");
  };

  // Load the QR reader now, while there may be signal, so the camera can start later with none.
  useEffect(() => { import("jsqr").then((m) => { jsqrRef.current = m.default; }).catch(() => {}); }, []);

  useEffect(() => {
    const l = store.list();
    queueRef.current = store.queue();
    setIssues(store.issues());
    setOnline(navigator.onLine);
    if (l) { setList(l); setMode(store.mode() ?? "offline"); } else refresh();
    const on = () => { setOnline(true); void syncNow(); };
    const off = () => setOnline(false);
    window.addEventListener("online", on); window.addEventListener("offline", off);
    if (!l && navigator.onLine) void downloadList(true);
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", off); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Upload waiting check-ins every 15 s; quietly refresh the list every 3 min when nothing is waiting.
  useEffect(() => {
    const a = setInterval(() => { if (queueRef.current.length && navigator.onLine) void syncNow(); }, 15000);
    const b = setInterval(() => { if (!queueRef.current.length && navigator.onLine && listRef.current) void downloadList(true); }, 180000);
    return () => { clearInterval(a); clearInterval(b); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const addIssue = (text: string) => setIssues((cur) => { const n = [...cur, { id: newKey(), text }]; store.saveIssues(n); return n; });
  const dismissIssue = (id: string) => setIssues((cur) => { const n = cur.filter((i) => i.id !== id); store.saveIssues(n); return n; });

  async function downloadList(quiet = false) {
    if (busyNet) return;
    setBusyNet("list"); if (!quiet) setNetMsg("");
    const r = await fetchJson("/api/admin/gate-list", { timeoutMs: 30000 });
    setBusyNet("");
    if (!r) { if (!quiet) setNetMsg("No connection. The list on this phone is unchanged."); return; }
    if (r.status === 401) { if (!quiet) setNetMsg("You are signed out. Sign in again to refresh the list. Scanning on this phone still works."); return; }
    if (r.status !== 200 || !r.body?.tickets) { if (!quiet) setNetMsg("The list could not be downloaded. Try again."); return; }
    const l: GateList = r.body;
    // Check-ins made here but not uploaded yet must stay checked in.
    const idx = buildIndex(l);
    for (const q of queueRef.current) { const t = idx.byId.get(q.id); if (t && t.s === "valid") { t.s = "checked_in"; t.t = q.at; t.b = "This phone"; } }
    setList(l);
    saveAll();
    if (!store.mode()) { setMode("offline"); store.saveMode("offline"); }
    if (!quiet) setNetMsg(`Saved ${listStats(l).total} tickets on this phone. Scanning now works without signal.`);
  }

  async function syncNow() {
    if (syncingRef.current || !queueRef.current.length) return;
    syncingRef.current = true; setBusyNet("sync");
    try {
      const batch = queueRef.current.slice(0, 50);
      const r = await fetchJson("/api/admin/gate-sync", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ items: batch.map((b) => ({ id: b.id, at: b.at, k: b.k })) }), timeoutMs: 30000 });
      if (!r) return;
      if (r.status === 401) { setNetMsg("You are signed out. Your scans are safe on this phone. Sign in again to upload them."); return; }
      if (r.status !== 200 || !Array.isArray(r.body?.results)) return;
      for (const res of r.body.results as any[]) {
        const item = queueRef.current.find((q) => q.k === res.k);
        if (!item || res.result === "error") continue;
        queueRef.current = queueRef.current.filter((q) => q.k !== res.k);
        const t = idxRef.current.byId.get(item.id);
        if (res.result === "already") {
          if (t) { t.s = "checked_in"; t.t = res.at; t.b = res.by ?? null; }
          addIssue(`${item.name} (${item.ref}) was already checked in ${res.at ? fmt(res.at) : ""}${res.by ? ` by ${res.by}` : ""}, before this phone's scan at ${fmt(item.at)}. Two phones admitted the same ticket.`);
        } else if (res.result === "not_active") {
          if (t) t.s = (res.state as ScanState) ?? "invalid";
          addIssue(`${item.name} (${item.ref}) was checked in on this phone, but the ticket is no longer valid (${String(res.state).replace("_", " ")}). Check with the help desk.`);
        } else if (res.result === "invalid") {
          addIssue(`${item.name} (${item.ref}) could not be found on the server. Check with the help desk.`);
        }
      }
      saveAll(); refresh();
      if (!queueRef.current.length) setNetMsg("All check-ins from this phone are uploaded.");
    } finally { syncingRef.current = false; setBusyNet(""); }
  }

  const markLocal = (id: number, by: string | null, at: string) => {
    const t = idxRef.current.byId.get(id);
    if (t) { t.s = "checked_in"; t.t = at; t.b = by; }
  };

  const localCheckIn = useCallback((g: GateTicket) => {
    const at = new Date().toISOString();
    g.s = "checked_in"; g.t = at; g.b = "This phone";
    queueRef.current = [...queueRef.current, { k: newKey(), id: g.id, at, name: g.n, ref: g.r }];
    saveAll(); refresh();
    setShown({ state: "checked_in", ticket: toTicketInfo(g), justCheckedIn: true });
    if (navigator.vibrate) navigator.vibrate(80);
    void syncNow();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const localHandle = useCallback(async (text: string, notice?: string) => {
    const f = await findLocal(idxRef.current, text);
    if (f === "unreadable") { setErr("This browser cannot check codes offline (it needs a secure https page). Use live mode."); return; }
    if (!f) {
      setShown({ state: "invalid", notice: notice ?? "Not on this phone's list. If the guest says they paid, send them to the help desk. If you have signal, refresh the list and scan again." });
      if (navigator.vibrate) navigator.vibrate([60, 40, 60]);
      return;
    }
    if (f.s === "valid" && autoRef.current) { localCheckIn(f); return; }
    setShown({ state: f.s, ticket: toTicketInfo(f), notice });
    if (navigator.vibrate && f.s !== "valid") navigator.vibrate([60, 40, 60]);
  }, [localCheckIn]);

  const doCheckIn = useCallback(async (t: TicketInfo) => {
    if (useList()) {
      const g = idxRef.current.byId.get(t.id);
      if (g) { if (g.s === "valid") localCheckIn(g); else setShown({ state: g.s, ticket: toTicketInfo(g) }); return; }
    }
    let r;
    try { r = await withTimeout(checkInAction(t.id), 8000); }
    catch { setErr("No connection, so this check-in was not saved. Download the ticket list and use the saved list to scan without signal."); return; }
    if (!r.ok) { setErr(r.error || "Check-in failed."); return; }
    if (r.checkedIn) { setCounts((c) => ({ ...c, done: c.done + 1 })); if (r.ticket) markLocal(r.ticket.id, "This phone", new Date().toISOString()); saveAll(); }
    setShown({ state: r.state!, ticket: r.ticket, justCheckedIn: r.checkedIn });
    if (navigator.vibrate) navigator.vibrate(r.checkedIn ? 80 : [60, 40, 60]);
  }, [localCheckIn]); // eslint-disable-line react-hooks/exhaustive-deps

  const handle = useCallback(async (text: string) => {
    setErr(""); setResults(null);
    if (useList()) { await localHandle(text); return; }
    let r;
    try { r = await withTimeout(scanLookupAction(text), 6000); }
    catch {
      if (listRef.current) { await localHandle(text, "No signal: checked against the saved list on this phone."); return; }
      setErr("No connection. Download the ticket list while you have signal so scanning works offline.");
      return;
    }
    if (!r.ok) { setErr(r.error || "Lookup failed."); return; }
    if (r.state === "valid" && r.ticket && autoRef.current) { await doCheckIn(r.ticket); return; }
    setShown({ state: r.state!, ticket: r.ticket });
    if (navigator.vibrate && r.state !== "valid") navigator.vibrate([60, 40, 60]);
  }, [doCheckIn, localHandle]);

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
      const jsQR = jsqrRef.current;
      const code = jsQR ? jsQR(img.data, img.width, img.height, { inversionAttempts: "dontInvert" }) : null;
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
      if (!jsqrRef.current) jsqrRef.current = (await import("jsqr")).default;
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
    if (useList()) {
      setResults(searchLocal(listRef.current, term).map(toTicketInfo));
    } else {
      try { setResults(await withTimeout(searchTicketsAction(term), 8000)); }
      catch {
        if (listRef.current) setResults(searchLocal(listRef.current, term).map(toTicketInfo));
        else setErr("No connection. Download the ticket list first to search offline.");
      }
    }
    setSearching(false);
  }

  const t = shown ? tone[shown.justCheckedIn ? "valid" : shown.state] : null;
  const local = mode === "offline" && !!listRef.current;
  const shownCounts = local ? listStats(listRef.current) : counts;
  const waiting = queueRef.current.length;
  const listAge = listRef.current ? Date.now() - new Date(listRef.current.generatedAt).getTime() : 0;

  return (
    <div className="mx-auto max-w-xl">
      <section className="mb-4 rounded-2xl border border-line bg-white p-4" aria-label="Connection and saved ticket list">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="flex items-center gap-2 text-sm font-semibold"><span className={`h-2.5 w-2.5 rounded-full ${online ? "bg-[#1f9d55]" : "bg-burgundy"}`} aria-hidden /> {online ? "Online" : "No signal"}</p>
          <label className={`flex items-center gap-2 text-sm ${listRef.current ? "" : "opacity-50"}`}>
            <input type="checkbox" className="h-4 w-4 accent-plum" disabled={!listRef.current} checked={local} onChange={(e) => { const m = e.target.checked ? "offline" : "live"; setMode(m); store.saveMode(m); }} />
            Scan with the saved list
          </label>
        </div>
        {listRef.current ? (
          <p className="mt-2 text-sm text-muted">Saved on this phone: {listStats(listRef.current).total} tickets, updated {ago(listRef.current.generatedAt)}{listAge > 3600_000 && <span className="font-semibold text-[#7a4b00]"> (old, refresh when you can)</span>}.</p>
        ) : (
          <p className="mt-2 text-sm font-semibold text-burgundy">No ticket list on this phone yet. Download it while you have signal, so scanning works without it.</p>
        )}
        {waiting > 0 && <p className="mt-1 text-sm font-semibold text-[#7a4b00]">{waiting} check-in{waiting === 1 ? "" : "s"} waiting to upload{online ? "" : ". They upload when the signal returns"}.</p>}
        <div className="mt-3 flex flex-wrap gap-2">
          <button className="btn btn-ghost btn-sm" onClick={() => downloadList()} disabled={!!busyNet || !online}>
            {busyNet === "list" ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <Download size={14} aria-hidden />} {listRef.current ? "Refresh list" : "Download ticket list"}
          </button>
          {waiting > 0 && (
            <button className="btn btn-ghost btn-sm" onClick={() => syncNow()} disabled={!!busyNet || !online}>
              {busyNet === "sync" ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <Upload size={14} aria-hidden />} Upload now
            </button>
          )}
        </div>
        <div aria-live="polite">{netMsg && <p className="mt-2 text-sm text-muted">{netMsg}</p>}</div>
      </section>

      {issues.length > 0 && (
        <section role="alert" className="mb-4 space-y-2 rounded-2xl bg-[#FFF1D6] p-4">
          <p className="text-sm font-semibold text-[#7a4b00]">Please check these</p>
          {issues.map((i) => (
            <div key={i.id} className="flex items-start justify-between gap-3 text-sm text-ink">
              <p>{i.text}</p>
              <button className="btn btn-ghost btn-sm shrink-0" onClick={() => dismissIssue(i.id)}>Dismiss</button>
            </div>
          ))}
        </section>
      )}

      <div className="mb-4 flex items-center justify-between rounded-2xl border border-line bg-white px-5 py-3">
        <p className="text-sm text-muted">Checked in{local ? " (this phone's list)" : ""}</p>
        <p className="font-display text-2xl font-semibold text-deep">{shownCounts.done} <span className="text-base font-normal text-muted">of {shownCounts.total}</span></p>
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
            <p className="font-display text-2xl font-semibold">{shown.justCheckedIn ? "Checked in. Welcome!" : shown.state === "invalid" && shown.notice ? "Rejected: not on this phone's list" : t.title}</p>
          </div>
          {shown.notice && <p className={`mt-3 text-sm font-semibold ${t.fg}`}>{shown.notice}</p>}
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
