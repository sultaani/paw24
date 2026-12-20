import { one } from "@/lib/db";
import { can, getUser } from "@/lib/auth";
import { getCurrentEvent, getSettings } from "@/lib/settings";
import { newsletterHtml } from "@/lib/mailer";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await getUser();
  if (!u || !can(u, "newsletter.manage")) return new Response("Not allowed", { status: 403 });
  const n = await one<any>("SELECT * FROM newsletters WHERE id=$1", [Number((await params).id)]);
  if (!n) return new Response("Not found", { status: 404 });
  const [settings, ev] = await Promise.all([getSettings(), getCurrentEvent()]);
  // The logo is attached to real emails by content id; in the browser preview, point it at the public file instead.
  const html = newsletterHtml(n, { id: 0, name: "Friend" }, settings, ev).replace("cid:logo", "/logo.png");
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Content-Security-Policy": "default-src 'none'; img-src * data:; style-src 'unsafe-inline'" } });
}
