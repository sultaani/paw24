import Link from "next/link";
import { q } from "@/lib/db";
import { requirePage } from "@/lib/auth";
import { formatDateTime } from "@/lib/format";
import { ActionForm } from "@/components/admin-ui";
import { PageHeader, th, td } from "@/components/admin-layout-bits";
import { createNewsletterAction } from "../../newsletter-actions";

export const metadata = { title: "Newsletters" };

export default async function NewslettersPage() {
  await requirePage("newsletter.manage");
  const rows = await q<any>(
    `SELECT n.*,
       (SELECT count(*)::int FROM newsletter_recipients r WHERE r.newsletter_id=n.id) AS total,
       (SELECT count(*)::int FROM newsletter_recipients r WHERE r.newsletter_id=n.id AND r.status='sent') AS sent,
       (SELECT count(*)::int FROM newsletter_recipients r WHERE r.newsletter_id=n.id AND r.status='failed') AS failed
     FROM newsletters n ORDER BY n.created_at DESC LIMIT 100`
  );
  return (
    <>
      <PageHeader
        title="Newsletters"
        sub="Write an email, send yourself a test, then send it to everyone on a list."
        actions={<ActionForm action={createNewsletterAction} submit="New newsletter" />}
      />
      <div className="overflow-x-auto rounded-3xl border border-line bg-white">
        <table className="w-full min-w-[680px]">
          <thead><tr className="border-b border-line bg-lilac/50"><th className={th}>Subject</th><th className={th}>Audience</th><th className={th}>Status</th><th className={th}>Delivered</th><th className={th}>Created</th></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={5} className="px-4 py-12 text-center text-muted">No newsletters yet. Press New newsletter to write the first one.</td></tr>}
            {rows.map((n: any) => (
              <tr key={n.id} className="border-b border-line/60 last:border-0 hover:bg-lilac/40">
                <td className={td}><Link href={`/admin/newsletters/${n.id}`} className="font-semibold text-deep underline decoration-blush decoration-2 underline-offset-4">{n.subject || "Untitled draft"}</Link></td>
                <td className={td}>{n.audience.startsWith("tag:") ? `List: ${n.audience.slice(4)}` : "Everyone subscribed"}</td>
                <td className={td}><span className={`badge ${n.status === "sent" ? "badge-active" : n.status === "sending" ? "badge-pending" : "badge-neutral"}`}>{n.status}</span></td>
                <td className={td}>{n.status === "draft" ? "–" : <>{n.sent} of {n.total}{n.failed > 0 && <span className="ml-1 font-semibold text-burgundy">· {n.failed} failed</span>}</>}</td>
                <td className={td}>{formatDateTime(n.created_at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
