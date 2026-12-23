import { NextResponse } from "next/server";
import { can, getUser } from "@/lib/auth";
import { checkInTicket } from "@/lib/checkin";
import { audit } from "@/lib/audit";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

type Item = { id: number; at: string; k: string };

/** Receives check-ins that were made while the phone had no signal. Each is applied exactly once; clashes are reported back, never hidden. */
export async function POST(req: Request) {
  const u = await getUser();
  if (!u) return NextResponse.json({ error: "Signed out" }, { status: 401 });
  if (!can(u, "scanner.use")) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  let body: { items?: Item[] };
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Invalid request" }, { status: 400 }); }
  const items = (Array.isArray(body.items) ? body.items : []).slice(0, 200);
  const results: any[] = [];
  for (const it of items) {
    const id = Number(it?.id);
    if (!Number.isInteger(id)) { results.push({ k: it?.k, result: "invalid" }); continue; }
    try {
      const r = await checkInTicket(id, u.id, { at: String(it.at ?? ""), note: "Checked in offline" });
      if (r.ok) results.push({ k: it.k, id, result: "ok" });
      else if (r.state === "checked_in") results.push({ k: it.k, id, result: "already", at: r.ticket.checked_in_at, by: r.ticket.checked_in_by_name });
      else results.push({ k: it.k, id, result: "not_active", state: r.state });
    } catch (e: any) {
      results.push({ k: it.k, id, result: e?.status === 404 ? "invalid" : "error" });
    }
  }
  const ok = results.filter((r) => r.result === "ok").length;
  if (items.length) await audit({ id: u.id, name: u.name }, "offline_checkins", "ticket", "", { sent: items.length, ok });
  return NextResponse.json({ results });
}
