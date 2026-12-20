import Link from "next/link";
import { Plus } from "lucide-react";
import { q } from "@/lib/db";
import { can, requirePage } from "@/lib/auth";
import { getCurrentEvent } from "@/lib/settings";
import { fromLagosInput, formatDateTime, formatNaira } from "@/lib/format";
import { PageHeader, th, td } from "@/components/admin-layout-bits";
import { StatusBadge } from "@/components/ui";

export const metadata = { title: "Orders" };
const PAGE = 40;

export default async function OrdersPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requirePage("orders.view");
  const sp = await searchParams;
  const ev = await getCurrentEvent();
  const term = (sp.q || "").trim();
  const status = ["pending", "active", "cancelled"].includes(sp.status || "") ? sp.status! : "";
  const activity = Number(sp.activity) || null;
  const from = fromLagosInput(sp.from ? `${sp.from}T00:00` : null);
  const to = fromLagosInput(sp.to ? `${sp.to}T23:59:59` : null);
  const page = Math.max(1, Number(sp.page) || 1);
  const like = `%${term.replace(/[%_\\]/g, "\\$&")}%`;

  const where = `o.event_id=$1 AND ($2='' OR o.status=$2) AND ($3::timestamptz IS NULL OR o.created_at>=$3) AND ($4::timestamptz IS NULL OR o.created_at<=$4)
    AND ($5::int IS NULL OR EXISTS (SELECT 1 FROM tickets t WHERE t.order_id=o.id AND t.activity_id=$5))
    AND ($6='' OR o.reference ILIKE $7 OR o.purchaser_name ILIKE $7 OR o.purchaser_phone ILIKE $7 OR o.purchaser_email ILIKE $7)`;
  const params = [ev?.id, status, from, to, activity, term, like];
  const [rows, count, acts] = await Promise.all([
    q<any>(`SELECT o.*, (SELECT count(*)::int FROM tickets t WHERE t.order_id=o.id) AS tickets FROM orders o WHERE ${where} ORDER BY o.created_at DESC LIMIT ${PAGE} OFFSET ${(page - 1) * PAGE}`, params),
    q<{ n: number }>(`SELECT count(*)::int n FROM orders o WHERE ${where}`, params),
    q<any>("SELECT id, name FROM activities WHERE event_id=$1 ORDER BY display_order", [ev?.id]),
  ]);
  const total = count[0].n;
  const pages = Math.max(1, Math.ceil(total / PAGE));
  const qs = (p: number) => new URLSearchParams({ ...(term && { q: term }), ...(status && { status }), ...(activity && { activity: String(activity) }), ...(sp.from && { from: sp.from }), ...(sp.to && { to: sp.to }), page: String(p) }).toString();

  return (
    <>
      <PageHeader title="Orders" sub={`${total} order${total === 1 ? "" : "s"} match`} actions={can(user, "orders.create") && <Link href="/admin/orders/new" className="btn btn-primary btn-sm"><Plus size={16} aria-hidden /> Walk-in order</Link>} />
      <form className="panel mb-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_repeat(4,minmax(0,1fr))_auto]" role="search">
        <input name="q" defaultValue={term} className="input" placeholder="Order code, name, phone or email" aria-label="Search orders" />
        <select name="status" defaultValue={status} className="input" aria-label="Status"><option value="">Any status</option><option value="pending">Pending</option><option value="active">Active</option><option value="cancelled">Cancelled</option></select>
        <select name="activity" defaultValue={activity ?? ""} className="input" aria-label="Activity"><option value="">Any activity</option>{acts.map((a: any) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
        <input type="date" name="from" defaultValue={sp.from} className="input" aria-label="From date" />
        <input type="date" name="to" defaultValue={sp.to} className="input" aria-label="To date" />
        <button className="btn btn-dark">Filter</button>
      </form>

      <div className="overflow-x-auto rounded-3xl border border-line bg-white">
        <table className="w-full min-w-[760px]">
          <thead><tr className="border-b border-line bg-lilac/50"><th className={th}>Order</th><th className={th}>Placed</th><th className={th}>Purchaser</th><th className={th}>Tickets</th><th className={th}>Total</th><th className={th}>Status</th></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={6} className="px-4 py-12 text-center text-muted">No orders match these filters.</td></tr>}
            {rows.map((o: any) => (
              <tr key={o.id} className="border-b border-line/60 last:border-0 hover:bg-lilac/40">
                <td className={td}><Link href={`/admin/orders/${o.id}`} className="font-semibold text-deep underline decoration-blush decoration-2 underline-offset-4">{o.reference}</Link>{o.source === "admin" && <span className="ml-2 badge badge-neutral">Walk-in</span>}</td>
                <td className={td}>{formatDateTime(o.created_at)}</td>
                <td className={td}>{o.purchaser_name}<div className="text-xs text-muted">{o.purchaser_phone}</div></td>
                <td className={td}>{o.tickets}</td>
                <td className={`${td} font-semibold`}>{formatNaira(o.total_kobo)}</td>
                <td className={td}><StatusBadge status={o.status} />{o.status === "pending" && o.receipt_media_id && <div className="mt-1 text-xs text-[#14663a]">Receipt uploaded</div>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {pages > 1 && (
        <nav className="mt-5 flex items-center justify-between text-sm" aria-label="Pagination">
          {page > 1 ? <Link className="btn btn-ghost btn-sm" href={`?${qs(page - 1)}`}>Previous</Link> : <span />}
          <span className="text-muted">Page {page} of {pages}</span>
          {page < pages ? <Link className="btn btn-ghost btn-sm" href={`?${qs(page + 1)}`}>Next</Link> : <span />}
        </nav>
      )}
    </>
  );
}
