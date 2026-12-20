import { Download } from "lucide-react";
import { q } from "@/lib/db";
import { requirePage } from "@/lib/auth";
import { getCurrentEvent } from "@/lib/settings";
import { formatNaira } from "@/lib/format";
import { Card, PageHeader, th, td } from "@/components/admin-layout-bits";

export const metadata = { title: "Reports and exports" };

export default async function ReportsPage() {
  await requirePage("reports.view");
  const ev = await getCurrentEvent();
  const [acts, daily, acc] = await Promise.all([
    q<any>("SELECT id, name FROM activities WHERE event_id=$1 ORDER BY display_order", [ev?.id]),
    q<any>(
      `SELECT to_char(o.created_at AT TIME ZONE 'Africa/Lagos','YYYY-MM-DD') AS day, count(DISTINCT o.id)::int AS orders, count(t.id)::int AS tickets,
              COALESCE(sum(t.price_kobo) FILTER (WHERE o.status='active'),0)::bigint AS confirmed, COALESCE(sum(t.price_kobo) FILTER (WHERE o.status='pending'),0)::bigint AS pending
       FROM orders o JOIN tickets t ON t.order_id=o.id WHERE o.status<>'cancelled' AND o.event_id=$1 GROUP BY 1 ORDER BY 1 DESC LIMIT 30`, [ev?.id]),
    q<any>(
      `SELECT a.name, a.capacity,
              count(t.id) FILTER (WHERE o.status='active')::int AS sold, count(t.id) FILTER (WHERE o.status='pending')::int AS pending, count(t.id) FILTER (WHERE t.status='checked_in')::int AS checked
       FROM activities a LEFT JOIN tickets t ON t.activity_id=a.id LEFT JOIN orders o ON o.id=t.order_id WHERE a.event_id=$1 AND NOT a.is_archived GROUP BY a.id ORDER BY a.display_order`, [ev?.id]),
  ]);
  return (
    <>
      <PageHeader title="Reports and exports" sub="CSV files open in Excel and Google Sheets. Exports contain personal information, so keep them private." />
      <Card title="Download a report" sub="Filters apply to orders, attendees and the gate list.">
        <form className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" id="export-form">
          <select name="status" className="input" aria-label="Order status"><option value="">Any order status</option><option value="pending">Pending</option><option value="active">Active</option><option value="cancelled">Cancelled</option></select>
          <select name="activity" className="input" aria-label="Activity"><option value="">Any activity</option>{acts.map((a: any) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
          <input type="date" name="from" className="input" aria-label="From date" />
          <input type="date" name="to" className="input" aria-label="To date" />
        </form>
        <ExportButtons />
      </Card>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card title="Attendance and capacity">
          <div className="-mx-2 overflow-x-auto"><table className="w-full min-w-[420px]">
            <thead><tr className="border-b border-line"><th className={th}>Activity</th><th className={th}>Sold</th><th className={th}>Pending</th><th className={th}>Spaces left</th><th className={th}>Checked in</th></tr></thead>
            <tbody>{acc.map((a: any) => <tr key={a.name} className="border-b border-line/60 last:border-0"><td className={`${td} font-semibold`}>{a.name}</td><td className={td}>{a.sold}</td><td className={td}>{a.pending}</td><td className={td}>{a.capacity == null ? "No limit" : Math.max(0, a.capacity - a.sold - a.pending)}</td><td className={td}>{a.checked} / {a.sold}</td></tr>)}</tbody>
          </table></div>
        </Card>
        <Card title="Sales by day" sub="Last 30 days with orders, in Lagos time.">
          <div className="-mx-2 overflow-x-auto"><table className="w-full min-w-[420px]">
            <thead><tr className="border-b border-line"><th className={th}>Day</th><th className={th}>Orders</th><th className={th}>Tickets</th><th className={th}>Confirmed</th><th className={th}>Pending</th></tr></thead>
            <tbody>{daily.length === 0 && <tr><td colSpan={5} className="px-4 py-6 text-center text-muted">No orders yet.</td></tr>}{daily.map((d: any) => <tr key={d.day} className="border-b border-line/60 last:border-0"><td className={td}>{d.day}</td><td className={td}>{d.orders}</td><td className={td}>{d.tickets}</td><td className={`${td} font-semibold text-[#14663a]`}>{formatNaira(d.confirmed)}</td><td className={td}>{formatNaira(d.pending)}</td></tr>)}</tbody>
          </table></div>
        </Card>
      </div>
    </>
  );
}

function ExportButtons() {
  const types: [string, string][] = [["orders", "Orders"], ["attendees", "Attendees and contacts"], ["checkin-list", "Gate list (for backup)"], ["checkins", "Check-in log"], ["sales", "Sales by day and activity"]];
  return (
    <>
      <div className="mt-4 flex flex-wrap gap-2">
        {types.map(([t, l]) => (
          <button key={t} type="submit" form="export-form" formAction={`/api/admin/export/${t}`} className="btn btn-ghost btn-sm"><Download size={15} aria-hidden /> {l}</button>
        ))}
      </div>
    </>
  );
}
