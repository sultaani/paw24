import { NextResponse } from "next/server";
import { q } from "@/lib/db";
import { can, getUser } from "@/lib/auth";
import { stateOf } from "@/lib/checkin";

export const dynamic = "force-dynamic";

/** Everything a phone needs to check guests in with no signal. Contains token hashes, never the QR tokens themselves. */
export async function GET() {
  const u = await getUser();
  if (!u) return NextResponse.json({ error: "Signed out" }, { status: 401 });
  if (!can(u, "scanner.use")) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const rows = await q<any>(
    `SELECT t.id, t.reference AS r, t.token_hash AS h, at.full_name AS n, a.name AS a, o.reference AS o,
            t.status, o.status AS order_status, t.checked_in_at AS t, u.name AS b
     FROM tickets t JOIN orders o ON o.id=t.order_id JOIN attendees at ON at.id=t.attendee_id JOIN activities a ON a.id=t.activity_id
     LEFT JOIN admin_users u ON u.id=t.checked_in_by
     ORDER BY t.id`
  );
  const tickets = rows.map((x) => ({
    id: x.id, r: x.r, h: x.h, n: x.n, a: x.a, o: x.o,
    s: stateOf({ status: x.status, order_status: x.order_status }),
    t: x.t ? new Date(x.t).toISOString() : null, b: x.b ?? null,
  }));
  return NextResponse.json({ generatedAt: new Date().toISOString(), tickets }, { headers: { "Cache-Control": "no-store" } });
}
