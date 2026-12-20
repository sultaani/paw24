import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { q, one } from "@/lib/db";
import { requirePage } from "@/lib/auth";
import { getCurrentEvent, registrationState } from "@/lib/settings";
import { formatDateTime, formatNaira, formatEventDate } from "@/lib/format";
import { PageHeader, Card, Stat, th, td } from "@/components/admin-layout-bits";
import { StatusBadge } from "@/components/ui";

export const metadata = { title: "Dashboard" };

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ denied?: string }> }) {
  await requirePage("dashboard.view");
  const { denied } = await searchParams;
  const ev = await getCurrentEvent();
  if (!ev) return <PageHeader title="Dashboard" sub="No event is configured yet." />;

  const [byStatus, acts, people, checkins, failedMail, pending] = await Promise.all([
    q<{ status: string; n: number; v: number }>("SELECT status, count(*)::int n, COALESCE(sum(total_kobo),0)::bigint v FROM orders WHERE event_id=$1 GROUP BY status", [ev.id]),
    q<any>(
      `SELECT a.id, a.name, a.capacity, a.price_kobo,
              count(t.id) FILTER (WHERE o.status='active')::int AS sold, count(t.id) FILTER (WHERE o.status='pending')::int AS pending,
              count(t.id) FILTER (WHERE t.status='checked_in')::int AS checked
       FROM activities a LEFT JOIN tickets t ON t.activity_id=a.id LEFT JOIN orders o ON o.id=t.order_id
       WHERE a.event_id=$1 AND NOT a.is_archived GROUP BY a.id ORDER BY a.display_order, a.id`, [ev.id]),
    one<{ n: number }>("SELECT count(DISTINCT at.id)::int n FROM attendees at JOIN orders o ON o.id=at.order_id WHERE o.event_id=$1 AND o.status<>'cancelled'", [ev.id]),
    one<{ total: number; done: number }>("SELECT count(*) FILTER (WHERE t.status IN ('valid','checked_in'))::int total, count(*) FILTER (WHERE t.status='checked_in')::int done FROM tickets t JOIN orders o ON o.id=t.order_id WHERE o.status='active' AND o.event_id=$1", [ev.id]),
    one<{ n: number }>("SELECT count(*)::int n FROM email_log WHERE status='failed' AND created_at > now() - interval '3 days'"),
    q<any>("SELECT id, reference, purchaser_name, total_kobo, created_at, receipt_media_id FROM orders WHERE event_id=$1 AND status='pending' ORDER BY created_at DESC LIMIT 8", [ev.id]),
  ]);
  const st = (s: string) => byStatus.find((x) => x.status === s) ?? { n: 0, v: 0 };
  const totalOrders = byStatus.reduce((s, x) => s + x.n, 0);
  const orderValue = st("active").v + st("pending").v;
  const tickets = acts.reduce((s: number, a: any) => s + a.sold, 0);
  const reg = registrationState(ev);

  return (
    <>
      <PageHeader title="Dashboard" sub={`${ev.name}${ev.edition ? `: ${ev.edition}` : ""} · ${formatEventDate(ev.event_date)}`} />
      {denied && <p role="alert" className="mb-4 rounded-xl bg-[#FBEFF2] px-4 py-3 text-sm font-semibold text-burgundy">You do not have access to that page.</p>}
      {(failedMail?.n ?? 0) > 0 && (
        <Link href="/admin/emails" className="mb-4 flex items-center gap-3 rounded-2xl border border-burgundy/30 bg-[#FBEFF2] px-5 py-4 text-sm font-semibold text-burgundy">
          <AlertTriangle size={18} aria-hidden /> {failedMail!.n} email{failedMail!.n === 1 ? "" : "s"} failed to send in the last 3 days. Review and resend.
        </Link>
      )}
      <div className={`mb-6 rounded-2xl border px-5 py-3 text-sm ${reg.open ? "border-[#bfe5cc] bg-[#E9F7EE] text-[#14663a]" : "border-burgundy/30 bg-[#FBEFF2] text-burgundy"}`}>
        {reg.open ? <>Registration is <b>open</b>{ev.registration_closes_at ? <> until <b>{formatDateTime(ev.registration_closes_at)}</b></> : null}.</> : <>Registration is <b>closed</b> ({reg.reason === "disabled" ? "switched off" : reg.reason === "not_yet" ? "not open yet" : "deadline passed"}).</>}{" "}
        <Link href="/admin/content#registration" className="font-semibold underline">Change</Link>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Stat label="Total orders" value={totalOrders} sub={`${st("cancelled").n} cancelled`} />
        <Stat label="Pending orders" value={st("pending").n} sub="Awaiting payment check" tone={st("pending").n ? "warn" : "default"} />
        <Stat label="Active orders" value={st("active").n} tone="good" />
        <Stat label="Attendees registered" value={people?.n ?? 0} />
        <Stat label="Order value" value={formatNaira(orderValue)} sub="Active and pending, not cancelled" />
        <Stat label="Confirmed revenue" value={formatNaira(st("active").v)} sub="Payments verified" tone="good" />
        <Stat label="Outstanding pending" value={formatNaira(st("pending").v)} sub="Not counted as revenue" tone="warn" />
        <Stat label="Checked in" value={`${checkins?.done ?? 0} / ${checkins?.total ?? 0}`} sub={`${tickets} tickets sold`} />
      </div>

      <div className="mt-8 grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <Card title="Tickets by activity">
          <div className="-mx-2 overflow-x-auto">
            <table className="w-full min-w-[520px]">
              <thead><tr className="border-b border-line"><th className={th}>Activity</th><th className={th}>Sold</th><th className={th}>Pending</th><th className={th}>Capacity</th><th className={th}>Left</th><th className={th}>In</th></tr></thead>
              <tbody>
                {acts.map((a: any) => {
                  const left = a.capacity == null ? null : Math.max(0, a.capacity - a.sold - a.pending);
                  return (
                    <tr key={a.id} className="border-b border-line/60 last:border-0">
                      <td className={`${td} font-semibold`}>{a.name}<div className="text-xs font-normal text-muted">{formatNaira(a.price_kobo)}</div></td>
                      <td className={td}>{a.sold}</td><td className={td}>{a.pending}</td>
                      <td className={td}>{a.capacity ?? "No limit"}</td>
                      <td className={`${td} ${left === 0 ? "font-semibold text-burgundy" : ""}`}>{left ?? "–"}</td>
                      <td className={td}>{a.checked}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
        <Card title="Waiting for verification" sub="Newest pending orders">
          {pending.length === 0 ? <p className="text-sm text-muted">Nothing waiting. Nice.</p> : (
            <ul className="divide-y divide-line">
              {pending.map((o: any) => (
                <li key={o.id}>
                  <Link href={`/admin/orders/${o.id}`} className="flex items-center justify-between gap-3 py-3 hover:bg-lilac/60">
                    <span><b>{o.reference}</b><span className="block text-xs text-muted">{o.purchaser_name} · {formatDateTime(o.created_at)}</span></span>
                    <span className="text-right text-sm font-semibold">{formatNaira(o.total_kobo)}{o.receipt_media_id && <span className="block text-xs font-normal text-[#14663a]">Receipt uploaded</span>}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <Link href="/admin/orders?status=pending" className="btn btn-ghost btn-sm mt-3">All pending orders</Link>
        </Card>
      </div>
    </>
  );
}
