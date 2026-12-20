"use client";
import { useState } from "react";
import { Minus, Plus, ShoppingBag } from "lucide-react";
import { useCart } from "./cart";
import { formatNaira } from "@/lib/format";

export type PublicActivity = {
  id: number; name: string; short_description: string; full_description: string; bring_note: string; image_url: string; price_kobo: number;
  status: "available" | "sold_out" | "closed" | "not_started" | "ended"; remaining: number | null; show_remaining: boolean;
};

const LABEL: Record<string, string> = { sold_out: "Sold out", closed: "Registration closed", not_started: "Sales open soon", ended: "Sales ended" };

export function ActivityCard({ a }: { a: PublicActivity }) {
  const { qtyOf, add, setQty, ready } = useCart();
  const [more, setMore] = useState(false);
  const qty = ready ? qtyOf(a.id) : 0;
  const max = a.remaining == null ? 20 : Math.min(20, a.remaining);
  const available = a.status === "available";
  const showDetails = a.full_description && a.full_description !== a.short_description;

  return (
    <article className="stub flex flex-col overflow-hidden rounded-[1.75rem] border border-line bg-white shadow-[0_1px_0_rgba(112,36,119,.04),0_18px_40px_-28px_rgba(112,36,119,.45)]">
      <div className="relative aspect-[16/10] overflow-hidden bg-lilac">
        <img src={a.image_url || "/slides/fallback.svg"} alt="" className="h-full w-full object-cover" loading="lazy"
          onError={(e) => { const el = e.currentTarget; if (!el.src.endsWith("/slides/fallback.svg")) el.src = "/slides/fallback.svg"; }} />
        {!available && <span className="absolute left-4 top-4 rounded-full bg-ink/90 px-3 py-1.5 text-xs font-semibold text-white">{LABEL[a.status]}</span>}
        {available && a.show_remaining && a.remaining != null && a.remaining <= 10 && (
          <span className="absolute left-4 top-4 rounded-full bg-burgundy px-3 py-1.5 text-xs font-semibold text-white">{a.remaining} space{a.remaining === 1 ? "" : "s"} left</span>
        )}
      </div>
      <div className="flex flex-1 flex-col px-6 pb-5 pt-5">
        <h3 className="text-2xl font-semibold text-ink">{a.name}</h3>
        <p className="mt-2 text-[15px] text-muted text-pretty">{a.short_description}</p>
        {(showDetails || a.bring_note) && (
          <>
            <button type="button" onClick={() => setMore((m) => !m)} aria-expanded={more} className="mt-2 self-start text-sm font-semibold text-deep underline decoration-blush decoration-2 underline-offset-4">
              {more ? "Show less" : "More details"}
            </button>
            {more && (
              <div className="mt-2 space-y-2 text-sm text-ink/80">
                {showDetails && <p className="whitespace-pre-line">{a.full_description}</p>}
                {a.bring_note && <p><span className="font-semibold">What to bring: </span>{a.bring_note}</p>}
              </div>
            )}
          </>
        )}
      </div>
      <div className="stub-perf" aria-hidden />
      <div className="flex items-center justify-between gap-3 px-6 pb-6 pt-5">
        <div className="min-w-0">
          <p className="font-display text-2xl font-semibold text-deep">{formatNaira(a.price_kobo)}</p>
          <p className="text-xs text-muted">per person</p>
        </div>
        {!available ? (
          <span className="rounded-full bg-lilac px-4 py-2.5 text-sm font-semibold text-muted">{LABEL[a.status]}</span>
        ) : qty === 0 ? (
          <button onClick={() => add(a.id)} className="btn btn-primary" aria-label={`Add ${a.name} to cart`}>
            <ShoppingBag size={17} aria-hidden /> Add to cart
          </button>
        ) : (
          <div className="flex items-center shrink-0 gap-0.5 rounded-full border border-plum/40 bg-lilac p-0.5" role="group" aria-label={`${a.name} quantity`}>
            <button onClick={() => setQty(a.id, qty - 1)} className="grid h-8 w-8 place-items-center rounded-full bg-white text-deep hover:bg-blush" aria-label={`Remove one ${a.name} ticket`}><Minus size={14} /></button>
            <span className="min-w-6 text-center text-base font-bold text-deep" aria-live="polite">{qty}</span>
            <button onClick={() => setQty(a.id, Math.min(max, qty + 1))} disabled={qty >= max} className="grid h-8 w-8 place-items-center rounded-full bg-plum text-white hover:bg-deep disabled:opacity-40" aria-label={`Add another ${a.name} ticket`}><Plus size={14} /></button>
          </div>
        )}
      </div>
    </article>
  );
}
