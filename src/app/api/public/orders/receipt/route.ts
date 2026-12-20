import { after, NextResponse } from "next/server";
import sharp from "sharp";
import { one, q } from "@/lib/db";
import { getOrderByRef, verificationMatches } from "@/lib/orders";
import { clientIp, rateLimit } from "@/lib/ratelimit";
import { paySig, verifySig } from "@/lib/tickets";
import { emailReceiptUploaded } from "@/lib/mailer";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

const MAX = 4 * 1024 * 1024;

export async function POST(req: Request) {
  const ip = await clientIp();
  if (!(await rateLimit(`receipt:${ip}`, 10, 900))) return NextResponse.json({ error: "Too many uploads. Please wait a few minutes." }, { status: 429 });
  const form = await req.formData().catch(() => null);
  if (!form) return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  const reference = String(form.get("reference") || "").trim().toUpperCase();
  const key = String(form.get("k") || "");
  const verification = String(form.get("verification") || "");
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return NextResponse.json({ error: "Choose your receipt image or PDF." }, { status: 400 });
  if (file.size > MAX) return NextResponse.json({ error: "That file is too large. The limit is 4 MB." }, { status: 400 });

  const order = await getOrderByRef(reference);
  const authorised = order && (verifySig(paySig(reference), key) || (verification && verificationMatches(order, verification)));
  if (!order || !authorised) return NextResponse.json({ error: "We could not match this order." }, { status: 403 });
  if (order.status !== "pending") return NextResponse.json({ error: "This order no longer needs a receipt." }, { status: 409 });

  const buf = Buffer.from(await file.arrayBuffer());
  let data: Buffer;
  let mime: string;
  if (buf.subarray(0, 4).toString("latin1") === "%PDF") {
    data = buf; mime = "application/pdf";
  } else {
    try {
      data = await sharp(buf).rotate().resize({ width: 1600, withoutEnlargement: true }).jpeg({ quality: 82 }).toBuffer();
      mime = "image/jpeg";
    } catch {
      return NextResponse.json({ error: "Upload a photo, screenshot or PDF of your receipt." }, { status: 400 });
    }
  }
  const m = await one<{ id: string }>("INSERT INTO media (kind, mime, data) VALUES ('receipt',$1,$2) RETURNING id", [mime, data]);
  await q("UPDATE orders SET receipt_media_id=$2, receipt_uploaded_at=now(), updated_at=now() WHERE id=$1", [order.id, m!.id]);
  after(async () => { await emailReceiptUploaded(order.id).catch(() => {}); });
  return NextResponse.json({ ok: true });
}
