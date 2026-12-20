import { NextResponse } from "next/server";
import { getOrderByRef } from "@/lib/orders";
import { getCurrentEvent, getSettings } from "@/lib/settings";
import { buildTicketsPdf } from "@/lib/pdf";
import { siteUrl } from "@/lib/crypto";
import { orderDownloadSig, verifySig } from "@/lib/tickets";
import { clientIp, rateLimit } from "@/lib/ratelimit";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function GET(req: Request, { params }: { params: Promise<{ ref: string }> }) {
  const { ref } = await params;
  const url = new URL(req.url);
  const reference = ref.toUpperCase();
  if (!verifySig(orderDownloadSig(reference), url.searchParams.get("sig"))) return new NextResponse("Not found", { status: 404 });
  if (!(await rateLimit(`pdf:${await clientIp()}`, 60, 300))) return new NextResponse("Too many requests", { status: 429 });
  const o = await getOrderByRef(reference);
  if (!o || o.status !== "active") return new NextResponse("This order is not active.", { status: 403 });
  const live = o.tickets.filter((t) => t.status === "valid" || t.status === "checked_in");
  if (!live.length) return new NextResponse("No active tickets.", { status: 403 });
  const [ev, settings] = await Promise.all([getCurrentEvent(), getSettings()]);
  const pdf = await buildTicketsPdf(
    live.map((t) => ({ uid: t.uid, reference: t.reference, order_reference: o.reference, attendee_name: t.attendee_name, activity_name: t.activity_name })),
    ev!, settings, siteUrl(url.origin)
  );
  return new NextResponse(Buffer.from(pdf), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="Tickets-${o.reference}.pdf"`, "Cache-Control": "private, no-store" },
  });
}
