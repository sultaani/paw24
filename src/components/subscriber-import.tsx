"use client";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FileUp, Loader2 } from "lucide-react";
import { commitImportAction, previewImportAction } from "@/app/admin/newsletter-actions";
import type { ImportReport, ImportRow } from "@/lib/newsletter";

function Group({ title, tone, children, count }: { title: string; tone: "good" | "warn" | "muted"; count: number; children?: React.ReactNode }) {
  if (!count) return null;
  const c = tone === "good" ? "text-[#14663a]" : tone === "warn" ? "text-burgundy" : "text-muted";
  return (
    <details className="rounded-2xl border border-line bg-white px-4 py-3">
      <summary className={`cursor-pointer text-sm font-semibold ${c}`}>{count} {title}</summary>
      <div className="mt-2 space-y-1 text-sm text-ink/80">{children}</div>
    </details>
  );
}
const person = (r: ImportRow) => <p key={r.line} className="break-all">Line {r.line}: {r.name || "(no name)"} · {r.email}</p>;

export function SubscriberImport() {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [csv, setCsv] = useState("");
  const [fileName, setFileName] = useState("");
  const [tag, setTag] = useState("");
  const [report, setReport] = useState<ImportReport | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [err, setErr] = useState("");
  const [done, setDone] = useState("");
  const [pending, start] = useTransition();

  function pick(f: File | undefined) {
    if (!f) return;
    setErr(""); setDone(""); setReport(null); setConfirmed(false);
    if (f.size > 2_000_000) { setErr("That file is too large (limit 2 MB)."); return; }
    f.text().then((t) => {
      setCsv(t); setFileName(f.name);
      start(async () => {
        const r = await previewImportAction(t);
        if (r.error) setErr(r.error);
        else if (r.report?.error) setErr(r.report.error);
        else setReport(r.report!);
      });
    });
  }

  function commit() {
    setErr("");
    start(async () => {
      const r = await commitImportAction(csv, tag, confirmed);
      if (!r.ok) { setErr(r.error || "Import failed."); return; }
      setDone(`Imported ${r.added} new subscriber${r.added === 1 ? "" : "s"}.`);
      setReport(null); setCsv(""); setFileName(""); setConfirmed(false); setTag("");
      if (fileRef.current) fileRef.current.value = "";
      router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      <div>
        <label className="field-label" htmlFor="csvfile">CSV file</label>
        <input id="csvfile" ref={fileRef} type="file" accept=".csv,text/csv" className="input !py-2.5" onChange={(e) => pick(e.target.files?.[0])} />
        <p className="field-hint">Needs a header row with an Email column. Name, WhatsApp and Instagram columns are used if present. If there is a column asking permission to contact people, anyone who answered anything other than Yes is skipped.</p>
      </div>
      {pending && !report && <p className="flex items-center gap-2 text-sm text-muted"><Loader2 size={16} className="animate-spin" aria-hidden /> Checking the file…</p>}
      {err && <p role="alert" className="rounded-xl bg-[#FBEFF2] px-4 py-3 text-sm font-semibold text-burgundy">{err}</p>}
      {done && <p role="status" className="rounded-xl bg-[#E9F7EE] px-4 py-3 text-sm font-semibold text-[#14663a]">{done}</p>}

      {report && (
        <div className="space-y-3">
          <p className="text-sm text-muted">{fileName}: {report.total} row{report.total === 1 ? "" : "s"} checked. Nothing is saved until you press Import.</p>
          <div className="space-y-2">
            <Group title="new contacts will be added" tone="good" count={report.toAdd.length}>{report.toAdd.map(person)}</Group>
            <Group title="already on the list (skipped)" tone="muted" count={report.alreadySubscribed.length}>{report.alreadySubscribed.map(person)}</Group>
            <Group title="unsubscribed earlier (never re-added)" tone="warn" count={report.previouslyUnsubscribed.length}>{report.previouslyUnsubscribed.map(person)}</Group>
            <Group title="said no to being contacted (skipped)" tone="muted" count={report.declined.length}>{report.declined.map(person)}</Group>
            <Group title="repeat email in this file (skipped)" tone="muted" count={report.duplicates.length}>{report.duplicates.map(person)}</Group>
            <Group title="with an invalid email (skipped, fix and import again)" tone="warn" count={report.invalid.length}>
              {report.invalid.map((r) => <p key={r.line} className="break-all">Line {r.line}: {r.name} · “{r.value}”</p>)}
            </Group>
            <Group title="to double-check" tone="warn" count={report.notes.length}>{report.notes.map((n, i) => <p key={i}>{n}</p>)}</Group>
          </div>
          {report.toAdd.length > 0 ? (
            <div className="space-y-3 rounded-2xl bg-lilac/60 p-4">
              <div>
                <label className="field-label" htmlFor="listname">List name</label>
                <input id="listname" className="input" placeholder="e.g. Color and Chill" value={tag} onChange={(e) => setTag(e.target.value)} />
                <p className="field-hint">Lets you send a newsletter to just this group later.</p>
              </div>
              <label className="flex cursor-pointer items-start gap-3 text-sm">
                <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-plum" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
                <span>I confirm these people agreed to receive emails from Pleasant Art World.</span>
              </label>
              <button className="btn btn-primary" disabled={pending || !confirmed || !tag.trim()} onClick={commit}>
                {pending && <Loader2 size={16} className="animate-spin" aria-hidden />} Import {report.toAdd.length} contact{report.toAdd.length === 1 ? "" : "s"}
              </button>
            </div>
          ) : (
            <p className="text-sm font-semibold text-muted">There is nothing new to import from this file.</p>
          )}
        </div>
      )}
      {!report && !pending && !done && !err && <p className="flex items-center gap-2 text-sm text-muted"><FileUp size={16} aria-hidden /> Choose a file to see a preview.</p>}
    </div>
  );
}
