import { q } from "@/lib/db";
import { can, getUser } from "@/lib/auth";
import { toCsv } from "@/lib/csv";
import { audit } from "@/lib/audit";

export const dynamic = "force-dynamic";

export async function GET() {
  const u = await getUser();
  if (!u || !can(u, "newsletter.manage")) return new Response("Not allowed", { status: 403 });
  const r = await q<any>("SELECT * FROM subscribers ORDER BY created_at");
  const fmt = (d: Date | null) => (d ? new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Lagos", dateStyle: "short", timeStyle: "short" }).format(new Date(d)) : "");
  const csv = toCsv(
    ["Email", "Name", "WhatsApp", "Instagram", "Status", "Lists", "Source", "Joined", "Unsubscribed"],
    r.map((x) => [x.email, x.name, x.whatsapp, x.instagram, x.status, x.tags.join(" "), x.source, fmt(x.subscribed_at), fmt(x.unsubscribed_at)])
  );
  await audit({ id: u.id, name: u.name }, "export", "report", "subscribers", { rows: r.length });
  const stamp = new Intl.DateTimeFormat("sv-SE", { timeZone: "Africa/Lagos", dateStyle: "short" }).format(new Date());
  return new Response(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="subscribers-${stamp}.csv"`, "Cache-Control": "no-store" } });
}
