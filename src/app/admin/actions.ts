"use server";
import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { q, one } from "@/lib/db";
import { audit } from "@/lib/audit";
import { can, createSession, destroySession, getUser, homeFor, PERMISSIONS, ROLES, type AdminUser, type Permission } from "@/lib/auth";
import { clientIp, rateLimit } from "@/lib/ratelimit";
import { randomToken, sha256, siteUrl } from "@/lib/crypto";
import {
  activateOrder, AppError, cancelOrder, createOrder, getOrderById, reopenOrder, restoreTicket, revokeTicket, type OrderFull,
} from "@/lib/orders";
import { emailCancelled, emailNewOrderToOrganizer, emailPasswordReset, emailTickets, resendEmail, sendMail } from "@/lib/mailer";
import { checkInTicket, lookupTicket, searchTickets, undoCheckIn, type ScanState, type TicketInfo } from "@/lib/checkin";
import { fromLagosInput, normalizePhone, slugify, formatNaira } from "@/lib/format";
import { getCurrentEvent, getSettings } from "@/lib/settings";

export type R = { ok: boolean; message?: string; error?: string };
const good = (message?: string): R => ({ ok: true, message });
const bad = (error: string): R => ({ ok: false, error });

const s = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const n = (fd: FormData, k: string) => Number(fd.get(k));
const b = (fd: FormData, k: string) => fd.get(k) === "on" || fd.get(k) === "true";
const naira = (v: string): number | null => {
  const t = v.replace(/[,\s₦]/g, "");
  if (!t) return null;
  const x = Number(t);
  return Number.isFinite(x) && x >= 0 ? Math.round(x * 100) : NaN;
};

async function guard(perm: Permission | null, fn: (u: AdminUser, ip: string) => Promise<R | void>): Promise<R> {
  try {
    const u = await getUser();
    if (!u) return bad("Your session has expired. Please sign in again.");
    if (perm && !can(u, perm)) return bad("You do not have permission to do that.");
    return (await fn(u, await clientIp())) ?? good();
  } catch (e: any) {
    if (typeof e?.digest === "string" && (e.digest.startsWith("NEXT_REDIRECT") || e.digest.startsWith("NEXT_NOT_FOUND"))) throw e;
    if (e instanceof AppError) return bad(e.message);
    if (e?.code === "23505") return bad("That value is already in use. Choose a different one.");
    console.error("[admin action]", e);
    return bad("Something went wrong. Please try again.");
  }
}
const actor = (u: AdminUser) => ({ id: u.id, name: u.name });
const refreshOrder = (id: number) => { revalidatePath(`/admin/orders/${id}`); revalidatePath("/admin/orders"); revalidatePath("/admin"); revalidatePath("/"); };

// =============================================================== auth
export async function loginAction(fd: FormData): Promise<R> {
  const email = s(fd, "email").toLowerCase();
  const password = String(fd.get("password") ?? "");
  const ip = await clientIp();
  if (!(await rateLimit(`login:ip:${ip}`, 20, 600)) || !(await rateLimit(`login:em:${email}`, 8, 900))) {
    return bad("Too many sign-in attempts. Please wait 15 minutes and try again.");
  }
  const user = await one<any>("SELECT * FROM admin_users WHERE email=$1", [email]);
  // Compare against a dummy hash when the account does not exist so timing does not reveal valid emails.
  const hash = user?.password_hash ?? "$2a$10$CwTycUXWue0Thq9StjUM0uJ8.vQ8bq0Z6JQmQdQ0r9yT5c8x7y1eS";
  const match = await bcrypt.compare(password, hash);
  if (!user || !user.is_active || !match) {
    await audit({ id: null, name: email || "unknown" }, "login_failed", "admin_user", user?.id ?? "", undefined, ip);
    return bad("That email and password do not match.");
  }
  await q("UPDATE admin_users SET last_login_at=now() WHERE id=$1", [user.id]);
  await createSession(user);
  await audit({ id: user.id, name: user.name }, "login", "admin_user", user.id, undefined, ip);
  const role = (user.role in ROLES ? user.role : "checkin") as keyof typeof ROLES;
  redirect(ROLES[role].perms.includes("dashboard.view") ? "/admin" : "/admin/scanner");
}

export async function logoutAction() {
  const u = await getUser();
  if (u) await audit(actor(u), "logout", "admin_user", u.id);
  await destroySession();
  redirect("/admin/login?out=1");
}

export async function forgotPasswordAction(fd: FormData): Promise<R> {
  const email = s(fd, "email").toLowerCase();
  const ip = await clientIp();
  if (!(await rateLimit(`forgot:ip:${ip}`, 6, 900)) || !(await rateLimit(`forgot:em:${email}`, 3, 900))) return bad("Too many requests. Please wait a few minutes.");
  const user = await one<any>("SELECT id, name, email FROM admin_users WHERE email=$1 AND is_active", [email]);
  if (user) {
    const token = randomToken(32);
    await q("INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES ($1,$2, now() + interval '1 hour')", [user.id, sha256(token)]);
    await emailPasswordReset(user.email, user.name, `${siteUrl()}/admin/reset/${token}`);
    await audit({ id: user.id, name: user.name }, "password_reset_requested", "admin_user", user.id, undefined, ip);
  }
  return good("If that email belongs to an admin account, we have sent a reset link. It works for one hour.");
}

export async function resetPasswordAction(fd: FormData): Promise<R> {
  const token = s(fd, "token");
  const pw = String(fd.get("password") ?? "");
  if (pw.length < 10) return bad("Use at least 10 characters for your password.");
  if (pw !== String(fd.get("confirm") ?? "")) return bad("The two passwords do not match.");
  const row = await one<any>("SELECT id, user_id FROM password_resets WHERE token_hash=$1 AND used_at IS NULL AND expires_at > now()", [sha256(token)]);
  if (!row) return bad("This reset link has expired or was already used. Request a new one.");
  const hash = await bcrypt.hash(pw, 10);
  await q("UPDATE admin_users SET password_hash=$2, session_version=session_version+1, updated_at=now() WHERE id=$1", [row.user_id, hash]);
  await q("UPDATE password_resets SET used_at=now() WHERE id=$1", [row.id]);
  await audit({ id: row.user_id, name: "user" }, "password_reset_completed", "admin_user", row.user_id);
  return good("Password updated. You can sign in now.");
}

export async function changePasswordAction(fd: FormData): Promise<R> {
  return guard(null, async (u) => {
    const row = await one<any>("SELECT password_hash FROM admin_users WHERE id=$1", [u.id]);
    if (!(await bcrypt.compare(String(fd.get("current") ?? ""), row.password_hash))) return bad("Your current password is not correct.");
    const pw = String(fd.get("password") ?? "");
    if (pw.length < 10) return bad("Use at least 10 characters for your new password.");
    if (pw !== String(fd.get("confirm") ?? "")) return bad("The two new passwords do not match.");
    await q("UPDATE admin_users SET password_hash=$2, updated_at=now() WHERE id=$1", [u.id, await bcrypt.hash(pw, 10)]);
    await audit(actor(u), "password_changed", "admin_user", u.id);
    return good("Password changed.");
  });
}

// =============================================================== orders
export async function activateOrderAction(fd: FormData): Promise<R> {
  return guard("orders.activate", async (u, ip) => {
    const id = n(fd, "orderId");
    if (!b(fd, "confirm")) return bad("Tick the box to confirm you have checked the payment in the bank account.");
    const amount = naira(s(fd, "amount"));
    if (Number.isNaN(amount)) return bad("Enter the amount received as a number.");
    const res = await activateOrder(id, actor(u), {
      paymentReference: s(fd, "paymentReference"), notes: s(fd, "notes"), amountReceivedKobo: amount, override: b(fd, "override"), force: b(fd, "force"),
    });
    refreshOrder(id);
    if (res.already) return good("This order was already active. Nothing was changed.");
    await audit(actor(u), "order_activated", "order", id, { payment_reference: s(fd, "paymentReference"), amount_kobo: amount, override: b(fd, "override") }, ip);
    // Activation is already saved. A failed email never undoes it, and can be resent.
    const mail = await emailTickets(id);
    refreshOrder(id);
    return mail.ok ? good("Order activated and tickets emailed to the purchaser.") : good(`Order activated. The ticket email could not be sent (${mail.error}). Use Resend tickets once email works.`);
  });
}

export async function cancelOrderAction(fd: FormData): Promise<R> {
  return guard("orders.cancel", async (u, ip) => {
    const id = n(fd, "orderId");
    const reason = s(fd, "reason");
    const res = await cancelOrder(id, actor(u), reason);
    refreshOrder(id);
    if (res.already) return good("This order was already cancelled.");
    await audit(actor(u), "order_cancelled", "order", id, { reason }, ip);
    if (b(fd, "notify")) await emailCancelled(id).catch(() => {});
    return good("Order cancelled. Its tickets can no longer be used.");
  });
}

export async function reopenOrderAction(fd: FormData): Promise<R> {
  return guard("orders.cancel", async (u, ip) => {
    const id = n(fd, "orderId");
    await reopenOrder(id);
    await audit(actor(u), "order_reopened", "order", id, undefined, ip);
    refreshOrder(id);
    return good("Order reopened as Pending. Verify payment to activate it again.");
  });
}

export async function addPaymentNoteAction(fd: FormData): Promise<R> {
  return guard("orders.activate", async (u) => {
    const id = n(fd, "orderId");
    const note = s(fd, "note");
    if (!note) return bad("Write a note first.");
    const stamp = new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Lagos", dateStyle: "short", timeStyle: "short" }).format(new Date());
    await q("UPDATE orders SET payment_notes = CASE WHEN payment_notes='' THEN $2 ELSE payment_notes || E'\\n' || $2 END, updated_at=now() WHERE id=$1", [id, `[${stamp}, ${u.name}] ${note}`]);
    if (s(fd, "paymentReference")) await q("UPDATE orders SET payment_reference=$2 WHERE id=$1", [id, s(fd, "paymentReference")]);
    await audit(actor(u), "payment_note_added", "order", id, { note, payment_reference: s(fd, "paymentReference") });
    refreshOrder(id);
    return good("Note saved.");
  });
}

export async function resendEmailAction(fd: FormData): Promise<R> {
  return guard("tickets.manage", async (u) => {
    const id = n(fd, "orderId");
    const kind = s(fd, "kind");
    const r = await resendEmail(kind, id);
    await audit(actor(u), "email_resent", "order", id, { kind, ok: r.ok });
    refreshOrder(id);
    return r.ok ? good("Email sent.") : bad(`Email failed: ${r.error}`);
  });
}

export async function revokeTicketAction(fd: FormData): Promise<R> {
  return guard("tickets.manage", async (u) => {
    const id = n(fd, "ticketId");
    const reason = s(fd, "reason") || "Revoked by admin";
    await revokeTicket(id, actor(u), reason);
    await audit(actor(u), "ticket_revoked", "ticket", id, { reason });
    revalidatePath("/admin", "layout");
    return good("Ticket revoked. It will be rejected at the gate.");
  });
}

export async function restoreTicketAction(fd: FormData): Promise<R> {
  return guard("tickets.manage", async (u) => {
    const id = n(fd, "ticketId");
    await restoreTicket(id);
    await audit(actor(u), "ticket_restored", "ticket", id);
    revalidatePath("/admin", "layout");
    return good("Ticket restored.");
  });
}

export async function updateAttendeeAction(fd: FormData): Promise<R> {
  return guard("attendees.edit", async (u) => {
    const id = n(fd, "attendeeId");
    const name = s(fd, "name");
    if (name.length < 2 || name.length > 80) return bad("Enter a full name (2 to 80 characters).");
    const before = await one<any>("SELECT full_name, order_id FROM attendees WHERE id=$1", [id]);
    if (!before) return bad("Attendee not found.");
    await q("UPDATE attendees SET full_name=$2, updated_at=now() WHERE id=$1", [id, name]);
    await audit(actor(u), "attendee_updated", "attendee", id, { before: before.full_name, after: name });
    revalidatePath("/admin", "layout");
    return good("Name updated. Download the ticket again to get the corrected PDF.");
  });
}

export type WalkInInput = {
  purchaser: { name: string; email: string; phone: string };
  attendees: { name: string }[];
  tickets: { activityId: number; attendeeIndex: number }[];
  markPaid: boolean;
  method: "cash" | "bank_transfer";
  paymentReference: string;
};

export async function createWalkInOrderAction(input: WalkInInput): Promise<R & { orderId?: number }> {
  const r = await guard("orders.create", async (u, ip) => {
    const { order } = await createOrder({ purchaser: input.purchaser, attendees: input.attendees, tickets: input.tickets }, "admin");
    const row = await one<any>("SELECT id FROM orders WHERE reference=$1", [order.reference]);
    await audit(actor(u), "order_created_by_admin", "order", row.id, { reference: order.reference, total_kobo: order.total_kobo }, ip);
    let msg = `Order ${order.reference} created (${formatNaira(order.total_kobo)}).`;
    if (input.markPaid) {
      await q("UPDATE orders SET payment_method=$2 WHERE id=$1", [row.id, input.method]);
      await activateOrder(row.id, actor(u), { paymentReference: input.paymentReference, notes: `Walk-in order, paid by ${input.method === "cash" ? "cash" : "transfer"}.`, amountReceivedKobo: order.total_kobo });
      await audit(actor(u), "order_activated", "order", row.id, { walk_in: true });
      if (input.purchaser.email) {
        const mail = await emailTickets(row.id);
        msg += mail.ok ? " Tickets emailed." : " Tickets are active but the email failed.";
      } else msg += " Tickets are active. Download them from the order page.";
    } else if (input.purchaser.email) {
      await emailNewOrderToOrganizer(row.id).catch(() => {});
    }
    refreshOrder(row.id);
    return { ok: true, message: msg, orderId: row.id } as R & { orderId: number };
  });
  return r as R & { orderId?: number };
}

// =============================================================== activities
export async function saveActivityAction(fd: FormData): Promise<R> {
  return guard("activities.manage", async (u, ip) => {
    const ev = await getCurrentEvent();
    if (!ev) return bad("No event configured.");
    const id = n(fd, "id") || null;
    const name = s(fd, "name");
    if (name.length < 2) return bad("Enter an activity name.");
    const price = naira(s(fd, "price"));
    if (price == null || Number.isNaN(price)) return bad("Enter the ticket price in naira, for example 15000.");
    if (price > 2_000_000_00) return bad("That price is too high.");
    const capRaw = s(fd, "capacity");
    const capacity = capRaw === "" ? null : Math.floor(Number(capRaw));
    if (capacity !== null && (!Number.isFinite(capacity) || capacity < 0)) return bad("Capacity must be a whole number, or empty for unlimited.");
    const slug = slugify(s(fd, "slug") || name) || "activity";
    const vals = [
      name, slug, s(fd, "short_description"), s(fd, "full_description"), s(fd, "bring_note"), s(fd, "image_url"), price, capacity,
      b(fd, "show_remaining"), fromLagosInput(s(fd, "sales_start_at")), fromLagosInput(s(fd, "sales_end_at")), b(fd, "is_active"),
      Number.isFinite(n(fd, "display_order")) ? Math.floor(n(fd, "display_order")) : 0,
    ];
    let msg = "Activity saved.";
    if (id) {
      const before = await one<any>("SELECT name, price_kobo, capacity, is_active FROM activities WHERE id=$1", [id]);
      await q(
        `UPDATE activities SET name=$1, slug=$2, short_description=$3, full_description=$4, bring_note=$5, image_url=$6, price_kobo=$7, capacity=$8,
           show_remaining=$9, sales_start_at=$10, sales_end_at=$11, is_active=$12, display_order=$13, updated_at=now() WHERE id=$14`,
        [...vals, id]
      );
      await audit(actor(u), "activity_updated", "activity", id, { before, after: { name, price_kobo: price, capacity, is_active: b(fd, "is_active") } }, ip);
      if (capacity !== null) {
        const r = await one<any>(
          `SELECT count(*)::int AS n FROM tickets t JOIN orders o ON o.id=t.order_id WHERE t.activity_id=$1 AND (o.status='active' OR (o.status='pending' AND (o.expires_at IS NULL OR o.expires_at>now())))`, [id]);
        if (r.n > capacity) msg += ` Note: ${r.n} spaces are already taken, which is more than the new capacity. No new tickets can be sold.`;
      }
    } else {
      const created = await one<any>(
        `INSERT INTO activities (name, slug, short_description, full_description, bring_note, image_url, price_kobo, capacity, show_remaining, sales_start_at, sales_end_at, is_active, display_order, event_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING id`,
        [...vals, ev.id]
      );
      await audit(actor(u), "activity_created", "activity", created.id, { name, price_kobo: price, capacity }, ip);
      revalidatePath("/", "layout");
      redirect(`/admin/activities/${created.id}?created=1`);
    }
    revalidatePath("/", "layout");
    return good(msg);
  });
}

export async function archiveActivityAction(fd: FormData): Promise<R> {
  return guard("activities.manage", async (u) => {
    const id = n(fd, "id");
    const used = await one<any>("SELECT count(*)::int AS n FROM tickets WHERE activity_id=$1", [id]);
    if (used.n > 0) {
      await q("UPDATE activities SET is_archived=true, is_active=false, updated_at=now() WHERE id=$1", [id]);
    } else {
      await q("DELETE FROM activities WHERE id=$1", [id]);
    }
    await audit(actor(u), used.n > 0 ? "activity_archived" : "activity_deleted", "activity", id);
    revalidatePath("/", "layout");
    redirect("/admin/activities");
  });
}

// =============================================================== content & settings
async function moveRow(table: "carousel_slides" | "faqs" | "activities", id: number, dir: -1 | 1) {
  const ev = await getCurrentEvent();
  const rows = await q<{ id: number }>(`SELECT id FROM ${table} WHERE event_id=$1 ${table === "activities" ? "AND NOT is_archived" : ""} ORDER BY display_order, id`, [ev!.id]);
  const i = rows.findIndex((r) => r.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= rows.length) return;
  [rows[i], rows[j]] = [rows[j], rows[i]];
  for (let k = 0; k < rows.length; k++) await q(`UPDATE ${table} SET display_order=$2 WHERE id=$1`, [rows[k].id, k]);
}

export async function moveItemAction(fd: FormData): Promise<R> {
  return guard("content.manage", async () => {
    const table = s(fd, "table");
    if (!["carousel_slides", "faqs", "activities"].includes(table)) return bad("Unknown list.");
    await moveRow(table as any, n(fd, "id"), n(fd, "dir") < 0 ? -1 : 1);
    revalidatePath("/", "layout");
    return good();
  });
}

export async function saveSlideAction(fd: FormData): Promise<R> {
  return guard("content.manage", async (u) => {
    const ev = await getCurrentEvent();
    const id = n(fd, "id") || null;
    const image = s(fd, "image_url");
    if (!image) return bad("Upload an image for this slide.");
    const cta = s(fd, "cta_href");
    if (cta && !/^(\/|#|https?:\/\/)/.test(cta)) return bad("The link must start with /, # or https://");
    if (id) {
      await q("UPDATE carousel_slides SET image_url=$2, alt=$3, caption=$4, cta_label=$5, cta_href=$6, is_active=$7 WHERE id=$1", [id, image, s(fd, "alt"), s(fd, "caption"), s(fd, "cta_label"), cta, b(fd, "is_active")]);
    } else {
      const max = await one<any>("SELECT COALESCE(max(display_order),-1)+1 AS o FROM carousel_slides WHERE event_id=$1", [ev!.id]);
      await q("INSERT INTO carousel_slides (event_id, image_url, alt, caption, cta_label, cta_href, display_order, is_active) VALUES ($1,$2,$3,$4,$5,$6,$7,true)", [ev!.id, image, s(fd, "alt"), s(fd, "caption"), s(fd, "cta_label"), cta, max.o]);
    }
    await audit(actor(u), id ? "slide_updated" : "slide_added", "carousel", id ?? "");
    revalidatePath("/", "layout"); revalidatePath("/admin/content");
    return good(id ? "Slide saved." : "Slide added.");
  });
}

export async function deleteItemAction(fd: FormData): Promise<R> {
  return guard("content.manage", async (u) => {
    const table = s(fd, "table");
    if (!["carousel_slides", "faqs"].includes(table)) return bad("Unknown list.");
    await q(`DELETE FROM ${table} WHERE id=$1`, [n(fd, "id")]);
    await audit(actor(u), `${table}_deleted`, table, n(fd, "id"));
    revalidatePath("/", "layout"); revalidatePath("/admin/content");
    return good("Deleted.");
  });
}

export async function saveFaqAction(fd: FormData): Promise<R> {
  return guard("content.manage", async (u) => {
    const ev = await getCurrentEvent();
    const id = n(fd, "id") || null;
    const question = s(fd, "question");
    const answer = s(fd, "answer");
    if (!question || !answer) return bad("Enter both a question and an answer.");
    if (id) await q("UPDATE faqs SET question=$2, answer=$3 WHERE id=$1", [id, question, answer]);
    else {
      const max = await one<any>("SELECT COALESCE(max(display_order),-1)+1 AS o FROM faqs WHERE event_id=$1", [ev!.id]);
      await q("INSERT INTO faqs (event_id, question, answer, display_order) VALUES ($1,$2,$3,$4)", [ev!.id, question, answer, max.o]);
    }
    await audit(actor(u), id ? "faq_updated" : "faq_added", "faq", id ?? "");
    revalidatePath("/", "layout"); revalidatePath("/admin/content");
    return good(id ? "FAQ saved." : "FAQ added.");
  });
}

export async function saveEventAction(fd: FormData): Promise<R> {
  return guard("content.manage", async (u, ip) => {
    const ev = await getCurrentEvent();
    if (!ev) return bad("No event configured.");
    const date = s(fd, "event_date");
    if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) return bad("Enter a valid event date.");
    const time = (k: string) => (/^\d{2}:\d{2}$/.test(s(fd, k)) ? s(fd, k) : "");
    if (!s(fd, "name")) return bad("The event needs a name.");
    await q(
      `UPDATE events SET name=$2, edition=$3, theme=$4, tagline=$5, description=$6, about=$7, event_date=$8, start_time=$9, end_time=$10,
         venue_name=$11, venue_address=$12, map_url=$13, updated_at=now() WHERE id=$1`,
      [ev.id, s(fd, "name"), s(fd, "edition"), s(fd, "theme"), s(fd, "tagline"), String(fd.get("description") ?? "").trim(), String(fd.get("about") ?? "").trim(), date || null, time("start_time"), time("end_time"), s(fd, "venue_name"), s(fd, "venue_address"), s(fd, "map_url")]
    );
    await audit(actor(u), "event_updated", "event", ev.id, { date, venue: s(fd, "venue_name") }, ip);
    revalidatePath("/", "layout");
    return good("Event details saved.");
  });
}

export async function saveRegistrationAction(fd: FormData): Promise<R> {
  return guard("content.manage", async (u, ip) => {
    const ev = await getCurrentEvent();
    if (!ev) return bad("No event configured.");
    const opens = fromLagosInput(s(fd, "registration_opens_at"));
    const closes = fromLagosInput(s(fd, "registration_closes_at"));
    if (opens && closes && opens >= closes) return bad("The opening time must be before the closing time.");
    const hold = Math.max(0, Math.floor(n(fd, "pending_hold_minutes") || 0));
    await q(
      "UPDATE events SET registration_enabled=$2, registration_opens_at=$3, registration_closes_at=$4, closed_message=$5, pending_hold_minutes=$6, updated_at=now() WHERE id=$1",
      [ev.id, b(fd, "registration_enabled"), opens, closes, s(fd, "closed_message") || "Registration is now closed.", hold]
    );
    await audit(actor(u), "registration_updated", "event", ev.id, { enabled: b(fd, "registration_enabled"), closes: closes?.toISOString(), hold }, ip);
    revalidatePath("/", "layout");
    return good("Registration settings saved.");
  });
}

async function saveSettings(perm: Permission, fd: FormData, keys: string[], action: string, message: string, validate?: () => string | null): Promise<R> {
  return guard(perm, async (u, ip) => {
    const err = validate?.();
    if (err) return bad(err);
    const before = await getSettings();
    const changed: Record<string, { before: string; after: string }> = {};
    for (const k of keys) {
      const v = String(fd.get(k) ?? "").trim();
      if ((before[k] ?? "") !== v) changed[k] = { before: k.includes("account") ? "(hidden)" : before[k] ?? "", after: k.includes("account") ? "(hidden)" : v };
      await q("INSERT INTO site_settings (key, value, updated_at) VALUES ($1,$2,now()) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value, updated_at=now()", [k, v]);
    }
    await audit(actor(u), action, "settings", "", { changed: Object.keys(changed), ...(action === "payment_details_updated" ? {} : { changed_values: changed }) }, ip);
    revalidatePath("/", "layout");
    return good(message);
  });
}

export async function savePaymentAction(fd: FormData): Promise<R> {
  return saveSettings("settings.manage", fd, ["bank_name", "account_name", "account_number"], "payment_details_updated", "Payment details saved.", () => {
    if (!s(fd, "account_number") || !s(fd, "account_name") || !s(fd, "bank_name")) return "Bank name, account name and account number are all required.";
    return null;
  });
}
export async function saveContactAction(fd: FormData): Promise<R> {
  return saveSettings("settings.manage", fd, ["contact_email", "notify_email", "whatsapp_number", "whatsapp_message", "brand_name"], "contact_updated", "Contact settings saved.", () => {
    const num = s(fd, "whatsapp_number").replace(/\D/g, "");
    if (num.length < 10) return "Enter a valid WhatsApp number.";
    if (!/^\S+@\S+\.\S+$/.test(s(fd, "notify_email"))) return "Enter a valid notification email.";
    return null;
  });
}
export async function saveEmailSettingsAction(fd: FormData): Promise<R> {
  return saveSettings("settings.manage", fd, ["email_signature", "ticket_instructions"], "email_settings_updated", "Saved.");
}
export async function saveSiteTextAction(fd: FormData): Promise<R> {
  return saveSettings("content.manage", fd, ["footer_text", "registration_help", "terms", "privacy", "carousel_interval", "logo_url"], "site_text_updated", "Website text saved.");
}

export async function sendTestEmailAction(): Promise<R> {
  return guard("settings.manage", async (u) => {
    const settings = await getSettings();
    const to = settings.notify_email || settings.contact_email || u.email;
    const r = await sendMail({
      kind: "test", to, subject: "Test email from your event platform",
      html: `<p style="font-family:Arial,sans-serif">This is a test message. If you can read it, Gmail sending is working.</p>`,
    });
    return r.ok ? good(`Test email sent to ${to}.`) : bad(`Could not send: ${r.error}`);
  });
}

// =============================================================== users
export async function saveUserAction(fd: FormData): Promise<R> {
  return guard("users.manage", async (u, ip) => {
    const id = n(fd, "id") || null;
    const name = s(fd, "name");
    const email = s(fd, "email").toLowerCase();
    const role = s(fd, "role");
    if (name.length < 2) return bad("Enter a name.");
    if (!/^\S+@\S+\.\S+$/.test(email)) return bad("Enter a valid email address.");
    if (!(role in ROLES)) return bad("Choose a role.");
    const extra = Object.keys(PERMISSIONS).filter((p) => fd.getAll("extra").includes(p) && !(ROLES[role as keyof typeof ROLES].perms as string[]).includes(p));
    const pw = String(fd.get("password") ?? "");
    if (pw && pw.length < 10) return bad("Use at least 10 characters for the password.");
    if (id) {
      if (id === u.id && (role !== "super_admin" || !b(fd, "is_active"))) return bad("You cannot remove your own Super Administrator access or deactivate yourself.");
      await q("UPDATE admin_users SET name=$2, email=$3, role=$4, extra_permissions=$5, is_active=$6, updated_at=now() WHERE id=$1", [id, name, email, role, extra, b(fd, "is_active")]);
      if (pw) await q("UPDATE admin_users SET password_hash=$2, session_version=session_version+1 WHERE id=$1", [id, await bcrypt.hash(pw, 10)]);
      else if (!b(fd, "is_active")) await q("UPDATE admin_users SET session_version=session_version+1 WHERE id=$1", [id]);
      await audit(actor(u), "user_updated", "admin_user", id, { role, extra, active: b(fd, "is_active"), password_changed: !!pw }, ip);
    } else {
      if (!pw) return bad("Set a password for the new user.");
      const c = await one<any>("INSERT INTO admin_users (name, email, password_hash, role, extra_permissions, is_active) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id", [name, email, await bcrypt.hash(pw, 10), role, extra, b(fd, "is_active")]);
      await audit(actor(u), "user_created", "admin_user", c.id, { role, extra }, ip);
    }
    revalidatePath("/admin/users");
    return good(id ? "User updated." : "User created.");
  });
}

// =============================================================== scanner
export type ScanPayload = { state: ScanState; ticket?: TicketInfo };

export async function scanLookupAction(input: string): Promise<{ ok: boolean; error?: string } & Partial<ScanPayload>> {
  const u = await getUser();
  if (!u || !can(u, "scanner.use")) return { ok: false, error: "Not allowed." };
  const r = await lookupTicket(input);
  if (r.state === "invalid") await q("INSERT INTO checkins (ticket_id, staff_id, result, note) VALUES (NULL,$1,'invalid',$2)", [u.id, String(input).slice(0, 12)]);
  return { ok: true, ...r };
}

export async function checkInAction(ticketId: number): Promise<{ ok: boolean; error?: string; state?: ScanState; ticket?: TicketInfo; checkedIn?: boolean }> {
  const u = await getUser();
  if (!u || !can(u, "scanner.use")) return { ok: false, error: "Not allowed." };
  try {
    const r = await checkInTicket(ticketId, u.id);
    if (r.ok) await audit(actor(u), "check_in", "ticket", ticketId, { ticket: r.ticket.reference });
    return { ok: true, checkedIn: r.ok, state: r.state, ticket: r.ticket };
  } catch (e) {
    if (e instanceof AppError) return { ok: false, error: e.message };
    console.error("[checkin]", e);
    return { ok: false, error: "Could not check in. Try again." };
  }
}

export async function searchTicketsAction(term: string) {
  const u = await getUser();
  if (!u || !can(u, "scanner.use")) return [];
  return searchTickets(term);
}

export async function undoCheckInAction(fd: FormData): Promise<R> {
  return guard("tickets.manage", async (u) => {
    const id = n(fd, "ticketId");
    await undoCheckIn(id, u.id);
    await audit(actor(u), "check_in_undone", "ticket", id);
    revalidatePath("/admin", "layout");
    return good("Check-in reversed. The ticket can be scanned again.");
  });
}
