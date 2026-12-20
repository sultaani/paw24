"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Plus, X } from "lucide-react";
import { createWalkInOrderAction } from "@/app/admin/actions";
import { formatNaira } from "@/lib/format";

type Act = { id: number; name: string; price_kobo: number; remaining: number | null };
type Row = { key: number; name: string; acts: number[] };

export function WalkInForm({ acts }: { acts: Act[] }) {
  const router = useRouter();
  const [p, setP] = useState({ name: "", phone: "", email: "" });
  const [rows, setRows] = useState<Row[]>([{ key: 1, name: "", acts: [] }]);
  const [markPaid, setMarkPaid] = useState(true);
  const [method, setMethod] = useState<"cash" | "bank_transfer">("cash");
  const [ref, setRef] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [idem] = useState(() => Math.random().toString(36).slice(2));

  const total = rows.reduce((s, r) => s + r.acts.reduce((x, id) => x + (acts.find((a) => a.id === id)?.price_kobo ?? 0), 0), 0);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    const attendees = rows.map((r) => ({ name: r.name }));
    const tickets = rows.flatMap((r, i) => r.acts.map((id) => ({ activityId: id, attendeeIndex: i })));
    if (!tickets.length) { setMsg({ ok: false, text: "Choose at least one activity." }); return; }
    setBusy(true);
    const r = await createWalkInOrderAction({ purchaser: { name: p.name || rows[0].name, phone: p.phone, email: p.email }, attendees, tickets, markPaid, method, paymentReference: ref });
    setBusy(false);
    if (r.ok && r.orderId) router.push(`/admin/orders/${r.orderId}`);
    else setMsg({ ok: r.ok, text: r.error || r.message || "" });
  }

  return (
    <form onSubmit={submit} className="space-y-6">
      <section className="panel grid gap-4 sm:grid-cols-3">
        <div><label className="field-label" htmlFor="wn">Purchaser name</label><input id="wn" className="input" value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} placeholder="Defaults to first attendee" /></div>
        <div><label className="field-label" htmlFor="wp">Phone</label><input id="wp" className="input" inputMode="tel" value={p.phone} onChange={(e) => setP({ ...p, phone: e.target.value })} required /></div>
        <div><label className="field-label" htmlFor="we">Email (optional)</label><input id="we" type="email" className="input" value={p.email} onChange={(e) => setP({ ...p, email: e.target.value })} /><p className="field-hint">Tickets are emailed if given.</p></div>
      </section>
      <section className="panel space-y-4">
        <h2 className="text-xl font-semibold">Attendees and activities</h2>
        {rows.map((r, i) => (
          <div key={r.key} className="rounded-2xl border border-line p-4">
            <div className="flex items-end gap-2">
              <div className="flex-1"><label className="field-label" htmlFor={`n${r.key}`}>Attendee {i + 1}</label><input id={`n${r.key}`} className="input" value={r.name} onChange={(e) => setRows(rows.map((x) => (x.key === r.key ? { ...x, name: e.target.value } : x)))} required /></div>
              {rows.length > 1 && <button type="button" className="grid h-12 w-12 place-items-center rounded-full border border-line text-burgundy" aria-label="Remove attendee" onClick={() => setRows(rows.filter((x) => x.key !== r.key))}><X size={18} /></button>}
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {acts.map((a) => {
                const on = r.acts.includes(a.id);
                return (
                  <label key={a.id} className={`cursor-pointer rounded-full border px-4 py-2 text-sm font-medium ${on ? "border-plum bg-plum text-white" : "border-line bg-white"}`}>
                    <input type="checkbox" className="sr-only" checked={on} onChange={() => setRows(rows.map((x) => (x.key === r.key ? { ...x, acts: on ? x.acts.filter((id) => id !== a.id) : [...x.acts, a.id] } : x)))} />
                    {a.name} · {formatNaira(a.price_kobo)}
                  </label>
                );
              })}
            </div>
          </div>
        ))}
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setRows([...rows, { key: Math.max(...rows.map((r) => r.key)) + 1, name: "", acts: [] }])}><Plus size={16} aria-hidden /> Add attendee</button>
      </section>
      <section className="panel space-y-4">
        <label className="flex items-center gap-2 font-semibold"><input type="checkbox" className="h-4 w-4" checked={markPaid} onChange={(e) => setMarkPaid(e.target.checked)} /> Payment received now. Activate tickets immediately.</label>
        {markPaid && (
          <div className="grid gap-4 sm:grid-cols-2">
            <div><label className="field-label" htmlFor="wm">Paid by</label><select id="wm" className="input" value={method} onChange={(e) => setMethod(e.target.value as any)}><option value="cash">Cash</option><option value="bank_transfer">Bank transfer</option></select></div>
            <div><label className="field-label" htmlFor="wr">Reference (optional)</label><input id="wr" className="input" value={ref} onChange={(e) => setRef(e.target.value)} /></div>
          </div>
        )}
        <div className="flex items-center justify-between border-t border-line pt-4"><span className="font-semibold">Total</span><span className="font-display text-3xl font-semibold text-deep">{formatNaira(total)}</span></div>
        {msg && <p role={msg.ok ? "status" : "alert"} className={`rounded-xl px-4 py-3 text-sm font-semibold ${msg.ok ? "bg-[#E9F7EE] text-[#14663a]" : "bg-[#FBEFF2] text-burgundy"}`}>{msg.text}</p>}
        <button className="btn btn-primary" disabled={busy}>{busy ? "Creating…" : markPaid ? "Create and activate order" : "Create pending order"}</button>
      </section>
    </form>
  );
}
