import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { one, q } from "@/lib/db";
import { requirePage } from "@/lib/auth";
import { formatDateTime } from "@/lib/format";
import { ActionButton, ActionForm } from "@/components/admin-ui";
import { Card, PageHeader, th, td } from "@/components/admin-layout-bits";
import { NewsletterEditor, type AudienceOption } from "@/components/newsletter-editor";
import { SendProgress } from "@/components/send-progress";
import { allTags, audienceCount } from "@/lib/newsletter";
import { deleteNewsletterAction, retryFailedAction, startSendAction } from "../../../newsletter-actions";

export const metadata = { title: "Newsletter" };
const GMAIL_DAILY = 500;

export default async function NewsletterPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePage("newsletter.manage");
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const n = await one<any>("SELECT * FROM newsletters WHERE id=$1", [id]);
  if (!n) notFound();

  const back = <Link href="/admin/newsletters" className="mb-3 inline-flex items-center gap-1.5 text-sm font-semibold text-deep"><ArrowLeft size={16} aria-hidden /> All newsletters</Link>;

  if (n.status === "draft") {
    const tags = await allTags();
    const everyone = await audienceCount("all");
    const audiences: AudienceOption[] = [{ value: "all", label: `Everyone subscribed (${everyone})` }, ...tags.map((t) => ({ value: `tag:${t.tag}`, label: `List: ${t.tag} (${t.n})` }))];
    const count = await audienceCount(n.audience);
    const sentToday = (await one<{ n: number }>(
      `SELECT ((SELECT count(*) FROM newsletter_recipients WHERE status='sent' AND sent_at > now() - interval '24 hours')
             + (SELECT count(*) FROM email_log WHERE status='sent' AND sent_at > now() - interval '24 hours'))::int AS n`))?.n ?? 0;
    const overLimit = sentToday + count > GMAIL_DAILY;
    return (
      <>
        {back}
        <PageHeader title={n.subject || "Untitled draft"} sub="Draft. Nothing is sent until you press Send at the bottom." />
        <NewsletterEditor n={{ ...n, updated_at: String(n.updated_at) }} audiences={audiences} userEmail={user.email} />
        <Card title="Send" className="mt-6" sub={`The saved draft goes to ${count} ${count === 1 ? "person" : "people"}: ${n.audience.startsWith("tag:") ? `list ${n.audience.slice(4)}` : "everyone subscribed"}. Change who gets it in the Write box, then save.`}>
          {overLimit && (
            <p role="alert" className="mb-4 rounded-xl bg-[#FFF1D6] px-4 py-3 text-sm font-semibold text-[#7a4b00]">
              Gmail allows about {GMAIL_DAILY} emails a day and {sentToday} went out in the last 24 hours (including ticket emails). Sending now may fail partway. You can continue the rest tomorrow.
            </p>
          )}
          <div className="flex flex-wrap items-start gap-3">
            <ActionForm action={startSendAction} submit={`Send to ${count}`} confirm={`Send "${n.subject}" to ${count} people now? This cannot be undone.`}>
              <input type="hidden" name="id" value={n.id} />
            </ActionForm>
            <ActionButton action={deleteNewsletterAction} fields={{ id: n.id }} label="Delete draft" confirm="Delete this draft?" />
          </div>
          <p className="mt-3 text-xs text-muted">Send a test to yourself first and check it on your phone.</p>
        </Card>
      </>
    );
  }

  const [counts, rows] = await Promise.all([
    q<{ status: string; n: number }>("SELECT status, count(*)::int AS n FROM newsletter_recipients WHERE newsletter_id=$1 GROUP BY status", [id]),
    q<any>("SELECT email, name, status, error, sent_at FROM newsletter_recipients WHERE newsletter_id=$1 ORDER BY (status='failed') DESC, id LIMIT 300", [id]),
  ]);
  const g = (k: string) => counts.find((c) => c.status === k)?.n ?? 0;
  const total = counts.reduce((a, c) => a + c.n, 0);
  return (
    <>
      {back}
      <PageHeader title={n.subject} sub={`${n.audience.startsWith("tag:") ? `List: ${n.audience.slice(4)}` : "Everyone subscribed"} · started ${formatDateTime(n.started_at)}${n.finished_at ? ` · finished ${formatDateTime(n.finished_at)}` : ""}`} />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="space-y-6">
          <Card title={n.status === "sent" ? "Sent" : "Sending"}>
            <SendProgress id={id} total={total} initial={{ sent: g("sent"), failed: g("failed"), skipped: g("skipped"), queued: g("queued") + g("sending") }} />
            {g("failed") > 0 && (
              <div className="mt-4 border-t border-line pt-4">
                <p className="mb-2 text-sm text-muted">Failed emails are usually a mistyped address or Gmail's daily limit.</p>
                <ActionForm action={retryFailedAction} submit="Retry failed" submitClass="btn btn-ghost btn-sm"><input type="hidden" name="id" value={id} /></ActionForm>
              </div>
            )}
          </Card>
          <div className="overflow-x-auto rounded-3xl border border-line bg-white">
            <table className="w-full min-w-[480px]">
              <thead><tr className="border-b border-line bg-lilac/50"><th className={th}>Recipient</th><th className={th}>Result</th></tr></thead>
              <tbody>
                {rows.map((r: any, i: number) => (
                  <tr key={i} className="border-b border-line/60 last:border-0">
                    <td className={`${td} [overflow-wrap:anywhere]`}>{r.name && <span className="font-semibold">{r.name} · </span>}{r.email}</td>
                    <td className={td}><span className={`badge ${r.status === "sent" ? "badge-active" : r.status === "failed" ? "badge-cancelled" : "badge-neutral"}`}>{r.status}</span>{r.error && <div className="mt-1 max-w-xs text-xs text-burgundy">{r.error}</div>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {total > 300 && <p className="text-sm text-muted">Showing the first 300 of {total}.</p>}
        </div>
        <section className="panel h-fit xl:sticky xl:top-6">
          <h2 className="text-xl font-semibold">What was sent</h2>
          <iframe title="Newsletter" src={`/api/admin/newsletters/${id}/preview`} className="mt-4 h-[640px] w-full rounded-2xl border border-line bg-[#F7F4F0]" sandbox="" />
        </section>
      </div>
    </>
  );
}
