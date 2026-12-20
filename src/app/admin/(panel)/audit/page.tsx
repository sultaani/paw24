import { q } from "@/lib/db";
import { requirePage } from "@/lib/auth";
import { formatDateTime } from "@/lib/format";
import { PageHeader, th, td } from "@/components/admin-layout-bits";

export const metadata = { title: "Audit log" };

export default async function AuditPage({ searchParams }: { searchParams: Promise<{ action?: string }> }) {
  await requirePage("audit.view");
  const { action } = await searchParams;
  const [rows, actions] = await Promise.all([
    q<any>("SELECT * FROM audit_log WHERE ($1::text IS NULL OR action=$1) ORDER BY created_at DESC LIMIT 300", [action || null]),
    q<{ action: string }>("SELECT DISTINCT action FROM audit_log ORDER BY action"),
  ]);
  return (
    <>
      <PageHeader title="Audit log" sub="Important actions, newest first. The latest 300 are shown." />
      <form className="mb-5 flex gap-2"><select name="action" defaultValue={action ?? ""} className="input max-w-xs" aria-label="Action"><option value="">All actions</option>{actions.map((a) => <option key={a.action} value={a.action}>{a.action.replace(/_/g, " ")}</option>)}</select><button className="btn btn-dark">Filter</button></form>
      <div className="overflow-x-auto rounded-3xl border border-line bg-white">
        <table className="w-full min-w-[760px]">
          <thead><tr className="border-b border-line bg-lilac/50"><th className={th}>When</th><th className={th}>Who</th><th className={th}>Action</th><th className={th}>Record</th><th className={th}>Details</th></tr></thead>
          <tbody>
            {rows.map((r: any) => (
              <tr key={r.id} className="border-b border-line/60 last:border-0">
                <td className={`${td} whitespace-nowrap`}>{formatDateTime(r.created_at)}</td>
                <td className={td}>{r.admin_name}</td>
                <td className={`${td} font-semibold`}>{r.action.replace(/_/g, " ")}</td>
                <td className={`${td} text-xs`}>{r.entity_type} {r.entity_id}</td>
                <td className={`${td} max-w-xs break-words font-mono text-xs text-muted`}>{r.details ? JSON.stringify(r.details).slice(0, 220) : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
