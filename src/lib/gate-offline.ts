// Phone-side storage and checks for the offline gate scanner. Runs in the browser only.
import type { ScanState, TicketInfo } from "./checkin";

export type GateTicket = { id: number; r: string; h: string; n: string; a: string; o: string; s: ScanState; t: string | null; b: string | null };
export type GateList = { generatedAt: string; tickets: GateTicket[] };
export type QueueItem = { k: string; id: number; at: string; name: string; ref: string };
export type Issue = { id: string; text: string };

const K = { list: "paw_gate_list_v1", queue: "paw_gate_queue_v1", issues: "paw_gate_issues_v1", mode: "paw_gate_mode_v1" };

function read<T>(key: string, fallback: T): T {
  try { const v = localStorage.getItem(key); return v ? (JSON.parse(v) as T) : fallback; } catch { return fallback; }
}
function write(key: string, value: unknown): boolean {
  try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
}

export const store = {
  list: () => read<GateList | null>(K.list, null),
  saveList: (l: GateList) => write(K.list, l),
  queue: () => read<QueueItem[]>(K.queue, []),
  saveQueue: (q: QueueItem[]) => write(K.queue, q),
  issues: () => read<Issue[]>(K.issues, []),
  saveIssues: (i: Issue[]) => write(K.issues, i),
  mode: () => read<"offline" | "live" | null>(K.mode, null),
  saveMode: (m: "offline" | "live") => write(K.mode, m),
};

export const newKey = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

export async function sha256Hex(text: string): Promise<string | null> {
  try {
    if (!globalThis.crypto?.subtle) return null;
    const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
    return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
  } catch { return null; }
}

/** Same rules as the server's parseScan. */
export function parseScanClient(input: string): { token?: string; reference?: string } {
  const s = input.trim();
  if (!s) return {};
  const m = s.match(/\/v\/([A-Za-z0-9_-]{20,64})/);
  if (m) return { token: m[1] };
  if (/^[A-Za-z0-9_-]{32}$/.test(s)) return { token: s };
  const ref = s.toUpperCase().replace(/\s+/g, "");
  if (/^TKT-[A-Z0-9]{4}-?[A-Z0-9]{4}$/.test(ref)) return { reference: ref.replace(/^TKT-([A-Z0-9]{4})-?([A-Z0-9]{4})$/, "TKT-$1-$2") };
  return {};
}

export type Index = { byHash: Map<string, GateTicket>; byRef: Map<string, GateTicket>; byId: Map<number, GateTicket> };
export function buildIndex(list: GateList | null): Index {
  const idx: Index = { byHash: new Map(), byRef: new Map(), byId: new Map() };
  for (const t of list?.tickets ?? []) { idx.byHash.set(t.h, t); idx.byRef.set(t.r, t); idx.byId.set(t.id, t); }
  return idx;
}

export async function findLocal(idx: Index, input: string): Promise<GateTicket | null | "unreadable"> {
  const p = parseScanClient(input);
  if (p.token) {
    const h = await sha256Hex(p.token);
    if (!h) return "unreadable";
    return idx.byHash.get(h) ?? null;
  }
  if (p.reference) return idx.byRef.get(p.reference) ?? null;
  return null;
}

export function searchLocal(list: GateList | null, term: string): GateTicket[] {
  const s = term.trim().toLowerCase();
  if (!list || s.length < 2) return [];
  return list.tickets.filter((t) => t.n.toLowerCase().includes(s) || t.r.toLowerCase().includes(s) || t.o.toLowerCase().includes(s)).slice(0, 25);
}

export function toTicketInfo(t: GateTicket): TicketInfo {
  const status = t.s === "checked_in" ? "checked_in" : t.s === "valid" ? "valid" : t.s === "revoked" ? "revoked" : t.s === "cancelled" ? "cancelled" : "awaiting";
  return {
    id: t.id, reference: t.r, status, order_reference: t.o,
    order_status: t.s === "awaiting" ? "pending" : t.s === "cancelled" ? "cancelled" : "active",
    attendee_name: t.n, activity_name: t.a, checked_in_at: t.t as unknown as Date | null, checked_in_by_name: t.b,
  };
}

export function listStats(list: GateList | null) {
  let total = 0, done = 0;
  for (const t of list?.tickets ?? []) { if (t.s === "valid" || t.s === "checked_in") total++; if (t.s === "checked_in") done++; }
  return { total, done };
}

export async function fetchJson(url: string, init: RequestInit & { timeoutMs?: number } = {}): Promise<{ status: number; body: any } | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), init.timeoutMs ?? 20000);
  try {
    const res = await fetch(url, { ...init, signal: ctrl.signal, cache: "no-store", credentials: "same-origin" });
    const body = await res.json().catch(() => null);
    return { status: res.status, body };
  } catch { return null; } finally { clearTimeout(timer); }
}

export function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("timeout")), ms);
    p.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });
}
