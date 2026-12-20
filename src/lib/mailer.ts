import nodemailer from "nodemailer";
import { q, one } from "./db";
import { escapeHtml as h, formatDateTime, formatEventDate, formatNaira, formatTimeRange, fillTemplate, whatsappLink } from "./format";
import { getCurrentEvent, getSettings, type EventRow, type Settings } from "./settings";
import { getOrderById, type OrderFull } from "./orders";
import { orderPdfPath, ticketPdfPath } from "./tickets";
import { siteUrl } from "./crypto";
import { buildTicketsPdf } from "./pdf";
import { LOGO_PNG_B64 } from "./assets.generated";
import { firstName, unsubUrl } from "./newsletter";

type Attachment = { filename: string; content: Buffer | Uint8Array; contentType?: string; cid?: string };

function transport() {
  const host = process.env.SMTP_HOST || "smtp.gmail.com";
  const port = Number(process.env.SMTP_PORT || 465);
  const secure = process.env.SMTP_SECURE ? process.env.SMTP_SECURE === "true" : port === 465;
  const user = process.env.GMAIL_USER;
  const pass = (process.env.GMAIL_APP_PASSWORD || "").replace(/\s+/g, "");
  if (!process.env.SMTP_HOST && (!user || !pass)) return null;
  return nodemailer.createTransport({
    host, port, secure,
    ignoreTLS: !secure && !!process.env.SMTP_HOST && process.env.SMTP_IGNORE_TLS === "true",
    auth: user && pass ? { user, pass } : undefined,
    connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 25_000,
  });
}

export async function sendMail(o: {
  kind: string; to: string; subject: string; html: string; text?: string; attachments?: Attachment[]; orderId?: number | null;
}): Promise<{ ok: boolean; error?: string }> {
  const log = await one<{ id: number }>(
    "INSERT INTO email_log (order_id, kind, to_email, subject, status, attempts) VALUES ($1,$2,$3,$4,'queued',1) RETURNING id",
    [o.orderId ?? null, o.kind, o.to, o.subject]
  );
  try {
    const t = transport();
    if (!t) throw new Error("Email is not configured. Set GMAIL_USER and GMAIL_APP_PASSWORD.");
    const fromName = process.env.MAIL_FROM_NAME || "Pleasant Art World";
    const from = process.env.GMAIL_USER || "no-reply@localhost";
    const settings = await getSettings();
    await t.sendMail({
      from: `"${fromName}" <${from}>`,
      to: o.to,
      replyTo: settings.contact_email || from,
      subject: o.subject,
      html: o.html,
      text: o.text,
      attachments: o.attachments?.map((a) => ({ ...a, content: Buffer.from(a.content) })),
    });
    await q("UPDATE email_log SET status='sent', sent_at=now(), error='' WHERE id=$1", [log!.id]);
    return { ok: true };
  } catch (e: any) {
    const msg = String(e?.message || e).slice(0, 500);
    console.error("[mail] failed", o.kind, o.to, msg);
    await q("UPDATE email_log SET status='failed', error=$2 WHERE id=$1", [log!.id, msg]);
    return { ok: false, error: msg };
  }
}

// ---------------------------------------------------------------- layout
const logoAttachment = (): Attachment => ({ filename: "logo.png", content: Buffer.from(LOGO_PNG_B64, "base64"), cid: "logo", contentType: "image/png" });

function layout(ev: EventRow | null, settings: Settings, title: string, inner: string): string {
  const brand = h(settings.brand_name || "Pleasant Art World");
  const evName = ev ? `${h(ev.name)}${ev.edition ? ", " + h(ev.edition) : ""}` : brand;
  return `<!doctype html><html><body style="margin:0;background:#F7F4F0;">
<div style="background:#F7F4F0;padding:24px 12px;font-family:Arial,Helvetica,sans-serif;color:#211D24;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:580px;margin:0 auto;">
<tr><td bgcolor="#702477" style="background:#702477;background-image:linear-gradient(135deg,#702477,#A832A8);border-radius:18px 18px 0 0;padding:22px 24px;">
<table role="presentation" cellpadding="0" cellspacing="0"><tr>
<td style="padding-right:14px;"><img src="cid:logo" width="56" height="56" alt="${brand}" style="display:block;background:#fff;border-radius:14px;padding:5px;width:56px;height:56px;object-fit:contain;"></td>
<td><div style="color:#F3D3F0;font-size:12px;">${brand}</div><div style="color:#fff;font-size:20px;font-weight:bold;line-height:1.25;">${evName}</div></td>
</tr></table></td></tr>
<tr><td style="background:#ffffff;padding:26px 24px 28px;border-radius:0 0 18px 18px;border:1px solid #E7E0E7;border-top:0;">
<h1 style="margin:0 0 14px;font-size:20px;line-height:1.3;color:#702477;">${title}</h1>
${inner}
</td></tr>
<tr><td style="padding:16px 8px;text-align:center;font-size:12px;color:#706A72;line-height:1.6;">
${h(settings.footer_text || "")}<br>Questions? WhatsApp ${h(settings.whatsapp_number || "")} or email <a href="mailto:${h(settings.contact_email || "")}" style="color:#702477;">${h(settings.contact_email || "")}</a>
</td></tr></table></div></body></html>`;
}

const p = (s: string) => `<p style="margin:0 0 14px;font-size:15px;line-height:1.6;">${s}</p>`;
const btn = (href: string, label: string) =>
  `<p style="margin:18px 0;"><a href="${href}" style="display:inline-block;background:#A832A8;color:#ffffff;text-decoration:none;font-weight:bold;font-size:15px;padding:13px 22px;border-radius:999px;">${label}</a></p>`;
const box = (inner: string) => `<div style="background:#F8F1FA;border:1px solid #E6D4EA;border-radius:14px;padding:16px 18px;margin:0 0 16px;">${inner}</div>`;
const kv = (rows: [string, string][]) =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:14px;line-height:1.5;">${rows
    .map(([k, v]) => `<tr><td style="padding:3px 12px 3px 0;color:#706A72;vertical-align:top;white-space:nowrap;">${k}</td><td style="padding:3px 0;font-weight:bold;">${v}</td></tr>`)
    .join("")}</table>`;

function orderTable(o: OrderFull): string {
  const byAttendee = o.attendees
    .map((a) => {
      const acts = o.tickets.filter((t) => t.attendee_id === a.id).map((t) => h(t.activity_name)).join(", ");
      return `<tr><td style="padding:6px 0;border-bottom:1px solid #EFE6F1;font-size:14px;"><b>${h(a.full_name)}</b><br><span style="color:#706A72;">${acts}</span></td></tr>`;
    })
    .join("");
  const items = o.items
    .map((i) => `<tr><td style="padding:3px 0;font-size:14px;">${h(i.name)} × ${i.qty}</td><td align="right" style="padding:3px 0;font-size:14px;">${formatNaira(i.line_kobo)}</td></tr>`)
    .join("");
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${byAttendee}</table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:10px;">${items}
<tr><td style="padding:8px 0 0;font-size:15px;font-weight:bold;border-top:2px solid #E6D4EA;">Total</td><td align="right" style="padding:8px 0 0;font-size:15px;font-weight:bold;border-top:2px solid #E6D4EA;">${formatNaira(o.total_kobo)}</td></tr></table>`;
}

function eventLine(ev: EventRow | null) {
  if (!ev) return "";
  return `${h(formatEventDate(ev.event_date))}, ${h(formatTimeRange(ev.start_time, ev.end_time))} at ${h(ev.venue_name)}${ev.venue_address ? ", " + h(ev.venue_address) : ""}`;
}

async function ctx(orderId: number) {
  const [o, ev, settings] = await Promise.all([getOrderById(orderId), getCurrentEvent(), getSettings()]);
  if (!o) throw new Error("Order not found");
  return { o, ev, settings, base: siteUrl() };
}

// ---------------------------------------------------------------- emails
export async function emailNewOrderToOrganizer(orderId: number) {
  const { o, ev, settings, base } = await ctx(orderId);
  const to = settings.notify_email || settings.contact_email;
  if (!to) return { ok: false, error: "No notification email set" };
  const wa = whatsappLink(o.purchaser_phone.replace(/^\+/, ""), `Hello ${o.purchaser_name}, this is Pleasant Art World about your order ${o.reference}.`);
  const html = layout(ev, settings, `New order ${h(o.reference)}`,
    p(`A new order is waiting for payment verification.`) +
    box(kv([
      ["Order code", h(o.reference)],
      ["Placed", h(formatDateTime(o.created_at))],
      ["Status", "Pending"],
      ["Purchaser", h(o.purchaser_name)],
      ["Phone", `<a href="tel:${h(o.purchaser_phone)}" style="color:#702477;">${h(o.purchaser_phone)}</a> (<a href="${wa}" style="color:#702477;">WhatsApp</a>)`],
      ["Email", h(o.purchaser_email)],
      ["Amount to confirm", formatNaira(o.total_kobo)],
    ])) +
    p(`<b>Attendees and activities</b>`) + orderTable(o) +
    btn(`${base}/admin/orders/${o.id}`, "Open order in dashboard") +
    p(`<span style="color:#706A72;font-size:13px;">Check the bank credit for ${formatNaira(o.total_kobo)} with narration ${h(o.reference)} before activating.</span>`));
  return sendMail({
    kind: "organizer_new_order", to, subject: `New order ${o.reference}: ${formatNaira(o.total_kobo)} from ${o.purchaser_name}`,
    html, text: `New order ${o.reference} from ${o.purchaser_name} (${o.purchaser_phone}), ${formatNaira(o.total_kobo)}. Open: ${base}/admin/orders/${o.id}`,
    attachments: [logoAttachment()], orderId: o.id,
  });
}

export async function emailOrderCreated(orderId: number) {
  const { o, ev, settings, base } = await ctx(orderId);
  if (!o.purchaser_email) return { ok: false, error: "No customer email" };
  const msg = fillTemplate(settings.whatsapp_message || "", { ref: o.reference, amount: formatNaira(o.total_kobo), name: o.purchaser_name });
  const html = layout(ev, settings, `We have your order, ${h(o.purchaser_name.split(" ")[0])}`,
    p(`Thanks for registering! Your order code is <b style="font-size:17px;color:#702477;">${h(o.reference)}</b>. Your tickets are not active until we confirm your payment.`) +
    p(`<b>To pay</b>`) +
    box(kv([
      ["Amount", formatNaira(o.total_kobo)],
      ["Bank", h(settings.bank_name || "")],
      ["Account name", h(settings.account_name || "")],
      ["Account number", h(settings.account_number || "")],
      ["Narration", h(o.reference)],
    ])) +
    p(`After you transfer, send your receipt to us on WhatsApp so we can verify it quickly.`) +
    btn(whatsappLink(settings.whatsapp_number || "", msg), "Send receipt on WhatsApp") +
    p(`<b>Your order</b>`) + orderTable(o) +
    p(`<br>${eventLine(ev)}`) +
    btn(`${base}/track?ref=${encodeURIComponent(o.reference)}`, "Track your ticket") +
    p(`<span style="color:#706A72;font-size:13px;">${h(settings.email_signature || "").replace(/\n/g, "<br>")}</span>`));
  return sendMail({ kind: "order_created", to: o.purchaser_email, subject: `Order ${o.reference}: how to complete your payment`, html, attachments: [logoAttachment()], orderId: o.id });
}

function fileSafe(s: string) {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9 ._-]+/g, "").replace(/\s+/g, " ").trim().slice(0, 50) || "ticket";
}

export async function emailTickets(orderId: number, kind: "tickets" | "tickets_resend" = "tickets") {
  const { o, ev, settings, base } = await ctx(orderId);
  if (o.status !== "active") return { ok: false, error: "Order is not active" };
  if (!o.purchaser_email) return { ok: false, error: "No customer email on this order" };
  if (!ev) return { ok: false, error: "No event" };
  const live = o.tickets.filter((t) => t.status === "valid" || t.status === "checked_in");
  const attachments: Attachment[] = [logoAttachment()];
  for (const t of live) {
    const pdf = await buildTicketsPdf(
      [{ uid: t.uid, reference: t.reference, order_reference: o.reference, attendee_name: t.attendee_name, activity_name: t.activity_name }],
      ev, settings, base
    );
    attachments.push({ filename: `Ticket - ${fileSafe(t.activity_name)} - ${fileSafe(t.attendee_name)} - ${t.reference}.pdf`, content: pdf, contentType: "application/pdf" });
  }
  const links = live
    .map((t) => `<li style="margin:4px 0;"><a href="${base}${ticketPdfPath(t.uid)}" style="color:#702477;">${h(t.attendee_name)}: ${h(t.activity_name)}</a> <span style="color:#706A72;">(${h(t.reference)})</span></li>`)
    .join("");
  const html = layout(ev, settings, `Your tickets are ready`,
    p(`Hi ${h(o.purchaser_name.split(" ")[0])}, we have confirmed your payment for order <b>${h(o.reference)}</b>. Your tickets are attached to this email, one for each person and activity.`) +
    box(kv([["Date", h(formatEventDate(ev.event_date))], ["Time", h(formatTimeRange(ev.start_time, ev.end_time))], ["Venue", h(ev.venue_name) + (ev.venue_address ? ", " + h(ev.venue_address) : "")]])) +
    p(`<b>Tickets</b>`) + `<ul style="margin:0 0 14px;padding-left:20px;font-size:14px;line-height:1.6;">${links}</ul>` +
    p(`${h(settings.ticket_instructions || "")} Each QR code works once, so please don't share your tickets publicly.`) +
    btn(`${base}/track?ref=${encodeURIComponent(o.reference)}`, "View or download tickets online") +
    p(`<span style="color:#706A72;font-size:13px;">${h(settings.email_signature || "").replace(/\n/g, "<br>")}</span>`));
  return sendMail({
    kind, to: o.purchaser_email, subject: `Your tickets for ${ev.name}${ev.edition ? " " + ev.edition : ""} (order ${o.reference})`,
    html, attachments, orderId: o.id, text: `Your payment for order ${o.reference} is confirmed. Download your tickets: ${base}/track?ref=${o.reference}`,
  });
}

export async function emailCancelled(orderId: number) {
  const { o, ev, settings } = await ctx(orderId);
  if (!o.purchaser_email) return { ok: false, error: "No customer email" };
  const html = layout(ev, settings, `Order ${h(o.reference)} was cancelled`,
    p(`Hi ${h(o.purchaser_name.split(" ")[0])}, your order <b>${h(o.reference)}</b> has been cancelled and its tickets are no longer valid.`) +
    (o.cancellation_reason ? box(kv([["Reason", h(o.cancellation_reason)]])) : "") +
    p(`If you think this is a mistake, or you have already paid, please contact us on WhatsApp ${h(settings.whatsapp_number || "")} or reply to this email.`));
  return sendMail({ kind: "order_cancelled", to: o.purchaser_email, subject: `Order ${o.reference} cancelled`, html, attachments: [logoAttachment()], orderId: o.id });
}

export async function emailReceiptUploaded(orderId: number) {
  const { o, ev, settings, base } = await ctx(orderId);
  const to = settings.notify_email || settings.contact_email;
  if (!to) return { ok: false, error: "No notification email set" };
  const html = layout(ev, settings, `Receipt uploaded for ${h(o.reference)}`,
    p(`${h(o.purchaser_name)} uploaded a payment receipt for order <b>${h(o.reference)}</b> (${formatNaira(o.total_kobo)}).`) +
    btn(`${base}/admin/orders/${o.id}`, "Review receipt and verify payment"));
  return sendMail({ kind: "organizer_receipt", to, subject: `Receipt uploaded: ${o.reference}`, html, attachments: [logoAttachment()], orderId: o.id });
}

export async function emailPasswordReset(to: string, name: string, link: string) {
  const settings = await getSettings();
  const ev = await getCurrentEvent();
  const html = layout(ev, settings, `Reset your admin password`,
    p(`Hi ${h(name)}, use the button below to choose a new password. The link works for one hour and can be used once.`) +
    btn(link, "Choose a new password") +
    p(`<span style="color:#706A72;font-size:13px;">If you did not ask for this, you can ignore this email.</span>`));
  return sendMail({ kind: "password_reset", to, subject: "Reset your admin password", html, attachments: [logoAttachment()] });
}

/** Re-send an email of the given kind (used by the admin "resend" buttons). */
export async function resendEmail(kind: string, orderId: number) {
  switch (kind) {
    case "organizer_new_order": return emailNewOrderToOrganizer(orderId);
    case "order_created": return emailOrderCreated(orderId);
    case "tickets":
    case "tickets_resend": return emailTickets(orderId, "tickets_resend");
    case "order_cancelled": return emailCancelled(orderId);
    case "organizer_receipt": return emailReceiptUploaded(orderId);
    default: return { ok: false, error: "This email type cannot be resent." };
  }
}

// ---------------------------------------------------------------- newsletter
export type NewsletterContent = { subject: string; preheader: string; body: string; image_url: string; button_label: string; button_url: string };

function richText(raw: string, name: string): string {
  const escaped = h(raw.replace(/\{first_name\}/g, firstName(name)).replace(/\{name\}/g, name || "there"));
  return escaped
    .split(/\n{2,}/)
    .map((para) => para.trim())
    .filter(Boolean)
    .map((para) => {
      const html = para
        .replace(/\*\*(.+?)\*\*/g, "<b>$1</b>")
        .replace(/(https?:\/\/[^\s<]+)/g, (u) => `<a href="${u}" style="color:#702477;">${u}</a>`)
        .replace(/\n/g, "<br>");
      return p(html);
    })
    .join("");
}

export function newsletterHtml(n: NewsletterContent, sub: { id: number; name: string } | null, settings: Settings, ev: EventRow | null): string {
  const base = siteUrl();
  const abs = (u: string) => (u.startsWith("/") ? base + u : u);
  const unsub = sub ? unsubUrl(sub.id) : `${base}/unsubscribe/preview`;
  const inner =
    (n.preheader ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${h(n.preheader)}</div>` : "") +
    (n.image_url ? `<img src="${h(abs(n.image_url))}" alt="" width="532" style="display:block;width:100%;max-width:532px;height:auto;border-radius:12px;margin:0 0 16px;">` : "") +
    richText(n.body, sub?.name ?? "Friend") +
    (n.button_label && n.button_url ? btn(h(abs(n.button_url)), h(n.button_label)) : "") +
    `<hr style="border:0;border-top:1px solid #EFE6F1;margin:22px 0 12px;">` +
    `<p style="margin:0;font-size:12px;line-height:1.6;color:#706A72;">You are receiving this because you joined the ${h(settings.brand_name || "Pleasant Art World")} mailing list. <a href="${unsub}" style="color:#702477;">Unsubscribe</a> at any time.</p>`;
  return layout(ev, settings, h(n.subject.replace(/\{first_name\}/g, firstName(sub?.name ?? "Friend")).replace(/\{name\}/g, sub?.name || "there")), inner);
}

export function openTransport() { return transport(); }

/** Sends one newsletter email on an already-open transport. Does not write to email_log (one row per recipient lives in newsletter_recipients). */
export async function sendNewsletterOn(
  t: NonNullable<ReturnType<typeof transport>>,
  n: NewsletterContent,
  to: { id: number; email: string; name: string } | { id: 0; email: string; name: string },
  settings: Settings,
  ev: EventRow | null,
  testPrefix = ""
): Promise<{ ok: boolean; error?: string }> {
  try {
    const fromName = process.env.MAIL_FROM_NAME || "Pleasant Art World";
    const from = process.env.GMAIL_USER || "no-reply@localhost";
    const sub = to.id ? { id: to.id, name: to.name } : null;
    const link = to.id ? unsubUrl(to.id) : `${siteUrl()}/unsubscribe/preview`;
    await t.sendMail({
      from: `"${fromName}" <${from}>`,
      to: to.email,
      replyTo: settings.contact_email || from,
      subject: testPrefix + n.subject.replace(/\{first_name\}/g, firstName(to.name)).replace(/\{name\}/g, to.name || "there"),
      html: newsletterHtml(n, sub, settings, ev),
      text: `${n.body.replace(/\{first_name\}/g, firstName(to.name)).replace(/\{name\}/g, to.name || "there")}${n.button_label && n.button_url ? `\n\n${n.button_label}: ${n.button_url}` : ""}\n\nUnsubscribe: ${link}`,
      headers: to.id ? { "List-Unsubscribe": `<${link}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } : undefined,
      attachments: [{ ...logoAttachment(), content: Buffer.from(logoAttachment().content) }],
    });
    return { ok: true };
  } catch (e: any) {
    return { ok: false, error: String(e?.message || e).slice(0, 300) };
  }
}

export { orderPdfPath };
