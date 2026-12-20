"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Plus, UserRound, X } from "lucide-react";
import { useCart } from "@/components/cart";
import { formatNaira } from "@/lib/format";

type Act = { id: number; name: string; price_kobo: number; status: string; remaining: number | null };
type Attendee = { key: string; name: string };
type Slot = { key: string; activityId: number; n: number };

let seq = 0;
const newKey = () => `a${Date.now().toString(36)}${seq++}`;
const emailOk = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s.trim());
const phoneOk = (s: string) => { const d = s.replace(/\D/g, ""); return d.length >= 7 && d.length <= 15; };

export default function CheckoutPage() {
  const router = useRouter();
  const { lines, ready, clear } = useCart();
  const [acts, setActs] = useState<Act[] | null>(null);
  const [regOpen, setRegOpen] = useState(true);
  const [regMsg, setRegMsg] = useState("");
  const [loadErr, setLoadErr] = useState(false);

  const [purchaser, setPurchaser] = useState({ name: "", email: "", phone: "" });
  const [newsletter, setNewsletter] = useState(false);
  const [attendees, setAttendees] = useState<Attendee[]>([]);
  const [assign, setAssign] = useState<Record<string, string>>({});
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [serverErr, setServerErr] = useState("");
  const inited = useRef(false);
  const idem = useRef<{ hash: string; key: string } | null>(null);

  useEffect(() => {
    fetch("/api/public/activities", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => { setActs(d.activities); setRegOpen(d.registration.open); setRegMsg(d.registration.message); })
      .catch(() => setLoadErr(true));
  }, []);

  const slots: Slot[] = useMemo(() => {
    if (!acts) return [];
    return lines.flatMap((l) => {
      const a = acts.find((x) => x.id === l.id);
      return a ? Array.from({ length: l.qty }, (_, n) => ({ key: `${l.id}-${n}`, activityId: l.id, n })) : [];
    });
  }, [acts, lines]);

  // Start with enough attendee rows for one person per ticket of the most popular activity, and spread tickets across them.
  useEffect(() => {
    if (inited.current || !acts || !ready || slots.length === 0) return;
    inited.current = true;
    const most = Math.max(...lines.map((l) => l.qty));
    const list = Array.from({ length: most }, () => ({ key: newKey(), name: "" }));
    setAttendees(list);
    const map: Record<string, string> = {};
    for (const s of slots) map[s.key] = list[s.n]?.key ?? "";
    setAssign(map);
  }, [acts, ready, slots, lines]);

  const actOf = (id: number) => acts?.find((a) => a.id === id);
  const total = slots.reduce((s, sl) => s + (actOf(sl.activityId)?.price_kobo ?? 0), 0);
  const attName = (a: Attendee, i: number) => a.name.trim() || `Attendee ${i + 1}`;

  // ---- validation
  const errors = useMemo(() => {
    const e: Record<string, string> = {};
    if (purchaser.name.trim().length < 2) e.pname = "Enter your full name";
    if (!phoneOk(purchaser.phone)) e.pphone = "Enter a valid phone number";
    if (!emailOk(purchaser.email)) e.pemail = "Enter a valid email address";
    attendees.forEach((a) => { if (a.name.trim().length < 2) e[`att-${a.key}`] = "Enter this person's full name"; });
    const seen = new Set<string>();
    const used = new Set<string>();
    for (const s of slots) {
      const who = assign[s.key];
      if (!who || !attendees.some((a) => a.key === who)) { e[`slot-${s.key}`] = "Choose who this ticket is for"; continue; }
      const k = `${who}:${s.activityId}`;
      if (seen.has(k)) e[`slot-${s.key}`] = "This person already has a ticket for this activity";
      seen.add(k);
      used.add(who);
    }
    attendees.forEach((a) => { if (!used.has(a.key)) e[`unused-${a.key}`] = "This person has no ticket yet. Assign one or remove them."; });
    return e;
  }, [purchaser, attendees, assign, slots]);
  const valid = Object.keys(errors).length === 0;

  async function submit(ev: React.FormEvent) {
    ev.preventDefault();
    setSubmitted(true);
    setServerErr("");
    if (!valid) {
      document.querySelector<HTMLElement>("[data-invalid='true']")?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    const payload = {
      purchaser: { name: purchaser.name.trim(), email: purchaser.email.trim(), phone: purchaser.phone.trim() },
      attendees: attendees.map((a) => ({ name: a.name.trim() })),
      tickets: slots.map((s) => ({ activityId: s.activityId, attendeeIndex: attendees.findIndex((a) => a.key === assign[s.key]) })),
      newsletter,
    };
    // The same payload always reuses the same key, so a double tap or retry can never create two orders.
    const hash = JSON.stringify(payload);
    if (!idem.current || idem.current.hash !== hash) idem.current = { hash, key: crypto.randomUUID() };
    setBusy(true);
    try {
      const res = await fetch("/api/public/orders", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload, idempotencyKey: idem.current.key }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setServerErr(data.error || "Something went wrong. Please try again."); setBusy(false); return; }
      clear();
      router.push(data.payUrl);
    } catch {
      setServerErr("We could not reach the server. Check your connection and tap Place order again. It will not create a duplicate.");
      setBusy(false);
    }
  }

  if (!ready || (!acts && !loadErr)) return <Wrap><p className="py-24 text-center text-muted">Loading…</p></Wrap>;
  if (loadErr) return <Wrap><p className="py-24 text-center text-burgundy">We could not load checkout. Check your connection and refresh.</p></Wrap>;
  if (slots.length === 0) {
    return (
      <Wrap>
        <div className="mx-auto max-w-md rounded-3xl border border-dashed border-line bg-white px-6 py-14 text-center">
          <h2 className="text-2xl font-semibold">Nothing to check out yet</h2>
          <p className="mt-2 text-muted">Add at least one activity ticket to your cart first.</p>
          <Link href="/#activities" className="btn btn-primary mt-6">Browse activities</Link>
        </div>
      </Wrap>
    );
  }
  if (!regOpen) return <Wrap><p role="alert" className="rounded-2xl border border-burgundy/30 bg-[#FBEFF2] px-5 py-4 font-semibold text-burgundy">{regMsg}</p></Wrap>;

  const show = (k: string) => submitted && errors[k];
  const bad = (k: string) => (show(k) ? { "data-invalid": "true", "aria-invalid": true } : {});

  return (
    <Wrap>
      <form onSubmit={submit} noValidate className="grid gap-8 lg:grid-cols-[1.6fr_1fr]">
        <div className="space-y-8">
          {/* 1. purchaser */}
          <section className="panel">
            <h2 className="text-2xl font-semibold">1. Your details</h2>
            <p className="mt-1 text-sm text-muted">We send your order updates and tickets here.</p>
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="field-label" htmlFor="pname">Full name</label>
                <input id="pname" className={`input ${show("pname") ? "input-error" : ""}`} autoComplete="name" value={purchaser.name} onChange={(e) => setPurchaser({ ...purchaser, name: e.target.value })} {...bad("pname")} />
                {show("pname") && <p className="error-text">{errors.pname}</p>}
              </div>
              <div>
                <label className="field-label" htmlFor="pphone">Phone number</label>
                <input id="pphone" type="tel" inputMode="tel" className={`input ${show("pphone") ? "input-error" : ""}`} autoComplete="tel" placeholder="0801 234 5678" value={purchaser.phone} onChange={(e) => setPurchaser({ ...purchaser, phone: e.target.value })} {...bad("pphone")} />
                {show("pphone") && <p className="error-text">{errors.pphone}</p>}
              </div>
              <div>
                <label className="field-label" htmlFor="pemail">Email address</label>
                <input id="pemail" type="email" inputMode="email" className={`input ${show("pemail") ? "input-error" : ""}`} autoComplete="email" placeholder="you@example.com" value={purchaser.email} onChange={(e) => setPurchaser({ ...purchaser, email: e.target.value })} {...bad("pemail")} />
                {show("pemail") && <p className="error-text">{errors.pemail}</p>}
              </div>
              <label className="flex cursor-pointer items-start gap-3 rounded-2xl bg-lilac/60 px-4 py-3 text-sm sm:col-span-2">
                <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-plum" checked={newsletter} onChange={(e) => setNewsletter(e.target.checked)} />
                <span>Send me updates about future Pleasant Art World events. <span className="text-muted">Optional. You can unsubscribe at any time.</span></span>
              </label>
            </div>
          </section>

          {/* 2. attendees */}
          <section className="panel">
            <h2 className="text-2xl font-semibold">2. Who is attending?</h2>
            <p className="mt-1 text-sm text-muted">Every attendee gets their own ticket and QR code. Booking for yourself? Just add your name.</p>
            <ul className="mt-5 space-y-4">
              {attendees.map((a, i) => (
                <li key={a.key}>
                  <div className="flex items-end gap-2">
                    <div className="flex-1">
                      <label className="field-label" htmlFor={`att-${a.key}`}>Attendee {i + 1}</label>
                      <div className="relative">
                        <UserRound size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted" aria-hidden />
                        <input id={`att-${a.key}`} className={`input pl-11 ${show(`att-${a.key}`) ? "input-error" : ""}`} placeholder="Full name" value={a.name}
                          onChange={(e) => setAttendees(attendees.map((x) => (x.key === a.key ? { ...x, name: e.target.value } : x)))} {...bad(`att-${a.key}`)} />
                      </div>
                    </div>
                    {i === 0 && purchaser.name.trim() && a.name.trim() !== purchaser.name.trim() && (
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAttendees(attendees.map((x) => (x.key === a.key ? { ...x, name: purchaser.name.trim() } : x)))}>That&apos;s me</button>
                    )}
                    {attendees.length > 1 && (
                      <button type="button" className="grid h-12 w-12 shrink-0 place-items-center rounded-full border border-line text-burgundy hover:bg-[#FBEFF2]" aria-label={`Remove attendee ${i + 1}`}
                        onClick={() => { setAttendees(attendees.filter((x) => x.key !== a.key)); setAssign(Object.fromEntries(Object.entries(assign).map(([k, v]) => [k, v === a.key ? "" : v]))); }}>
                        <X size={18} />
                      </button>
                    )}
                  </div>
                  {show(`att-${a.key}`) && <p className="error-text">{errors[`att-${a.key}`]}</p>}
                  {show(`unused-${a.key}`) && <p className="error-text" data-invalid="true">{errors[`unused-${a.key}`]}</p>}
                </li>
              ))}
            </ul>
            {attendees.length < 30 && (
              <button type="button" className="btn btn-ghost btn-sm mt-4" onClick={() => setAttendees([...attendees, { key: newKey(), name: "" }])}><Plus size={16} aria-hidden /> Add another person</button>
            )}
          </section>

          {/* 3. tickets */}
          <section className="panel">
            <h2 className="text-2xl font-semibold">3. Who gets which ticket?</h2>
            <p className="mt-1 text-sm text-muted">Choose the attendee for each ticket in your cart.</p>
            <ul className="mt-5 divide-y divide-line">
              {slots.map((s) => {
                const a = actOf(s.activityId)!;
                return (
                  <li key={s.key} className="grid gap-2 py-4 sm:grid-cols-[1fr_1fr] sm:items-center">
                    <div>
                      <p className="font-semibold">{a.name} <span className="font-normal text-muted">· ticket {s.n + 1}</span></p>
                      <p className="text-sm text-muted">{formatNaira(a.price_kobo)}</p>
                    </div>
                    <div>
                      <label className="sr-only" htmlFor={`slot-${s.key}`}>Attendee for {a.name} ticket {s.n + 1}</label>
                      <select id={`slot-${s.key}`} className={`input ${show(`slot-${s.key}`) ? "input-error" : ""}`} value={assign[s.key] ?? ""} onChange={(e) => setAssign({ ...assign, [s.key]: e.target.value })} {...bad(`slot-${s.key}`)}>
                        <option value="">Choose attendee</option>
                        {attendees.map((x, i) => <option key={x.key} value={x.key}>{attName(x, i)}</option>)}
                      </select>
                      {show(`slot-${s.key}`) && <p className="error-text">{errors[`slot-${s.key}`]}</p>}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        </div>

        {/* review */}
        <aside className="h-fit space-y-4 lg:sticky lg:top-24">
          <div className="panel">
            <h2 className="text-2xl font-semibold">Review</h2>
            <ul className="mt-4 space-y-3 text-sm">
              {attendees.map((a, i) => {
                const mine = slots.filter((s) => assign[s.key] === a.key);
                return (
                  <li key={a.key} className="rounded-2xl bg-lilac px-4 py-3">
                    <p className="font-semibold">{attName(a, i)}</p>
                    <p className="text-muted">{mine.length ? mine.map((s) => actOf(s.activityId)?.name).join(", ") : "No tickets assigned"}</p>
                  </li>
                );
              })}
            </ul>
            <div className="mt-5 flex items-end justify-between border-t border-line pt-4">
              <span className="font-semibold">Total · {slots.length} ticket{slots.length === 1 ? "" : "s"}</span>
              <span className="font-display text-3xl font-semibold text-deep">{formatNaira(total)}</span>
            </div>
            {serverErr && <p role="alert" className="mt-4 rounded-xl bg-[#FBEFF2] px-4 py-3 text-sm font-semibold text-burgundy">{serverErr} {/sold out|spaces left|no longer/i.test(serverErr) && <Link href="/cart" className="underline">Back to cart</Link>}</p>}
            {submitted && !valid && <p role="alert" className="mt-4 text-sm font-semibold text-burgundy">Please fix the highlighted fields above.</p>}
            <button type="submit" disabled={busy} className="btn btn-primary mt-5 w-full">{busy ? "Placing your order…" : "Place order"}</button>
            <p className="mt-3 text-xs text-muted">Next you will get your order code and our bank details. Tickets become valid once we confirm your payment. By continuing you agree to the <Link href="/terms" className="underline">terms</Link>.</p>
          </div>
          <Link href="/cart" className="btn btn-ghost w-full">Edit cart</Link>
        </aside>
      </form>
    </Wrap>
  );
}

function Wrap({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-6xl px-4 pb-8 pt-10 sm:px-6">
      <h1 className="mb-2 text-4xl font-semibold sm:text-5xl">Register your attendees</h1>
      <p className="mb-8 text-muted">Three quick steps, then payment details.</p>
      {children}
    </div>
  );
}
