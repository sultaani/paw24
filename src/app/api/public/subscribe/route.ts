import { NextResponse } from "next/server";
import { addSubscriber, cleanEmail, validEmail } from "@/lib/newsletter";
import { clientIp, rateLimit } from "@/lib/ratelimit";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const ip = await clientIp();
  if (!(await rateLimit(`subscribe:${ip}`, 8, 3600))) {
    return NextResponse.json({ error: "Too many attempts. Please try again later." }, { status: 429 });
  }
  let b: any;
  try { b = await req.json(); } catch { return NextResponse.json({ error: "Invalid request." }, { status: 400 }); }
  // Hidden field that real people never fill in. Bots do. Pretend it worked.
  if (typeof b?.website === "string" && b.website.trim()) return NextResponse.json({ ok: true });
  const email = cleanEmail(String(b?.email ?? ""));
  if (!validEmail(email)) return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
  const r = await addSubscriber({
    email, name: String(b?.name ?? "").slice(0, 120), source: "website", tags: ["website"], consent_note: "Signed up on the website",
  });
  // Same reply whether or not the address was already known, so the form cannot be used to check who is on the list.
  return NextResponse.json({ ok: true, rejoin: r === "unsubscribed" });
}
