import { NextResponse } from "next/server";
import { q } from "@/lib/db";
import { getCurrentEvent, getSettings } from "@/lib/settings";
import { buildTicketsPdf } from "@/lib/pdf";
import { siteUrl } from "@/lib/crypto";
import { ticketDownloadSig, verifySig } from "@/lib/tickets";
import { clientIp, rateLimit } from "@/lib/ratelimit";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function GET(req: Request, { params }: { params: Promise<{ uid: string }> }) {
  const { uid } = await params;
  const url = new URL(req.url);
  if (!/^[0-9a-f-]{36}$/.test(uid) || !verifySig(ticketDownloadSig(uid), url.searchParams.get("sig"))) {
    return new NextResponse("Not found", { status: 404 });
  }
  if (!(await rateLimit(`pdf:${await clientIp()}`, 60, 300))) return new NextResponse("Too many requests", { status: 429 });
  const rows = await q<any>(
    `SELECT t.uid, t.reference, t.status, o.status AS order_status, o.reference AS order_reference, at.full_name AS attendee_name, a.name AS activity_name
     FROM tickets t JOIN orders o ON o.id=t.order_id JOIN attendees at ON at.id=t.attendee_id JOIN activities a ON a.id=t.activity_id WHERE t.uid=$1`,
    [uid]
  );
  const t = rows[0];
  if (!t) return new NextResponse("Not found", { status: 404 });
  if (t.order_status !== "active" || !["valid", "checked_in"].includes(t.status)) {
    return new NextResponse("This ticket is not active.", { status: 403 });
  }
  const [ev, settings] = await Promise.all([getCurrentEvent(), getSettings()]);
  const pdf = await buildTicketsPdf([t], ev!, settings, siteUrl(url.origin));
  return new NextResponse(Buffer.from(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="Ticket-${t.reference}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
