import { NextResponse } from "next/server";
import { lookupForCustomer } from "@/lib/orders";
import { clientIp, rateLimit } from "@/lib/ratelimit";
import { orderPdfPath, paySig, ticketPdfPath } from "@/lib/tickets";
import { getSettings } from "@/lib/settings";
import { whatsappLink, fillTemplate, formatNaira } from "@/lib/format";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const ip = await clientIp();
  let body: any;
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Invalid request." }, { status: 400 }); }
  const reference = String(body?.reference || "").trim().toUpperCase().slice(0, 30);
  const verification = String(body?.verification || "").trim().slice(0, 120);
  if (!reference || !verification) return NextResponse.json({ error: "Enter your order code and the phone number or email you used." }, { status: 400 });

  if (!(await rateLimit(`track:ip:${ip}`, 60, 600)) || !(await rateLimit(`track:ref:${reference}`, 10, 900))) {
    return NextResponse.json({ error: "Too many attempts. Please wait a few minutes and try again." }, { status: 429 });
  }
  const o = await lookupForCustomer(reference, verification);
  // Same message whether the code or the verification detail is wrong, so codes cannot be probed.
  if (!o) return NextResponse.json({ error: "We could not find an order matching those details. Check the code and the phone number or email you registered with." }, { status: 404 });

  const settings = await getSettings();
  const active = o.status === "active";
  const msg = fillTemplate(settings.whatsapp_message || "", { ref: o.reference, amount: formatNaira(o.total_kobo), name: o.purchaser_name });
  return NextResponse.json({
    reference: o.reference,
    status: o.status,
    created_at: o.created_at,
    purchaser_name: o.purchaser_name,
    total_kobo: o.total_kobo,
    cancellation_reason: o.status === "cancelled" ? o.cancellation_reason : "",
    receipt_uploaded: !!o.receipt_media_id,
    items: o.items,
    attendees: o.attendees.map((a) => ({
      id: a.id,
      name: a.full_name,
      tickets: o.tickets
        .filter((t) => t.attendee_id === a.id)
        .map((t) => ({
          reference: t.reference, activity: t.activity_name, status: t.status, checked_in_at: t.checked_in_at,
          download: active && (t.status === "valid" || t.status === "checked_in") ? ticketPdfPath(t.uid) : null,
        })),
    })),
    all_download: active ? orderPdfPath(o.reference) : null,
    pay: o.status === "pending"
      ? {
          bank_name: settings.bank_name, account_name: settings.account_name, account_number: settings.account_number,
          whatsapp_url: whatsappLink(settings.whatsapp_number || "", msg), pay_url: `/pay/${o.reference}?k=${paySig(o.reference)}`,
        }
      : null,
    contact: { email: settings.contact_email, whatsapp: settings.whatsapp_number, whatsapp_url: whatsappLink(settings.whatsapp_number || "", `Hello, I need help with order ${o.reference}.`) },
  });
}
