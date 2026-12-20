"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

export type CartLine = { id: number; qty: number };
const KEY = "paw_cart_v1";
const MAX_QTY = 20;

type Ctx = {
  lines: CartLine[];
  ready: boolean;
  count: number;
  qtyOf: (id: number) => number;
  setQty: (id: number, qty: number) => void;
  add: (id: number, qty?: number) => void;
  remove: (id: number) => void;
  clear: () => void;
};
const CartCtx = createContext<Ctx | null>(null);

function read(): CartLine[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((l) => Number.isInteger(l?.id) && Number.isInteger(l?.qty) && l.qty > 0).map((l) => ({ id: l.id, qty: Math.min(l.qty, MAX_QTY) }))
      : [];
  } catch {
    return [];
  }
}

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [lines, setLines] = useState<CartLine[]>([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setLines(read());
    setReady(true);
    const onStorage = (e: StorageEvent) => { if (e.key === KEY) setLines(read()); };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const commit = useCallback((next: CartLine[]) => {
    setLines(next);
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch {}
  }, []);

  const value = useMemo<Ctx>(() => ({
    lines, ready,
    count: lines.reduce((n, l) => n + l.qty, 0),
    qtyOf: (id) => lines.find((l) => l.id === id)?.qty ?? 0,
    setQty: (id, qty) => {
      const q = Math.max(0, Math.min(MAX_QTY, Math.floor(qty)));
      const rest = lines.filter((l) => l.id !== id);
      commit(q > 0 ? [...rest, { id, qty: q }].sort((a, b) => a.id - b.id) : rest);
    },
    add: (id, qty = 1) => {
      const cur = lines.find((l) => l.id === id)?.qty ?? 0;
      const rest = lines.filter((l) => l.id !== id);
      commit([...rest, { id, qty: Math.min(MAX_QTY, cur + qty) }].sort((a, b) => a.id - b.id));
    },
    remove: (id) => commit(lines.filter((l) => l.id !== id)),
    clear: () => commit([]),
  }), [lines, ready, commit]);

  return <CartCtx.Provider value={value}>{children}</CartCtx.Provider>;
}

export function useCart(): Ctx {
  const c = useContext(CartCtx);
  if (!c) throw new Error("useCart must be used inside CartProvider");
  return c;
}
