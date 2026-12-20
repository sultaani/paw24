"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { Download, MessageCircle, Search } from "lucide-react";
import { formatDateTime, formatNaira } from "@/lib/format";
import { StatusBadge } from "@/components/ui";
import { CopyButton } from "@/components/ui";
import { ReceiptUpload } from "@/components/receipt-upload";

type Result = {
  reference: string; status: "pending" | "active" | "cancelled"; created_at: string; purchaser_name: string; total_kobo: number;
  cancellation_reason: string; receipt_uploaded: boolean;
  items: { name: string; qty: number; line_kobo: number }[];
  attendees: { id: number; name: string; tickets: { reference: string; activity: string; status: string; checked_in_at: string | null; download: string | null }[] }[];
  all_download: string | null;
  pay: { bank_name: string; account_name: string; account_number: string; whatsapp_url: string; pay_url: string } | null;
  contact: { email: string; whatsapp: string; whatsapp_url: string };
};

export function TrackClient() {
  const sp = useSearchParams();
  const [reference, setReference] = useState((sp.get("ref") || "").toUpperCase());
  const [verification, setVerification] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [res, setRes] = useState<Result | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(""); setBusy(true);
    try {
      const r = await fetch("/api/public/orders/track", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reference, verification }) });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) { setError(data.error || "Something went wrong. Please try again."); setRes(null); }
      else setRes(data);
    } catch { setError("We could not reach the server. Check your connection and try again."); }
    setBusy(false);
  }

  return (
    <>
      <form onSubmit={submit} className="panel mt-8 grid gap-4 sm:grid-cols-2" noValidate>
        <div>
          <label className="field-label" htmlFor="ref">Order code</label>
          <input id="ref" className="input uppercase" placeholder="PAW-XXXXXX" autoComplete="off" autoCapitalize="characters" value={reference} onChange={(e) => setReference(e.target.value.toUpperCase())} required />
        </div>
        <div>
          <label className="field-label" htmlFor="ver">Phone number or email</label>
          <input id="ver" className="input" placeholder="The one you registered with" autoComplete="off" value={verification} onChange={(e) => setVerification(e.target.value)} required />
        </div>
        <div className="sm:col-span-2">
          <button className="btn btn-primary w-full sm:w-auto" disabled={busy || !reference.trim() || !verification.trim()}><Search size={17} aria-hidden /> {busy ? "Looking…" : "Find my order"}</button>
          {error && <p className="error-text" role="alert">{error}</p>}
        </div>
      </form>

      {res && (
        <section className="mt-8 space-y-5" aria-live="polite">
          <div className="panel">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-sm text-muted">Order code</p>
                <p className="font-display text-3xl font-semibold text-deep">{res.reference}</p>
                <p className="mt-1 text-sm text-muted">Placed {formatDateTime(res.created_at)} by {res.purchaser_name}</p>
              </div>
              <div className="text-right"><StatusBadge status={res.status} /><p className="mt-2 font-display text-2xl font-semibold">{formatNaira(res.total_kobo)}</p></div>
            </div>

            {res.status === "pending" && res.pay && (
              <div className="mt-5 rounded-2xl bg-[#FFF6E3] p-5">
                <p className="font-semibold text-[#7a4b00]">Waiting for payment confirmation</p>
                <p className="mt-1 text-sm text-[#7a4b00]/90">Transfer {formatNaira(res.total_kobo)} to {res.pay.bank_name}, account {res.pay.account_number} ({res.pay.account_name}) with narration <b>{res.reference}</b>, then send us your receipt. Your tickets appear here once we confirm.</p>
                <div className="mt-4 flex flex-wrap items-start gap-3">
                  <CopyButton value={res.pay.account_number} label="Copy account number" />
                  <a href={res.pay.whatsapp_url} target="_blank" rel="noreferrer" className="btn btn-whatsapp btn-sm"><MessageCircle size={16} aria-hidden /> Send receipt on WhatsApp</a>
                </div>
                <div className="mt-4"><ReceiptUpload reference={res.reference} verification={verification} already={res.receipt_uploaded} /></div>
              </div>
            )}
            {res.status === "cancelled" && (
              <div className="mt-5 rounded-2xl bg-[#FBEFF2] p-5 text-burgundy">
                <p className="font-semibold">This order was cancelled.</p>
                {res.cancellation_reason && <p className="mt-1 text-sm">{res.cancellation_reason}</p>}
                <p className="mt-2 text-sm">Questions? <a className="underline" href={res.contact.whatsapp_url} target="_blank" rel="noreferrer">WhatsApp {res.contact.whatsapp}</a> or email <a className="underline" href={`mailto:${res.contact.email}`}>{res.contact.email}</a>.</p>
              </div>
            )}
            {res.status === "active" && (
              <div className="mt-5 rounded-2xl bg-[#E9F7EE] p-5 text-[#14663a]">
                <p className="font-semibold">Payment confirmed. Your tickets are ready.</p>
                <p className="mt-1 text-sm">Show each QR code at the entrance. Every code works once.</p>
                {res.all_download && res.attendees.reduce((n, a) => n + a.tickets.length, 0) > 1 && (
                  <a href={res.all_download} className="btn btn-primary btn-sm mt-3"><Download size={16} aria-hidden /> Download all tickets (PDF)</a>
                )}
              </div>
            )}
          </div>

          <div className="panel">
            <h2 className="text-2xl font-semibold">Attendees and tickets</h2>
            <ul className="mt-4 divide-y divide-line">
              {res.attendees.map((a) => (
                <li key={a.id} className="py-4">
                  <p className="font-semibold">{a.name}</p>
                  <ul className="mt-2 space-y-2">
                    {a.tickets.map((t) => (
                      <li key={t.reference} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-lilac px-4 py-3">
                        <div>
                          <p className="font-medium">{t.activity}</p>
                          <p className="text-xs text-muted">{t.reference}{t.checked_in_at ? ` · used ${formatDateTime(t.checked_in_at)}` : ""}</p>
                        </div>
                        <div className="flex items-center gap-3">
                          <StatusBadge status={t.status} />
                          {t.download && <a href={t.download} className="btn btn-primary btn-sm"><Download size={15} aria-hidden /> Ticket PDF</a>}
                        </div>
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
            <div className="mt-4 border-t border-line pt-4 text-sm">
              {res.items.map((i) => <p key={i.name} className="flex justify-between py-0.5"><span>{i.name} × {i.qty}</span><span>{formatNaira(i.line_kobo)}</span></p>)}
            </div>
          </div>
          <p className="text-center text-sm text-muted">Need help? <a className="font-semibold text-deep underline" href={res.contact.whatsapp_url} target="_blank" rel="noreferrer">WhatsApp {res.contact.whatsapp}</a> · <Link href="/" className="underline">Back to the event</Link></p>
        </section>
      )}
    </>
  );
}
