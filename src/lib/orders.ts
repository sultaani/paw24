import crypto from "node:crypto";
import { z } from "zod";
import { one, q, qc, tx, type Q } from "./db";
import { getCurrentEvent, registrationState } from "./settings";
import { digitsOnly, normalizePhone } from "./format";
import { newOrderRef, newTicketRef, ticketTokenHash } from "./tickets";
import { formatNaira } from "./format";

export class AppError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

// ---------------------------------------------------------------- validation
const phoneSchema = z
  .string()
  .trim()
  .min(1, "Enter a phone number")
  .transform(normalizePhone)
  .refine((p) => {
    const d = digitsOnly(p);
    return d.length >= 7 && d.length <= 15;
  }, "Enter a valid phone number");

const nameSchema = z
  .string()
  .trim()
  .min(2, "Enter a full name (at least 2 characters)")
  .max(80, "That name is too long");

const emailSchema = z.string().trim().toLowerCase().max(120).email("Enter a valid email address");
const optionalEmail = z.union([z.literal(""), emailSchema]).default("");
const optionalPhone = z.union([z.literal(""), phoneSchema]).default("");

export const orderInputSchema = z.object({
  purchaser: z.object({ name: nameSchema, email: emailSchema, phone: phoneSchema }),
  attendees: z
    .array(z.object({ name: nameSchema, email: optionalEmail, phone: optionalPhone }))
    .min(1, "Add at least one attendee")
    .max(30, "An order can include up to 30 attendees"),
  tickets: z
    .array(z.object({ activityId: z.number().int().positive(), attendeeIndex: z.number().int().min(0) }))
    .min(1, "Choose at least one ticket")
    .max(60, "An order can include up to 60 tickets"),
  idempotencyKey: z.string().trim().min(8).max(80).optional(),
  newsletter: z.boolean().optional(),
});
export type OrderInput = z.infer<typeof orderInputSchema>;

export const adminOrderInputSchema = orderInputSchema.extend({
  purchaser: z.object({ name: nameSchema, email: optionalEmail, phone: phoneSchema }),
});

export function firstIssue(e: z.ZodError): string {
  const i = e.issues[0];
  const where = i.path.length ? ` (${i.path.filter((p) => typeof p === "string").join(" ")})` : "";
  return i.message + (i.message.startsWith("Enter") ? "" : where);
}

// ---------------------------------------------------------------- types
export type OrderRow = {
  id: number; event_id: number; reference: string; status: "pending" | "active" | "cancelled";
  purchaser_name: string; purchaser_email: string; purchaser_phone: string; total_kobo: number; currency: string;
  source: string; payment_method: string; payment_reference: string; payment_notes: string; amount_received_kobo: number | null;
  receipt_media_id: string | null; receipt_uploaded_at: Date | null; verified_by: number | null; verified_at: Date | null;
  cancelled_by: number | null; cancelled_at: Date | null; cancellation_reason: string; expires_at: Date | null;
  created_at: Date; updated_at: Date;
};
export type TicketFull = {
  id: number; uid: string; reference: string; status: string; activity_id: number; activity_name: string;
  attendee_id: number; attendee_name: string; price_kobo: number; issued_at: Date | null; checked_in_at: Date | null;
  checked_in_by_name: string | null;
};
export type AttendeeRow = { id: number; order_id: number; full_name: string; email: string; phone: string };
export type OrderFull = OrderRow & {
  attendees: AttendeeRow[];
  tickets: TicketFull[];
  items: { activity_id: number; name: string; qty: number; unit_kobo: number; line_kobo: number }[];
  verified_by_name: string | null;
  cancelled_by_name: string | null;
};

export const TICKETS_SQL = `
  SELECT t.id, t.uid, t.reference, t.status, t.activity_id, a.name AS activity_name, t.attendee_id,
         at.full_name AS attendee_name, t.price_kobo, t.issued_at, t.checked_in_at, u.name AS checked_in_by_name
  FROM tickets t
  JOIN activities a ON a.id = t.activity_id
  JOIN attendees at ON at.id = t.attendee_id
  LEFT JOIN admin_users u ON u.id = t.checked_in_by`;

async function hydrate(order: OrderRow): Promise<OrderFull> {
  const [attendees, tickets, names] = await Promise.all([
    q<AttendeeRow>("SELECT id, order_id, full_name, email, phone FROM attendees WHERE order_id=$1 ORDER BY id", [order.id]),
    q<TicketFull>(`${TICKETS_SQL} WHERE t.order_id=$1 ORDER BY t.attendee_id, a.display_order, t.id`, [order.id]),
    q<{ id: number; name: string }>("SELECT id, name FROM admin_users WHERE id = ANY($1::int[])", [[order.verified_by, order.cancelled_by].filter((x): x is number => x != null)]),
  ]);
  const items = new Map<number, { activity_id: number; name: string; qty: number; unit_kobo: number; line_kobo: number }>();
  for (const t of tickets) {
    const it = items.get(t.activity_id) ?? { activity_id: t.activity_id, name: t.activity_name, qty: 0, unit_kobo: t.price_kobo, line_kobo: 0 };
    it.qty += 1;
    it.line_kobo += t.price_kobo;
    items.set(t.activity_id, it);
  }
  const nm = (id: number | null) => names.find((n) => n.id === id)?.name ?? null;
  return { ...order, attendees, tickets, items: [...items.values()], verified_by_name: nm(order.verified_by), cancelled_by_name: nm(order.cancelled_by) };
}

export async function getOrderById(id: number): Promise<OrderFull | null> {
  const o = await one<OrderRow>("SELECT * FROM orders WHERE id=$1", [id]);
  return o ? hydrate(o) : null;
}
export async function getOrderByRef(ref: string): Promise<OrderFull | null> {
  const o = await one<OrderRow>("SELECT * FROM orders WHERE reference=$1", [ref.trim().toUpperCase()]);
  return o ? hydrate(o) : null;
}

// ---------------------------------------------------------------- capacity
async function reservedByActivity(c: Q, ids: number[], excludeOrderId?: number): Promise<Map<number, number>> {
  const rows = await qc<{ activity_id: number; n: number }>(
    c,
    `SELECT t.activity_id, count(*)::int AS n FROM tickets t JOIN orders o ON o.id = t.order_id
     WHERE t.activity_id = ANY($1::int[]) AND ($2::int IS NULL OR o.id <> $2)
       AND (o.status = 'active' OR (o.status = 'pending' AND (o.expires_at IS NULL OR o.expires_at > now())))
     GROUP BY t.activity_id`,
    [ids, excludeOrderId ?? null]
  );
  return new Map(rows.map((r) => [r.activity_id, r.n]));
}

// ---------------------------------------------------------------- create
export async function findOrderByIdem(key: string) {
  return one<{ id: number; reference: string; total_kobo: number; status: string }>(
    "SELECT id, reference, total_kobo, status FROM orders WHERE idempotency_key=$1",
    [key]
  );
}

export async function createOrder(raw: unknown, source: "online" | "admin" = "online") {
  const parsed = (source === "admin" ? adminOrderInputSchema : orderInputSchema).safeParse(raw);
  if (!parsed.success) throw new AppError(firstIssue(parsed.error));
  const input = parsed.data;

  const ev = await getCurrentEvent();
  if (!ev) throw new AppError("No event is set up yet.", 503);
  if (source === "online") {
    const reg = registrationState(ev);
    if (!reg.open) throw new AppError(ev.closed_message || "Registration is closed.", 403);
  }

  // Each ticket needs a valid attendee, no attendee gets the same activity twice, and nobody is left without a ticket.
  const seen = new Set<string>();
  const used = new Set<number>();
  for (const t of input.tickets) {
    if (t.attendeeIndex >= input.attendees.length) throw new AppError("A ticket is assigned to an attendee that does not exist.");
    const k = `${t.attendeeIndex}:${t.activityId}`;
    if (seen.has(k)) throw new AppError(`${input.attendees[t.attendeeIndex].name} is assigned the same activity twice. Each person needs one ticket per activity.`);
    seen.add(k);
    used.add(t.attendeeIndex);
  }
  input.attendees.forEach((a, i) => {
    if (!used.has(i)) throw new AppError(`${a.name} has no ticket yet. Assign an activity or remove them.`);
  });

  if (input.idempotencyKey) {
    const ex = await findOrderByIdem(input.idempotencyKey);
    if (ex) return { order: ex, duplicate: true };
  }

  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const order = await tx(async (c) => {
        const actIds = [...new Set(input.tickets.map((t) => t.activityId))].sort((a, b) => a - b);
        // Row locks serialize concurrent checkouts per activity so capacity can never be oversold.
        const acts = await qc<any>(c, "SELECT * FROM activities WHERE id = ANY($1::int[]) AND event_id=$2 ORDER BY id FOR UPDATE", [actIds, ev.id]);
        if (acts.length !== actIds.length) throw new AppError("One of the selected activities is no longer available. Please refresh and try again.", 409);
        const reserved = await reservedByActivity(c, actIds);
        const now = new Date();
        let total = 0;
        const priceOf = new Map<number, number>();
        for (const a of acts) {
          const want = input.tickets.filter((t) => t.activityId === a.id).length;
          if (!a.is_active || a.is_archived) throw new AppError(`${a.name} is not available right now.`, 409);
          if (source === "online") {
            if (a.sales_start_at && now < new Date(a.sales_start_at)) throw new AppError(`Tickets for ${a.name} are not on sale yet.`, 409);
            if (a.sales_end_at && now > new Date(a.sales_end_at)) throw new AppError(`Ticket sales for ${a.name} have ended.`, 409);
          }
          if (a.capacity != null) {
            const left = Math.max(0, a.capacity - (reserved.get(a.id) ?? 0));
            if (want > left) {
              throw new AppError(left === 0 ? `${a.name} is sold out.` : `Only ${left} space${left === 1 ? "" : "s"} left for ${a.name}. Reduce the quantity and try again.`, 409);
            }
          }
          priceOf.set(a.id, a.price_kobo);
          total += a.price_kobo * want;
        }

        const ord = await qc<any>(
          c,
          `INSERT INTO orders (event_id, reference, purchaser_name, purchaser_email, purchaser_phone, total_kobo, currency, source, idempotency_key, expires_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9, CASE WHEN $10::int > 0 THEN now() + make_interval(mins => $10::int) END)
           RETURNING id, reference, total_kobo, status`,
          [ev.id, newOrderRef(), input.purchaser.name, input.purchaser.email, input.purchaser.phone, total, ev.currency, source, input.idempotencyKey ?? null, ev.pending_hold_minutes]
        );
        const o = ord[0];
        const attendeeIds: number[] = [];
        for (const a of input.attendees) {
          const r = await qc<{ id: number }>(c, "INSERT INTO attendees (order_id, full_name, email, phone) VALUES ($1,$2,$3,$4) RETURNING id", [o.id, a.name, a.email, a.phone]);
          attendeeIds.push(r[0].id);
        }
        for (const t of input.tickets) {
          const uid = crypto.randomUUID();
          await qc(
            c,
            `INSERT INTO tickets (uid, event_id, order_id, attendee_id, activity_id, reference, token_hash, price_kobo)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
            [uid, ev.id, o.id, attendeeIds[t.attendeeIndex], t.activityId, newTicketRef(), ticketTokenHash(uid), priceOf.get(t.activityId)]
          );
        }
        return o as { id: number; reference: string; total_kobo: number; status: string };
      });
      return { order, duplicate: false };
    } catch (e: any) {
      if (e?.code === "23505") {
        if (input.idempotencyKey) {
          const ex = await findOrderByIdem(input.idempotencyKey);
          if (ex) return { order: ex, duplicate: true };
        }
        continue; // reference/ticket code collision: try again with new codes
      }
      throw e;
    }
  }
  throw new AppError("We could not create your order. Please try again.", 500);
}

// ---------------------------------------------------------------- activate / cancel / reopen
export type Actor = { id: number; name: string };

export async function activateOrder(
  orderId: number,
  actor: Actor,
  input: { paymentReference?: string; notes?: string; amountReceivedKobo?: number | null; override?: boolean; force?: boolean }
): Promise<{ already: boolean }> {
  return tx(async (c) => {
    const rows = await qc<OrderRow>(c, "SELECT * FROM orders WHERE id=$1 FOR UPDATE", [orderId]);
    const o = rows[0];
    if (!o) throw new AppError("Order not found.", 404);
    if (o.status === "active") return { already: true };
    if (o.status === "cancelled") throw new AppError("This order is cancelled. Reopen it first if the payment has really been received.", 409);

    if (input.amountReceivedKobo != null && input.amountReceivedKobo !== o.total_kobo && !input.override) {
      throw new AppError(
        `The amount received (${formatNaira(input.amountReceivedKobo)}) does not match the order total (${formatNaira(o.total_kobo)}). Leave the order pending and add a note, or tick the box to activate anyway.`,
        409
      );
    }

    // If the pending hold already expired, make sure the spaces were not taken in the meantime.
    if (o.expires_at && new Date(o.expires_at) < new Date() && !input.force) {
      const need = await qc<{ activity_id: number; n: number }>(c, "SELECT activity_id, count(*)::int AS n FROM tickets WHERE order_id=$1 GROUP BY activity_id", [o.id]);
      const ids = need.map((n) => n.activity_id).sort((a, b) => a - b);
      const acts = await qc<any>(c, "SELECT id, name, capacity FROM activities WHERE id = ANY($1::int[]) ORDER BY id FOR UPDATE", [ids]);
      const reserved = await reservedByActivity(c, ids, o.id);
      for (const a of acts) {
        const n = need.find((x) => x.activity_id === a.id)!.n;
        if (a.capacity != null && (reserved.get(a.id) ?? 0) + n > a.capacity) {
          throw new AppError(`This order's hold expired and ${a.name} no longer has enough spaces. Tick "Activate even if spaces are full" to override.`, 409);
        }
      }
    }

    const notes = [o.payment_notes, input.notes?.trim()].filter(Boolean).join("\n");
    await qc(
      c,
      `UPDATE orders SET status='active', verified_by=$2, verified_at=now(), payment_reference=$3, payment_notes=$4,
         amount_received_kobo=$5, expires_at=NULL, updated_at=now() WHERE id=$1`,
      [o.id, actor.id, input.paymentReference?.trim() || o.payment_reference, notes, input.amountReceivedKobo ?? o.total_kobo]
    );
    await qc(c, "UPDATE tickets SET status='valid', issued_at=now(), updated_at=now() WHERE order_id=$1 AND status='awaiting'", [o.id]);
    return { already: false };
  });
}

export async function cancelOrder(orderId: number, actor: Actor, reason: string): Promise<{ already: boolean; wasActive: boolean }> {
  if (!reason.trim()) throw new AppError("Give a reason for cancelling this order.");
  return tx(async (c) => {
    const o = (await qc<OrderRow>(c, "SELECT * FROM orders WHERE id=$1 FOR UPDATE", [orderId]))[0];
    if (!o) throw new AppError("Order not found.", 404);
    if (o.status === "cancelled") return { already: true, wasActive: false };
    const used = await qc(c, "SELECT 1 FROM tickets WHERE order_id=$1 AND status='checked_in' LIMIT 1", [o.id]);
    if (used.length) throw new AppError("Some tickets in this order have already been checked in, so it cannot be cancelled. Revoke the unused tickets individually instead.", 409);
    await qc(c, "UPDATE orders SET status='cancelled', cancelled_by=$2, cancelled_at=now(), cancellation_reason=$3, updated_at=now() WHERE id=$1", [o.id, actor.id, reason.trim()]);
    await qc(c, "UPDATE tickets SET status='cancelled', updated_at=now() WHERE order_id=$1 AND status IN ('awaiting','valid')", [o.id]);
    return { already: false, wasActive: o.status === "active" };
  });
}

export async function reopenOrder(orderId: number): Promise<void> {
  await tx(async (c) => {
    const o = (await qc<OrderRow>(c, "SELECT * FROM orders WHERE id=$1 FOR UPDATE", [orderId]))[0];
    if (!o) throw new AppError("Order not found.", 404);
    if (o.status !== "cancelled") throw new AppError("Only cancelled orders can be reopened.", 409);
    const need = await qc<{ activity_id: number; n: number }>(c, "SELECT activity_id, count(*)::int AS n FROM tickets WHERE order_id=$1 GROUP BY activity_id", [o.id]);
    const ids = need.map((n) => n.activity_id).sort((a, b) => a - b);
    const acts = await qc<any>(c, "SELECT id, name, capacity FROM activities WHERE id = ANY($1::int[]) ORDER BY id FOR UPDATE", [ids]);
    const reserved = await reservedByActivity(c, ids, o.id);
    for (const a of acts) {
      const n = need.find((x) => x.activity_id === a.id)!.n;
      if (a.capacity != null && (reserved.get(a.id) ?? 0) + n > a.capacity) throw new AppError(`${a.name} no longer has enough spaces to reopen this order.`, 409);
    }
    await qc(c, "UPDATE orders SET status='pending', cancelled_by=NULL, cancelled_at=NULL, cancellation_reason='', expires_at=NULL, updated_at=now() WHERE id=$1", [o.id]);
    await qc(c, "UPDATE tickets SET status='awaiting', issued_at=NULL, updated_at=now() WHERE order_id=$1 AND status='cancelled'", [o.id]);
  });
}

export async function revokeTicket(ticketId: number, actor: Actor, reason: string) {
  return tx(async (c) => {
    const t = (await qc<any>(c, "SELECT * FROM tickets WHERE id=$1 FOR UPDATE", [ticketId]))[0];
    if (!t) throw new AppError("Ticket not found.", 404);
    if (t.status === "checked_in") throw new AppError("This ticket has already been used for entry.", 409);
    if (t.status === "revoked") return;
    await qc(c, "UPDATE tickets SET status='revoked', revoked_at=now(), revoked_by=$2, revoke_reason=$3, updated_at=now() WHERE id=$1", [ticketId, actor.id, reason.trim()]);
  });
}

export async function restoreTicket(ticketId: number) {
  const t = await one<any>("SELECT t.status, o.status AS order_status FROM tickets t JOIN orders o ON o.id=t.order_id WHERE t.id=$1", [ticketId]);
  if (!t || t.status !== "revoked") throw new AppError("Only revoked tickets can be restored.", 409);
  await q("UPDATE tickets SET status=$2, revoked_at=NULL, revoked_by=NULL, revoke_reason='', updated_at=now() WHERE id=$1", [ticketId, t.order_status === "active" ? "valid" : "awaiting"]);
}

// ---------------------------------------------------------------- customer tracking
export function verificationMatches(order: Pick<OrderRow, "purchaser_email" | "purchaser_phone">, input: string): boolean {
  const v = input.trim();
  if (!v) return false;
  if (v.includes("@")) return !!order.purchaser_email && v.toLowerCase() === order.purchaser_email.toLowerCase();
  const a = digitsOnly(v);
  const b = digitsOnly(order.purchaser_phone);
  if (a.length < 7 || b.length < 7) return false;
  return a.slice(-10) === b.slice(-10);
}

export async function lookupForCustomer(reference: string, verification: string): Promise<OrderFull | null> {
  const o = await getOrderByRef(reference);
  if (!o || !verificationMatches(o, verification)) return null;
  return o;
}
