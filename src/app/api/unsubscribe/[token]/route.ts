import { NextResponse } from "next/server";
import { parseUnsubToken, setSubscription } from "@/lib/newsletter";

export const dynamic = "force-dynamic";

// One-click unsubscribe (RFC 8058). Mail apps POST here when someone taps "Unsubscribe" in the mail header.
export async function POST(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const id = parseUnsubToken((await params).token);
  if (!id) return NextResponse.json({ error: "Invalid link." }, { status: 400 });
  await setSubscription(id, false);
  return NextResponse.json({ ok: true });
}
