import { one, q } from "./db";
import { hmac, safeEqual, siteUrl } from "./crypto";

// ------------------------------------------------------------- validation
const EMAIL_RE = /^[^\s@,;<>()"']+@[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)+$/;
export function cleanEmail(v: string): string {
  return (v || "").trim().replace(/^mailto:/i, "").toLowerCase();
}
export function validEmail(v: string): boolean {
  return v.length <= 254 && EMAIL_RE.test(v) && /\.[a-z]{2,}$/.test(v);
}
export const firstName = (name: string) => (name || "").trim().split(/\s+/)[0] || "there";

// ---------------------------------------------------------- unsubscribe links
export function unsubToken(id: number): string {
  return `${id}.${hmac("newsletter-unsub", String(id), 24)}`;
}
export function parseUnsubToken(token: string): number | null {
  const m = /^(\d{1,9})\.([A-Za-z0-9_-]{10,64})$/.exec(token || "");
  if (!m) return null;
  return safeEqual(hmac("newsletter-unsub", m[1], 24), m[2]) ? Number(m[1]) : null;
}
export const unsubUrl = (id: number) => `${siteUrl()}/unsubscribe/${unsubToken(id)}`;

// ------------------------------------------------------------- subscribers
export type Subscriber = {
  id: number; email: string; name: string; whatsapp: string; instagram: string; source: string; tags: string[];
  status: "subscribed" | "unsubscribed"; consent_note: string; subscribed_at: Date; unsubscribed_at: Date | null; created_at: Date;
};

export type UpsertResult = "added" | "exists" | "unsubscribed" | "invalid";

/** Adds a subscriber. Never resubscribes someone who unsubscribed; that must be their own choice. */
export async function addSubscriber(o: {
  email: string; name?: string; whatsapp?: string; instagram?: string; source: string; tags?: string[]; consent_note?: string;
}): Promise<UpsertResult> {
  const email = cleanEmail(o.email);
  if (!validEmail(email)) return "invalid";
  const tags = [...new Set((o.tags ?? []).map(cleanTag).filter(Boolean))];
  const row = await one<{ id: number; inserted: boolean; status: string }>(
    `INSERT INTO subscribers (email, name, whatsapp, instagram, source, tags, consent_note)
     VALUES ($1,$2,$3,$4,$5,$6,$7)
     ON CONFLICT (lower(email)) DO UPDATE SET
       tags = (SELECT ARRAY(SELECT DISTINCT unnest(subscribers.tags || EXCLUDED.tags))),
       name = CASE WHEN subscribers.name = '' THEN EXCLUDED.name ELSE subscribers.name END,
       whatsapp = CASE WHEN subscribers.whatsapp = '' THEN EXCLUDED.whatsapp ELSE subscribers.whatsapp END,
       instagram = CASE WHEN subscribers.instagram = '' THEN EXCLUDED.instagram ELSE subscribers.instagram END
     RETURNING id, (xmax = 0) AS inserted, status`,
    [email, (o.name ?? "").trim().slice(0, 120), (o.whatsapp ?? "").trim().slice(0, 40), (o.instagram ?? "").trim().slice(0, 60), o.source, tags, (o.consent_note ?? "").slice(0, 300)]
  );
  if (row!.inserted) return "added";
  return row!.status === "unsubscribed" ? "unsubscribed" : "exists";
}

export function cleanTag(t: string): string {
  return (t || "").toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
}

export async function setSubscription(id: number, subscribed: boolean): Promise<Subscriber | null> {
  return one<Subscriber>(
    `UPDATE subscribers SET status=$2, unsubscribed_at = CASE WHEN $2='unsubscribed' THEN now() ELSE NULL END,
       subscribed_at = CASE WHEN $2='subscribed' THEN now() ELSE subscribed_at END
     WHERE id=$1 RETURNING *`,
    [id, subscribed ? "subscribed" : "unsubscribed"]
  );
}

export async function allTags(): Promise<{ tag: string; n: number }[]> {
  return q(`SELECT t AS tag, count(*)::int AS n FROM subscribers, unnest(tags) t WHERE status='subscribed' GROUP BY t ORDER BY t`);
}

export function audienceWhere(audience: string): { sql: string; params: unknown[] } {
  if (audience.startsWith("tag:")) return { sql: "status='subscribed' AND $1 = ANY(tags)", params: [audience.slice(4)] };
  return { sql: "status='subscribed'", params: [] };
}
export async function audienceCount(audience: string): Promise<number> {
  const w = audienceWhere(audience);
  const r = await one<{ n: number }>(`SELECT count(*)::int AS n FROM subscribers WHERE ${w.sql}`, w.params);
  return r?.n ?? 0;
}
export async function audienceLabel(audience: string): Promise<string> {
  if (audience.startsWith("tag:")) return `List: ${audience.slice(4)}`;
  return "Everyone subscribed";
}

// ------------------------------------------------------------------- CSV
/** RFC 4180 style parser: quotes, escaped quotes, CRLF, BOM. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", inQ = false;
  const t = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (inQ) {
      if (c === '"') { if (t[i + 1] === '"') { cell += '"'; i++; } else inQ = false; }
      else cell += c;
    } else if (c === '"') inQ = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && t[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((x) => x.trim() !== "")) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x.trim() !== "")) rows.push(row);
  return rows;
}

export type ImportRow = { line: number; email: string; name: string; whatsapp: string; instagram: string };
export type ImportReport = {
  total: number;
  toAdd: ImportRow[];
  alreadySubscribed: ImportRow[];
  previouslyUnsubscribed: ImportRow[];
  declined: ImportRow[];
  duplicates: ImportRow[];
  invalid: { line: number; name: string; value: string }[];
  notes: string[];
  hasConsentColumn: boolean;
  error?: string;
};

const find = (headers: string[], ...names: string[]) =>
  headers.findIndex((h) => names.some((n) => h.toLowerCase().replace(/[^a-z]/g, "").includes(n)));

export async function analyseImport(csv: string): Promise<ImportReport> {
  const empty: ImportReport = { total: 0, toAdd: [], alreadySubscribed: [], previouslyUnsubscribed: [], declined: [], duplicates: [], invalid: [], notes: [], hasConsentColumn: false };
  const rows = parseCsv(csv);
  if (rows.length < 2) return { ...empty, error: "The file has no contacts. It needs a header row and at least one row of data." };
  if (rows.length > 5001) return { ...empty, error: "That file has more than 5,000 rows. Split it into smaller files." };
  const head = rows[0];
  const iEmail = find(head, "emailaddress", "email");
  const norm = (h: string) => h.toLowerCase().replace(/[^a-z]/g, "");
  let iName = find(head, "fullname");
  if (iName < 0) iName = head.findIndex((h) => ["name", "yourname", "firstname"].includes(norm(h)));
  if (iName < 0) iName = head.findIndex((h) => norm(h).includes("name") && !norm(h).includes("user"));
  const iWa = find(head, "whatsapp", "phone");
  const iIg = find(head, "instagram");
  const iUser = find(head, "username");
  const iConsent = find(head, "contactyou", "consent", "optin");
  if (iEmail < 0) return { ...empty, error: 'No email column found. The header row needs a column called "Email" or "Email Address".' };

  const rep: ImportReport = { ...empty, hasConsentColumn: iConsent >= 0 };
  const seen = new Map<string, ImportRow>();
  const body = rows.slice(1);
  rep.total = body.length;
  const candidates: ImportRow[] = [];

  body.forEach((r, idx) => {
    const line = idx + 2;
    const raw = (r[iEmail] ?? "").trim();
    const email = cleanEmail(raw);
    const name = (iName >= 0 ? r[iName] ?? "" : "").trim().replace(/\s+/g, " ");
    const base: ImportRow = { line, email, name, whatsapp: (iWa >= 0 ? r[iWa] ?? "" : "").trim(), instagram: (iIg >= 0 ? r[iIg] ?? "" : "").trim() };
    if (iConsent >= 0) {
      const v = (r[iConsent] ?? "").trim().toLowerCase();
      if (v && !/^(yes|y|true|1)$/.test(v)) { rep.declined.push(base); return; }
    }
    if (!validEmail(email)) { rep.invalid.push({ line, name: name || "(no name)", value: raw || "(empty)" }); return; }
    if (seen.has(email)) { rep.duplicates.push(base); return; }
    seen.set(email, base);
    candidates.push(base);
    if (iUser >= 0) {
      const u = cleanEmail(r[iUser] ?? "");
      if (u && u !== email && validEmail(u)) rep.notes.push(`Line ${line} (${name || email}): the sign-in email "${u}" differs from the email they typed "${email}". Using the typed one.`);
    }
  });

  if (candidates.length) {
    const existing = await q<{ email: string; status: string }>("SELECT lower(email) AS email, status FROM subscribers WHERE lower(email) = ANY($1)", [candidates.map((c) => c.email)]);
    const map = new Map(existing.map((e) => [e.email, e.status]));
    for (const c of candidates) {
      const s = map.get(c.email);
      if (!s) rep.toAdd.push(c);
      else if (s === "unsubscribed") rep.previouslyUnsubscribed.push(c);
      else rep.alreadySubscribed.push(c);
    }
  }
  return rep;
}
