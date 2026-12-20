import { q } from "@/lib/db";
import { can, getUser } from "@/lib/auth";
import { toCsv } from "@/lib/csv";
import { audit } from "@/lib/audit";
import { fromLagosInput } from "@/lib/format";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

const lagos = (d: Date | null) =>
  d ? new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Lagos", dateStyle: "short", timeStyle: "short" }).format(new Date(d)) : "";
const naira = (k: number | null) => (k == null ? "" : (k / 100).toFixed(2));

export async function GET(req: Request, { params }: { params: Promise<{ type: string }> }) {
  const u = await getUser();
  if (!u || !can(u, "reports.view")) return new Response("Not allowed", { status: 403 });
  const { type } = await params;
  const sp = new URL(req.url).searchParams;
  const status = sp.get("status") || "";
  const activity = Number(sp.get("activity")) || null;
  const from = fromLagosInput(sp.get("from") ? `${sp.get("from")}T00:00` : null);
  const to = fromLagosInput(sp.get("to") ? `${sp.get("to")}T23:59:59` : null);

  let headers: string[] = [];
  let rows: unknown[][] = [];

  if (type === "orders") {
    const r = await q<any>(
      `SELECT o.*, (SELECT count(*)::int FROM tickets t WHERE t.order_id=o.id) AS tickets,
              (SELECT string_agg(DISTINCT a.name, ', ') FROM tickets t JOIN activities a ON a.id=t.activity_id WHERE t.order_id=o.id) AS activities,
              v.name AS verified_name
       FROM orders o LEFT JOIN admin_users v ON v.id=o.verified_by
       WHERE ($1='' OR o.status=$1) AND ($2::timestamptz IS NULL OR o.created_at>=$2) AND ($3::timestamptz IS NULL OR o.created_at<=$3)
         AND ($4::int IS NULL OR EXISTS (SELECT 1 FROM tickets t WHERE t.order_id=o.id AND t.activity_id=$4))
       ORDER BY o.created_at DESC`, [status, from, to, activity]);
    headers = ["Order code", "Placed", "Status", "Purchaser", "Phone", "Email", "Tickets", "Activities", "Total (NGN)", "Amount received (NGN)", "Payment reference", "Verified by", "Verified at", "Source", "Notes"];
    rows = r.map((o) => [o.reference, lagos(o.created_at), o.status, o.purchaser_name, o.purchaser_phone, o.purchaser_email, o.tickets, o.activities, naira(o.total_kobo), naira(o.amount_received_kobo), o.payment_reference, o.verified_name, lagos(o.verified_at), o.source, o.payment_notes.replace(/\n/g, " | ")]);
  } else if (type === "attendees" || type === "checkin-list") {
    const r = await q<any>(
      `SELECT at.full_name, a.name AS activity, t.reference AS ticket, t.status AS ticket_status, o.reference AS order_ref, o.status AS order_status,
              o.purchaser_name, o.purchaser_phone, o.purchaser_email, t.checked_in_at
       FROM tickets t JOIN attendees at ON at.id=t.attendee_id JOIN activities a ON a.id=t.activity_id JOIN orders o ON o.id=t.order_id
       WHERE ($1='' OR o.status=$1) AND ($2::int IS NULL OR t.activity_id=$2) AND ($3::timestamptz IS NULL OR o.created_at>=$3) AND ($4::timestamptz IS NULL OR o.created_at<=$4)
         ${type === "checkin-list" ? "AND o.status='active' AND t.status IN ('valid','checked_in')" : ""}
       ORDER BY a.display_order, at.full_name`, [status, activity, from, to]);
    if (type === "checkin-list") {
      headers = ["Activity", "Attendee", "Ticket ID", "Order code", "Checked in", "Checked in at"];
      rows = r.map((x) => [x.activity, x.full_name, x.ticket, x.order_ref, x.ticket_status === "checked_in" ? "Yes" : "", lagos(x.checked_in_at)]);
    } else {
      headers = ["Activity", "Attendee", "Ticket ID", "Ticket status", "Order code", "Order status", "Purchaser", "Purchaser phone", "Purchaser email", "Checked in at"];
      rows = r.map((x) => [x.activity, x.full_name, x.ticket, x.ticket_status, x.order_ref, x.order_status, x.purchaser_name, x.purchaser_phone, x.purchaser_email, lagos(x.checked_in_at)]);
    }
  } else if (type === "checkins") {
    const r = await q<any>(
      `SELECT c.created_at, c.result, at.full_name, a.name AS activity, t.reference, u.name AS staff
       FROM checkins c LEFT JOIN tickets t ON t.id=c.ticket_id LEFT JOIN attendees at ON at.id=t.attendee_id LEFT JOIN activities a ON a.id=t.activity_id LEFT JOIN admin_users u ON u.id=c.staff_id
       WHERE ($1::timestamptz IS NULL OR c.created_at>=$1) AND ($2::timestamptz IS NULL OR c.created_at<=$2) ORDER BY c.created_at`, [from, to]);
    headers = ["Time", "Result", "Attendee", "Activity", "Ticket ID", "Staff"];
    rows = r.map((x) => [lagos(x.created_at), x.result, x.full_name, x.activity, x.reference, x.staff]);
  } else if (type === "sales") {
    const r = await q<any>(
      `SELECT to_char(o.created_at AT TIME ZONE 'Africa/Lagos','YYYY-MM-DD') AS day, a.name AS activity,
              count(*) FILTER (WHERE o.status='active')::int AS sold, count(*) FILTER (WHERE o.status='pending')::int AS pending,
              COALESCE(sum(t.price_kobo) FILTER (WHERE o.status='active'),0)::bigint AS confirmed,
              COALESCE(sum(t.price_kobo) FILTER (WHERE o.status='pending'),0)::bigint AS outstanding
       FROM tickets t JOIN orders o ON o.id=t.order_id JOIN activities a ON a.id=t.activity_id WHERE o.status <> 'cancelled' GROUP BY 1,2 ORDER BY 1,2`);
    headers = ["Date", "Activity", "Tickets confirmed", "Tickets pending", "Confirmed revenue (NGN)", "Outstanding (NGN)"];
    rows = r.map((x) => [x.day, x.activity, x.sold, x.pending, naira(x.confirmed), naira(x.outstanding)]);
  } else {
    return new Response("Unknown report", { status: 404 });
  }
  await audit({ id: u.id, name: u.name }, "export", "report", type, { rows: rows.length });
  const stamp = new Intl.DateTimeFormat("sv-SE", { timeZone: "Africa/Lagos", dateStyle: "short" }).format(new Date());
  return new Response(toCsv(headers, rows), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${type}-${stamp}.csv"`, "Cache-Control": "no-store" },
  });
}
