import Link from "next/link";
import { q } from "@/lib/db";
import { requirePage } from "@/lib/auth";
import { formatDateTime } from "@/lib/format";
import { ActionButton } from "@/components/admin-ui";
import { PageHeader, th, td } from "@/components/admin-layout-bits";
import { resendEmailAction } from "../../actions";

export const metadata = { title: "Email log" };

export default async function EmailsPage() {
  await requirePage("tickets.manage");
  const rows = await q<any>("SELECT l.*, o.reference FROM email_log l LEFT JOIN orders o ON o.id=l.order_id ORDER BY (l.status='failed') DESC, l.created_at DESC LIMIT 200");
  return (
    <>
      <PageHeader title="Email log" sub="Every email the system tried to send. Failed emails are listed first. A failed email never affects the order itself." />
      <div className="overflow-x-auto rounded-3xl border border-line bg-white">
        <table className="w-full min-w-[760px]">
          <thead><tr className="border-b border-line bg-lilac/50"><th className={th}>When</th><th className={th}>Type</th><th className={th}>To</th><th className={th}>Order</th><th className={th}>Result</th><th className={th}></th></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={6} className="px-4 py-12 text-center text-muted">No emails yet.</td></tr>}
            {rows.map((m: any) => (
              <tr key={m.id} className="border-b border-line/60 last:border-0">
                <td className={`${td} whitespace-nowrap`}>{formatDateTime(m.created_at)}</td>
                <td className={td}>{m.kind.replace(/_/g, " ")}</td>
                <td className={`${td} break-all`}>{m.to_email}</td>
                <td className={td}>{m.order_id ? <Link className="font-semibold text-deep underline" href={`/admin/orders/${m.order_id}`}>{m.reference}</Link> : "–"}</td>
                <td className={td}><span className={`badge ${m.status === "sent" ? "badge-active" : m.status === "failed" ? "badge-cancelled" : "badge-pending"}`}>{m.status}</span>{m.error && <div className="mt-1 max-w-xs text-xs text-burgundy">{m.error}</div>}</td>
                <td className={td}>{m.status === "failed" && m.order_id && <ActionButton action={resendEmailAction} fields={{ orderId: m.order_id, kind: m.kind }} label="Retry" />}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
