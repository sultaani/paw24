import Link from "next/link";
import { Download } from "lucide-react";
import { q } from "@/lib/db";
import { requirePage } from "@/lib/auth";
import { formatDateTime } from "@/lib/format";
import { ActionButton, ActionForm } from "@/components/admin-ui";
import { Card, Field, PageHeader, Stat, th, td } from "@/components/admin-layout-bits";
import { SubscriberImport } from "@/components/subscriber-import";
import { addSubscriberAction, deleteSubscriberAction, toggleSubscriptionAction } from "../../newsletter-actions";
import { allTags, type Subscriber } from "@/lib/newsletter";

export const metadata = { title: "Subscribers" };
const PAGE = 50;

export default async function SubscribersPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requirePage("newsletter.manage");
  const sp = await searchParams;
  const term = (sp.q || "").trim();
  const status = ["subscribed", "unsubscribed"].includes(sp.status || "") ? sp.status! : "";
  const tag = (sp.tag || "").trim();
  const page = Math.max(1, Number(sp.page) || 1);
  const like = `%${term.replace(/[%_\\]/g, "\\$&")}%`;
  const where = `($1='' OR email ILIKE $2 OR name ILIKE $2 OR whatsapp ILIKE $2) AND ($3='' OR status=$3) AND ($4='' OR $4 = ANY(tags))`;
  const params = [term, like, status, tag];
  const [rows, count, totals, tags] = await Promise.all([
    q<Subscriber>(`SELECT * FROM subscribers WHERE ${where} ORDER BY created_at DESC, id DESC LIMIT ${PAGE} OFFSET ${(page - 1) * PAGE}`, params),
    q<{ n: number }>(`SELECT count(*)::int n FROM subscribers WHERE ${where}`, params),
    q<{ status: string; n: number }>("SELECT status, count(*)::int n FROM subscribers GROUP BY status"),
    allTags(),
  ]);
  const total = count[0].n;
  const pages = Math.max(1, Math.ceil(total / PAGE));
  const n = (s: string) => totals.find((t) => t.status === s)?.n ?? 0;
  const qs = (p: number) => new URLSearchParams({ ...(term && { q: term }), ...(status && { status }), ...(tag && { tag }), page: String(p) }).toString();

  return (
    <>
      <PageHeader
        title="Subscribers"
        sub="People who agreed to hear from Pleasant Art World. Unsubscribed people are never emailed and can only rejoin themselves."
        actions={
          <>
            <a href="/api/admin/subscribers-export" className="btn btn-ghost btn-sm"><Download size={16} aria-hidden /> Export CSV</a>
            <Link href="/admin/newsletters" className="btn btn-primary btn-sm">Newsletters</Link>
          </>
        }
      />
      <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Stat label="Subscribed" value={n("subscribed")} tone="good" />
        <Stat label="Unsubscribed" value={n("unsubscribed")} />
        {tags.slice(0, 2).map((t) => <Stat key={t.tag} label={`List: ${t.tag}`} value={t.n} />)}
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <Card title="Import contacts" sub="Upload a CSV, for example the Color and Chill form responses. You see a preview first.">
          <SubscriberImport />
        </Card>
        <Card title="Add one person">
          <ActionForm action={addSubscriberAction} submit="Add subscriber" resetOnSuccess className="space-y-3">
            <Field label="Email address"><input name="email" type="email" required className="input" /></Field>
            <Field label="Name"><input name="name" className="input" /></Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="WhatsApp"><input name="whatsapp" className="input" /></Field>
              <Field label="Instagram"><input name="instagram" className="input" /></Field>
            </div>
            <Field label="Lists" hint="Optional. Separate with commas."><input name="tags" className="input" placeholder="color-and-chill" /></Field>
          </ActionForm>
        </Card>
      </div>

      <form className="panel mb-4 mt-8 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_repeat(2,minmax(0,1fr))_auto]" role="search">
        <input name="q" defaultValue={term} className="input" placeholder="Name, email or WhatsApp" aria-label="Search subscribers" />
        <select name="status" defaultValue={status} className="input" aria-label="Status"><option value="">Any status</option><option value="subscribed">Subscribed</option><option value="unsubscribed">Unsubscribed</option></select>
        <select name="tag" defaultValue={tag} className="input" aria-label="List"><option value="">Any list</option>{tags.map((t) => <option key={t.tag} value={t.tag}>{t.tag}</option>)}</select>
        <button className="btn btn-dark">Filter</button>
      </form>

      <div className="rounded-3xl border border-line bg-white">
        <table className="block w-full md:table">
          <thead className="hidden md:table-header-group"><tr className="border-b border-line bg-lilac/50"><th className={th}>Contact</th><th className={th}>Lists</th><th className={th}>Status</th><th className={th}></th></tr></thead>
          <tbody className="block md:table-row-group">
            {rows.length === 0 && <tr className="block md:table-row"><td colSpan={4} className="block px-4 py-12 text-center text-muted md:table-cell">{total === 0 && !term && !status && !tag ? "No subscribers yet. Import a CSV or share the sign-up form in the website footer." : "No subscribers match these filters."}</td></tr>}
            {rows.map((s) => (
              <tr key={s.id} className="block border-b border-line/60 px-1 py-3 last:border-0 md:table-row md:px-0 md:py-0">
                <td className={`${td} block min-w-0 md:table-cell md:w-[42%]`}>
                  <p className="font-semibold">{s.name || "No name"}</p>
                  <p className="[overflow-wrap:anywhere]">{s.email}</p>
                  {(s.whatsapp || s.instagram) && <p className="text-muted [overflow-wrap:anywhere]">{[s.whatsapp, s.instagram].filter(Boolean).join(" · ")}</p>}
                  <p className="mt-0.5 text-xs text-muted">Joined {formatDateTime(s.subscribed_at)} · {s.source}</p>
                </td>
                <td className={`${td} block max-md:!py-1 md:table-cell`}>{s.tags.length ? s.tags.map((t) => <span key={t} className="badge badge-neutral mb-1 mr-1">{t}</span>) : <span className="text-muted">No list</span>}</td>
                <td className={`${td} block max-md:!py-1 md:table-cell`}><span className={`badge ${s.status === "subscribed" ? "badge-active" : "badge-cancelled"}`}>{s.status}</span></td>
                <td className={`${td} block max-md:!py-2 md:table-cell`}>
                  <div className="flex flex-wrap gap-2 md:justify-end">
                    {s.status === "subscribed"
                      ? <ActionButton action={toggleSubscriptionAction} fields={{ id: s.id, subscribe: "false" }} label="Unsubscribe" confirm={`Unsubscribe ${s.email}? They will not get any more newsletters.`} />
                      : <ActionButton action={toggleSubscriptionAction} fields={{ id: s.id, subscribe: "true" }} label="Resubscribe" confirm="Only do this if the person asked you to put them back on the list." />}
                    <ActionButton action={deleteSubscriberAction} fields={{ id: s.id }} label="Delete" confirm={`Delete ${s.email} permanently? If they unsubscribed, this also erases that record.`} />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {pages > 1 && (
        <nav className="mt-4 flex items-center justify-between text-sm" aria-label="Pages">
          {page > 1 ? <Link className="btn btn-ghost btn-sm" href={`?${qs(page - 1)}`}>Previous</Link> : <span />}
          <span className="text-muted">Page {page} of {pages}</span>
          {page < pages ? <Link className="btn btn-ghost btn-sm" href={`?${qs(page + 1)}`}>Next</Link> : <span />}
        </nav>
      )}
    </>
  );
}
