"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Minus, Plus, Trash2, ShoppingBag } from "lucide-react";
import { useCart } from "@/components/cart";
import { formatNaira } from "@/lib/format";

type Act = { id: number; name: string; price_kobo: number; image_url: string; status: string; remaining: number | null };
type Data = { registration: { open: boolean; message: string }; activities: Act[] };

export default function CartPage() {
  const { lines, ready, setQty, remove } = useCart();
  const [data, setData] = useState<Data | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    fetch("/api/public/activities", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then(setData)
      .catch(() => setFailed(true));
  }, []);

  // Keep the cart honest: drop activities that no longer exist and trim quantities to what is left.
  useEffect(() => {
    if (!data || !ready) return;
    for (const l of lines) {
      const a = data.activities.find((x) => x.id === l.id);
      if (!a) remove(l.id);
      else if (a.remaining != null && l.qty > a.remaining) a.remaining > 0 ? setQty(l.id, a.remaining) : remove(l.id);
    }
  }, [data, ready]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!ready || (!data && !failed)) return <Shell><p className="py-24 text-center text-muted">Loading your cart…</p></Shell>;
  if (failed) return <Shell><p className="py-24 text-center text-burgundy">We could not load the cart. Check your connection and refresh.</p></Shell>;

  const rows = lines.map((l) => ({ line: l, act: data!.activities.find((a) => a.id === l.id) })).filter((r) => r.act) as { line: { id: number; qty: number }; act: Act }[];
  const total = rows.reduce((s, r) => s + r.act.price_kobo * r.line.qty, 0);
  const count = rows.reduce((s, r) => s + r.line.qty, 0);
  const blocked = rows.some((r) => r.act.status !== "available");
  const regClosed = !data!.registration.open;

  if (rows.length === 0) {
    return (
      <Shell>
        <div className="mx-auto max-w-md rounded-3xl border border-dashed border-line bg-white px-6 py-16 text-center">
          <ShoppingBag className="mx-auto text-plum" size={36} aria-hidden />
          <h2 className="mt-4 text-2xl font-semibold">Your cart is empty</h2>
          <p className="mt-2 text-muted">Pick an activity to get started.</p>
          <Link href="/#activities" className="btn btn-primary mt-6">Browse activities</Link>
        </div>
      </Shell>
    );
  }

  return (
    <Shell>
      {regClosed && <p role="alert" className="mb-6 rounded-2xl border border-burgundy/30 bg-[#FBEFF2] px-5 py-4 font-semibold text-burgundy">{data!.registration.message}</p>}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <ul className="space-y-4">
          {rows.map(({ line, act }) => {
            const max = act.remaining == null ? 20 : Math.min(20, act.remaining);
            return (
              <li key={act.id} className="flex gap-4 rounded-3xl border border-line bg-white p-4 sm:p-5">
                <img src={act.image_url || "/slides/fallback.svg"} alt="" className="h-24 w-24 shrink-0 rounded-2xl object-cover sm:h-28 sm:w-28" />
                <div className="flex min-w-0 flex-1 flex-col">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="text-xl font-semibold">{act.name}</h3>
                      <p className="text-sm text-muted">{formatNaira(act.price_kobo)} each</p>
                    </div>
                    <p className="font-display text-xl font-semibold text-deep">{formatNaira(act.price_kobo * line.qty)}</p>
                  </div>
                  {act.status !== "available" && <p className="mt-1 text-sm font-semibold text-burgundy">This activity can no longer be booked. Remove it to continue.</p>}
                  <div className="mt-auto flex items-center justify-between pt-3">
                    <div className="flex items-center gap-1 rounded-full border border-line p-1" role="group" aria-label={`${act.name} quantity`}>
                      <button onClick={() => setQty(act.id, line.qty - 1)} className="grid h-9 w-9 place-items-center rounded-full hover:bg-lilac" aria-label="One fewer"><Minus size={16} /></button>
                      <span className="min-w-8 text-center font-bold" aria-live="polite">{line.qty}</span>
                      <button onClick={() => setQty(act.id, Math.min(max, line.qty + 1))} disabled={line.qty >= max} className="grid h-9 w-9 place-items-center rounded-full hover:bg-lilac disabled:opacity-40" aria-label="One more"><Plus size={16} /></button>
                    </div>
                    <button onClick={() => remove(act.id)} className="inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-sm font-semibold text-burgundy hover:bg-[#FBEFF2]"><Trash2 size={16} aria-hidden /> Remove</button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>

        <aside className="h-fit rounded-3xl border border-line bg-white p-6 lg:sticky lg:top-24">
          <h2 className="text-2xl font-semibold">Order summary</h2>
          <dl className="mt-4 space-y-2 text-[15px]">
            <div className="flex justify-between"><dt className="text-muted">Tickets</dt><dd className="font-semibold">{count}</dd></div>
            <div className="flex justify-between border-t border-line pt-3"><dt className="font-semibold">Total</dt><dd className="font-display text-3xl font-semibold text-deep">{formatNaira(total)}</dd></div>
          </dl>
          <p className="mt-3 text-xs text-muted">The final amount is confirmed by our system when you place your order.</p>
          {blocked || regClosed ? (
            <button disabled className="btn btn-primary mt-5 w-full">Pay now</button>
          ) : (
            <Link href="/checkout" className="btn btn-primary mt-5 w-full">Pay now</Link>
          )}
          <Link href="/#activities" className="btn btn-ghost mt-3 w-full">Continue browsing</Link>
        </aside>
      </div>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-6xl px-4 pb-8 pt-10 sm:px-6">
      <h1 className="mb-8 text-4xl font-semibold sm:text-5xl">Your cart</h1>
      {children}
    </div>
  );
}
