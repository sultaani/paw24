"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useCart } from "./cart";
import { formatNaira } from "@/lib/format";

/** Floating summary shown once something is in the cart. Prices come from the server, not from the cart itself. */
export function CartBar({ prices }: { prices: Record<number, number> }) {
  const { lines, count, ready } = useCart();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted || !ready || count === 0) return null;
  const total = lines.reduce((s, l) => s + (prices[l.id] ?? 0) * l.qty, 0);
  return (
    <div className="fixed inset-x-0 bottom-0 z-30 px-3 pb-3 sm:px-6" role="region" aria-label="Your cart">
      <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 rounded-full bg-ink px-3 py-2.5 pl-6 text-white shadow-[0_18px_40px_-12px_rgba(33,29,36,.6)]">
        <p className="text-sm">
          <span className="font-semibold">{count} ticket{count === 1 ? "" : "s"}</span>
          <span className="mx-2 text-white/40">|</span>
          <span className="font-display text-lg font-semibold">{formatNaira(total)}</span>
        </p>
        <Link href="/cart" className="btn btn-primary btn-sm">Buy now</Link>
      </div>
    </div>
  );
}
