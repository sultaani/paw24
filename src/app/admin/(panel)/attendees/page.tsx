import Link from "next/link";
import { Download } from "lucide-react";
import { q } from "@/lib/db";
import { requirePage, can } from "@/lib/auth";
import { getCurrentEvent } from "@/lib/settings";
import { formatDateTime } from "@/lib/format";
import { PageHeader, th, td } from "@/components/admin-layout-bits";
import { StatusBadge } from "@/components/ui";

export const metadata = { title: "Attendees" };

export default async function AttendeesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requirePage("orders.view");
  const sp = await searchParams;
  const ev = await getCurrentEvent();
  const term = (sp.q || "").trim();
  const activity = Number(sp.activity) || null;
  const status = ["awaiting", "valid", "checked_in", "revoked", "cancelled"].includes(sp.status || "") ? sp.status! : "";
  const like = `%${term.replace(/[%_\\]/g, "\\$&")}%`;
  const [rows, acts] = await Promise.all([
    q<any>(
      `SELECT * FROM (
         SELECT at.id AS attendee_id, at.full_name, a.name AS activity, t.id AS ticket_id, t.reference AS ticket_ref, t.status, o.id AS order_id, o.reference AS order_ref,
                o.status AS order_status, t.checked_in_at,
                count(*) FILTER (WHERE o.status <> 'cancelled') OVER (PARTITION BY lower(trim(at.full_name)), t.activity_id) AS same
         FROM tickets t JOIN attendees at ON at.id=t.attendee_id JOIN orders o ON o.id=t.order_id JOIN activities a ON a.id=t.activity_id
         WHERE o.event_id=$1) x
       WHERE ($2::int IS NULL OR 1=1)
       ORDER BY activity, full_name LIMIT 1000`, [ev?.id, null]),
    q<any>("SELECT id, name FROM activities WHERE event_id=$1 ORDER BY display_order", [ev?.id]),
  ]);
  const actId = new Map(acts.map((a: any) => [a.name, a.id]));
  const filtered = rows.filter((r: any) =>
    (!activity || actId.get(r.activity) === activity) && (!status || r.status === status) &&
    (!term || [r.full_name, r.ticket_ref, r.order_ref, r.activity].some((v: string) => v.toLowerCase().includes(term.toLowerCase())))
  );
  const exp = new URLSearchParams({ ...(activity && { activity: String(activity) }) }).toString();

  return (
    <>
      <PageHeader title="Attendees" sub={`${filtered.length} ticket${filtered.length === 1 ? "" : "s"} shown. One row per attendee and activity.`}
        actions={can(user, "reports.view") && <><a className="btn btn-ghost btn-sm" href={`/api/admin/export/attendees?${exp}`}><Download size={15} aria-hidden /> Export attendees</a><a className="btn btn-ghost btn-sm" href="/api/admin/export/checkin-list"><Download size={15} aria-hidden /> Gate list</a></>} />
      <form className="panel mb-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_repeat(2,minmax(0,1fr))_auto]" role="search">
        <input name="q" defaultValue={term} className="input" placeholder="Name, ticket ID, order code" aria-label="Search attendees" />
        <select name="activity" defaultValue={activity ?? ""} className="input" aria-label="Activity"><option value="">Any activity</option>{acts.map((a: any) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
        <select name="status" defaultValue={status} className="input" aria-label="Ticket status"><option value="">Any status</option><option value="awaiting">Awaiting activation</option><option value="valid">Valid</option><option value="checked_in">Checked in</option><option value="revoked">Revoked</option><option value="cancelled">Cancelled</option></select>
        <button className="btn btn-dark">Filter</button>
      </form>
      <div className="overflow-x-auto rounded-3xl border border-line bg-white">
        <table className="w-full min-w-[760px]">
          <thead><tr className="border-b border-line bg-lilac/50"><th className={th}>Attendee</th><th className={th}>Activity</th><th className={th}>Ticket</th><th className={th}>Order</th><th className={th}>Status</th><th className={th}>Checked in</th></tr></thead>
          <tbody>
            {filtered.length === 0 && <tr><td colSpan={6} className="px-4 py-12 text-center text-muted">No attendees match.</td></tr>}
            {filtered.map((r: any) => (
              <tr key={r.ticket_id} className="border-b border-line/60 last:border-0 hover:bg-lilac/40">
                <td className={`${td} font-semibold`}>{r.full_name}{Number(r.same) > 1 && r.order_status !== "cancelled" && <span className="ml-2 badge badge-pending" title="Another active or pending order has this name for the same activity">Possible duplicate</span>}</td>
                <td className={td}>{r.activity}</td>
                <td className={`${td} text-xs`}>{r.ticket_ref}</td>
                <td className={td}><Link href={`/admin/orders/${r.order_id}`} className="font-semibold text-deep underline">{r.order_ref}</Link></td>
                <td className={td}><StatusBadge status={r.status} /></td>
                <td className={`${td} text-xs`}>{r.checked_in_at ? formatDateTime(r.checked_in_at) : "–"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length >= 1000 && <p className="mt-3 text-sm text-muted">Showing the first 1,000 tickets. Use the export for the full list.</p>}
    </>
  );
}
