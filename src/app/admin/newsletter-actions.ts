"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { q, one } from "@/lib/db";
import { audit } from "@/lib/audit";
import { can, getUser, type AdminUser } from "@/lib/auth";
import { clientIp } from "@/lib/ratelimit";
import { getCurrentEvent, getSettings } from "@/lib/settings";
import { openTransport, sendNewsletterOn, type NewsletterContent } from "@/lib/mailer";
import {
  addSubscriber, analyseImport, audienceCount, cleanEmail, cleanTag, setSubscription, validEmail, type ImportReport,
} from "@/lib/newsletter";
import type { R } from "./actions";

const good = (message?: string): R => ({ ok: true, message });
const bad = (error: string): R => ({ ok: false, error });
const s = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();

// Same guard as the other admin actions; kept private to this file because "use server" files can only export actions.
async function guard<T>(fn: (u: AdminUser, ip: string) => Promise<T>, fail: (m: string) => T): Promise<T> {
  try {
    const u = await getUser();
    if (!u) return fail("Your session has expired. Please sign in again.");
    if (!can(u, "newsletter.manage")) return fail("You do not have permission to do that.");
    return await fn(u, await clientIp());
  } catch (e: any) {
    if (typeof e?.digest === "string" && (e.digest.startsWith("NEXT_REDIRECT") || e.digest.startsWith("NEXT_NOT_FOUND"))) throw e;
    console.error("[newsletter action]", e);
    return fail("Something went wrong. Please try again.");
  }
}
const run = (fn: (u: AdminUser, ip: string) => Promise<R>) => guard<R>(fn, bad);
const actor = (u: AdminUser) => ({ id: u.id, name: u.name });
const refresh = () => { revalidatePath("/admin/subscribers"); revalidatePath("/admin/newsletters"); };

// ============================================================ subscribers
export async function addSubscriberAction(fd: FormData): Promise<R> {
  return run(async (u, ip) => {
    const email = cleanEmail(s(fd, "email"));
    if (!validEmail(email)) return bad("Enter a valid email address.");
    const tags = s(fd, "tags").split(",").map(cleanTag).filter(Boolean);
    const r = await addSubscriber({
      email, name: s(fd, "name"), whatsapp: s(fd, "whatsapp"), instagram: s(fd, "instagram"), source: "admin", tags,
      consent_note: `Added by ${u.name}`,
    });
    if (r === "exists") return bad("That email is already on the list.");
    if (r === "unsubscribed") return bad("That person unsubscribed earlier. They can only rejoin by signing up themselves.");
    await audit(actor(u), "subscriber_add", "subscriber", email, undefined, ip);
    refresh();
    return good("Subscriber added.");
  });
}

export async function toggleSubscriptionAction(fd: FormData): Promise<R> {
  return run(async (u, ip) => {
    const id = Number(fd.get("id"));
    const subscribe = fd.get("subscribe") === "true";
    const r = await setSubscription(id, subscribe);
    if (!r) return bad("Subscriber not found.");
    await audit(actor(u), subscribe ? "subscriber_resubscribe" : "subscriber_unsubscribe", "subscriber", id, undefined, ip);
    refresh();
    return good(subscribe ? "Marked as subscribed." : "Unsubscribed.");
  });
}

export async function deleteSubscriberAction(fd: FormData): Promise<R> {
  return run(async (u, ip) => {
    const id = Number(fd.get("id"));
    await q("DELETE FROM subscribers WHERE id=$1", [id]);
    await audit(actor(u), "subscriber_delete", "subscriber", id, undefined, ip);
    refresh();
    return good("Subscriber deleted.");
  });
}

export async function previewImportAction(csv: string): Promise<{ report?: ImportReport; error?: string }> {
  return guard<{ report?: ImportReport; error?: string }>(async () => ({ report: await analyseImport(String(csv ?? "").slice(0, 2_000_000)) }), (error) => ({ error }));
}

export async function commitImportAction(csv: string, tag: string, confirmed: boolean): Promise<{ ok: boolean; added?: number; error?: string }> {
  return guard(async (u, ip) => {
    if (!confirmed) return { ok: false, error: "Tick the box to confirm these people agreed to receive emails from you." };
    const rep = await analyseImport(String(csv ?? "").slice(0, 2_000_000));
    if (rep.error) return { ok: false, error: rep.error };
    const t = cleanTag(tag);
    let added = 0;
    for (const r of rep.toAdd) {
      const res = await addSubscriber({
        email: r.email, name: r.name, whatsapp: r.whatsapp, instagram: r.instagram, source: "import", tags: t ? [t] : [],
        consent_note: `Imported by ${u.name}${t ? ` (${t})` : ""}${rep.hasConsentColumn ? ". They answered Yes to being contacted." : ""}`,
      });
      if (res === "added") added++;
    }
    await audit(actor(u), "subscribers_import", "subscriber", "", { added, tag: t }, ip);
    refresh();
    return { ok: true, added };
  }, (error) => ({ ok: false, error }));
}

// ============================================================ newsletters
export async function createNewsletterAction(): Promise<R> {
  const r = await run(async (u) => {
    const row = await one<{ id: number }>("INSERT INTO newsletters (created_by) VALUES ($1) RETURNING id", [u.id]);
    refresh();
    return { ok: true, message: String(row!.id) };
  });
  if (r.ok) redirect(`/admin/newsletters/${r.message}`);
  return r;
}

function contentFrom(fd: FormData): NewsletterContent & { audience: string } {
  const audience = s(fd, "audience");
  return {
    subject: s(fd, "subject").slice(0, 150),
    preheader: s(fd, "preheader").slice(0, 150),
    body: String(fd.get("body") ?? "").replace(/\r\n/g, "\n").trim().slice(0, 20000),
    image_url: s(fd, "image_url").slice(0, 500),
    button_label: s(fd, "button_label").slice(0, 60),
    button_url: s(fd, "button_url").slice(0, 500),
    audience: audience === "all" || audience.startsWith("tag:") ? audience : "all",
  };
}

export async function saveNewsletterAction(fd: FormData): Promise<R> {
  return run(async (u, ip) => {
    const id = Number(fd.get("id"));
    const c = contentFrom(fd);
    if (c.button_url && !/^https?:\/\//i.test(c.button_url) && !c.button_url.startsWith("/")) return bad("The button link must start with https:// (or /).");
    const r = await one(
      `UPDATE newsletters SET subject=$2, preheader=$3, body=$4, image_url=$5, button_label=$6, button_url=$7, audience=$8, updated_at=now()
       WHERE id=$1 AND status='draft' RETURNING id`,
      [id, c.subject, c.preheader, c.body, c.image_url, c.button_label, c.button_url, c.audience]
    );
    if (!r) return bad("Only drafts can be edited.");
    await audit(actor(u), "newsletter_save", "newsletter", id, undefined, ip);
    refresh();
    return good("Draft saved.");
  });
}

export async function sendTestAction(fd: FormData): Promise<R> {
  return run(async () => {
    const to = cleanEmail(s(fd, "to"));
    if (!validEmail(to)) return bad("Enter an email address to send the test to.");
    const n = await one<any>("SELECT * FROM newsletters WHERE id=$1", [Number(fd.get("id"))]);
    if (!n) return bad("Newsletter not found.");
    if (!n.subject.trim() || !n.body.trim()) return bad("Save a subject and some text first. The test sends the saved draft.");
    const t = openTransport();
    if (!t) return bad("Email is not configured. Set GMAIL_USER and GMAIL_APP_PASSWORD.");
    const [settings, ev] = await Promise.all([getSettings(), getCurrentEvent()]);
    const r = await sendNewsletterOn(t, n, { id: 0, email: to, name: "Friend" }, settings, ev, "[TEST] ");
    return r.ok ? good(`Test sent to ${to}. The unsubscribe link in a test does nothing.`) : bad(`Could not send: ${r.error}`);
  });
}

export async function startSendAction(fd: FormData): Promise<R> {
  return run(async (u, ip) => {
    const id = Number(fd.get("id"));
    const n = await one<any>("SELECT * FROM newsletters WHERE id=$1", [id]);
    if (!n || n.status !== "draft") return bad("This newsletter has already been sent or is sending.");
    if (!n.subject.trim() || !n.body.trim()) return bad("Save a subject and some text before sending.");
    const isTag = String(n.audience).startsWith("tag:");
    const inserted = await q(
      `WITH ins AS (
         INSERT INTO newsletter_recipients (newsletter_id, subscriber_id, email, name)
         SELECT $1::int, id, email, name FROM subscribers
         WHERE status='subscribed'${isTag ? " AND $2 = ANY(tags)" : ""}
         ON CONFLICT DO NOTHING RETURNING 1) SELECT count(*)::int AS n FROM ins`,
      isTag ? [id, String(n.audience).slice(4)] : [id]
    );
    const count = inserted[0]?.n ?? 0;
    if (!count) return bad("Nobody is subscribed in that audience yet.");
    await q("UPDATE newsletters SET status='sending', started_at=now() WHERE id=$1", [id]);
    await audit(actor(u), "newsletter_send_start", "newsletter", id, { recipients: count }, ip);
    refresh();
    return good(`Sending to ${count} people.`);
  });
}

export type BatchResult = { ok: boolean; error?: string; sent: number; failed: number; queued: number; skipped: number; done: boolean };

export async function sendNextBatchAction(id: number): Promise<BatchResult> {
  const empty: BatchResult = { ok: false, sent: 0, failed: 0, queued: 0, skipped: 0, done: false };
  return guard<BatchResult>(async () => {
    const n = await one<any>("SELECT * FROM newsletters WHERE id=$1", [id]);
    if (!n || n.status === "draft") return { ...empty, error: "Start sending first." };
    const counts = async (): Promise<BatchResult> => {
      const r = await q<{ status: string; n: number }>("SELECT status, count(*)::int AS n FROM newsletter_recipients WHERE newsletter_id=$1 GROUP BY status", [id]);
      const g = (k: string) => r.find((x) => x.status === k)?.n ?? 0;
      const queued = g("queued") + g("sending");
      return { ok: true, sent: g("sent"), failed: g("failed"), skipped: g("skipped"), queued, done: queued === 0 };
    };
    if (n.status === "sent") return counts();

    const [settings, ev] = await Promise.all([getSettings(), getCurrentEvent()]);
    const t = openTransport();
    if (!t) return { ...empty, error: "Email is not configured. Set GMAIL_USER and GMAIL_APP_PASSWORD." };

    // Claim a small batch. SKIP LOCKED stops two open tabs from sending the same person twice; stale claims are retaken after 3 minutes.
    const batch = await q<any>(
      `UPDATE newsletter_recipients SET status='sending', claimed_at=now()
       WHERE id IN (SELECT id FROM newsletter_recipients WHERE newsletter_id=$1
                    AND (status='queued' OR (status='sending' AND claimed_at < now() - interval '3 minutes'))
                    ORDER BY id LIMIT 8 FOR UPDATE SKIP LOCKED)
       RETURNING id, subscriber_id, email, name`, [id]);

    const started = Date.now();
    for (const r of batch) {
      if (Date.now() - started > 40_000) { await q("UPDATE newsletter_recipients SET status='queued', claimed_at=NULL WHERE id=$1", [r.id]); continue; }
      const sub = r.subscriber_id ? await one<{ status: string }>("SELECT status FROM subscribers WHERE id=$1", [r.subscriber_id]) : null;
      if (!sub || sub.status !== "subscribed") {
        await q("UPDATE newsletter_recipients SET status='skipped', error='Unsubscribed or removed before sending' WHERE id=$1", [r.id]);
        continue;
      }
      const res = await sendNewsletterOn(t, n, { id: r.subscriber_id, email: r.email, name: r.name }, settings, ev);
      if (res.ok) await q("UPDATE newsletter_recipients SET status='sent', sent_at=now(), error='' WHERE id=$1", [r.id]);
      else await q("UPDATE newsletter_recipients SET status='failed', error=$2 WHERE id=$1", [r.id, res.error ?? "Unknown error"]);
    }
    const c = await counts();
    if (c.done) await q("UPDATE newsletters SET status='sent', finished_at=now() WHERE id=$1 AND status='sending'", [id]);
    if (c.done || batch.length) revalidatePath(`/admin/newsletters/${id}`);
    return c;
  }, (error) => ({ ...empty, error }));
}

export async function retryFailedAction(fd: FormData): Promise<R> {
  return run(async (u, ip) => {
    const id = Number(fd.get("id"));
    const r = await q("UPDATE newsletter_recipients SET status='queued', error='', claimed_at=NULL WHERE newsletter_id=$1 AND status='failed' RETURNING id", [id]);
    if (!r.length) return bad("Nothing to retry.");
    await q("UPDATE newsletters SET status='sending', finished_at=NULL WHERE id=$1", [id]);
    await audit(actor(u), "newsletter_retry", "newsletter", id, { count: r.length }, ip);
    revalidatePath(`/admin/newsletters/${id}`);
    return good(`${r.length} queued to retry.`);
  });
}

export async function deleteNewsletterAction(fd: FormData): Promise<R> {
  const r = await run(async (u, ip) => {
    const id = Number(fd.get("id"));
    const x = await one("DELETE FROM newsletters WHERE id=$1 AND status='draft' RETURNING id", [id]);
    if (!x) return bad("Only drafts can be deleted. Sent newsletters stay in the history.");
    await audit(actor(u), "newsletter_delete", "newsletter", id, undefined, ip);
    refresh();
    return good("Draft deleted.");
  });
  if (r.ok) redirect("/admin/newsletters");
  return r;
}

export async function previewCountAction(audience: string): Promise<number> {
  return guard<number>(async () => audienceCount(audience), () => 0);
}
