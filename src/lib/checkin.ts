import { q, qc, tx } from "./db";
import { AppError } from "./orders";
import { hashToken, parseScan } from "./tickets";

export type TicketInfo = {
  id: number; reference: string; status: string; order_reference: string; order_status: string;
  attendee_name: string; activity_name: string; checked_in_at: Date | null; checked_in_by_name: string | null;
};
export type ScanState = "valid" | "checked_in" | "awaiting" | "cancelled" | "revoked" | "invalid";

const SELECT = `
  SELECT t.id, t.reference, t.status, o.reference AS order_reference, o.status AS order_status, at.full_name AS attendee_name,
         a.name AS activity_name, t.checked_in_at, u.name AS checked_in_by_name
  FROM tickets t JOIN orders o ON o.id=t.order_id JOIN attendees at ON at.id=t.attendee_id JOIN activities a ON a.id=t.activity_id
  LEFT JOIN admin_users u ON u.id=t.checked_in_by`;

export function stateOf(t: Pick<TicketInfo, "status" | "order_status">): ScanState {
  if (t.order_status === "cancelled" || t.status === "cancelled") return "cancelled";
  if (t.status === "revoked") return "revoked";
  if (t.order_status !== "active" || t.status === "awaiting") return "awaiting";
  if (t.status === "checked_in") return "checked_in";
  return "valid";
}

export async function lookupTicket(input: string | number): Promise<{ state: ScanState; ticket?: TicketInfo }> {
  let rows: TicketInfo[] = [];
  if (typeof input === "number") {
    rows = await q<TicketInfo>(`${SELECT} WHERE t.id=$1`, [input]);
  } else {
    const parsed = parseScan(input);
    if (parsed.token) rows = await q<TicketInfo>(`${SELECT} WHERE t.token_hash=$1`, [hashToken(parsed.token)]);
    else if (parsed.reference) rows = await q<TicketInfo>(`${SELECT} WHERE t.reference=$1`, [parsed.reference]);
  }
  if (!rows[0]) return { state: "invalid" };
  return { state: stateOf(rows[0]), ticket: rows[0] };
}

export async function searchTickets(term: string): Promise<TicketInfo[]> {
  const s = term.trim();
  if (s.length < 2) return [];
  const like = `%${s.replace(/[%_\\]/g, "\\$&")}%`;
  return q<TicketInfo>(
    `${SELECT} WHERE at.full_name ILIKE $1 OR t.reference ILIKE $1 OR o.reference ILIKE $1 OR o.purchaser_name ILIKE $1
     ORDER BY at.full_name, t.id LIMIT 25`,
    [like]
  );
}

/** Atomic single-use check-in. The row lock guarantees two scanners can never both succeed. */
export async function checkInTicket(
  ticketId: number, staffId: number, opts?: { at?: string; note?: string }
): Promise<{ ok: boolean; state: ScanState; ticket: TicketInfo; duplicate?: boolean }> {
  // Offline scans carry the time they happened on the phone. Accept it only if it is plausible.
  let at: Date | null = null;
  if (opts?.at) {
    const d = new Date(opts.at);
    const now = Date.now();
    if (!isNaN(d.getTime()) && d.getTime() <= now + 60_000 && d.getTime() >= now - 72 * 3600_000) at = d;
  }
  return tx(async (c) => {
    const locked = await qc<{ id: number; checked_in_by: number | null }>(c, "SELECT id, checked_in_by FROM tickets WHERE id=$1 FOR UPDATE", [ticketId]);
    if (!locked[0]) throw new AppError("Ticket not found.", 404);
    const before = (await qc<TicketInfo>(c, `${SELECT} WHERE t.id=$1`, [ticketId]))[0];
    const state = stateOf(before);
    // The same phone re-sending a scan whose reply was lost must not look like a double entry.
    if (state === "checked_in" && at && locked[0].checked_in_by === staffId && before.checked_in_at && Math.abs(new Date(before.checked_in_at).getTime() - at.getTime()) < 2000) {
      return { ok: true, state: "checked_in" as ScanState, ticket: before, duplicate: true };
    }
    if (state !== "valid") {
      const result = state === "checked_in" ? "already_used" : state === "revoked" ? "revoked" : "not_active";
      await qc(c, "INSERT INTO checkins (ticket_id, staff_id, result) VALUES ($1,$2,$3)", [ticketId, staffId, result]);
      return { ok: false, state, ticket: before };
    }
    await qc(c, "UPDATE tickets SET status='checked_in', checked_in_at=COALESCE($3::timestamptz, now()), checked_in_by=$2, updated_at=now() WHERE id=$1", [ticketId, staffId, at]);
    await qc(c, "INSERT INTO checkins (ticket_id, staff_id, result, note) VALUES ($1,$2,'success',$3)", [ticketId, staffId, opts?.note ?? ""]);
    const after = (await qc<TicketInfo>(c, `${SELECT} WHERE t.id=$1`, [ticketId]))[0];
    return { ok: true, state: "checked_in" as ScanState, ticket: after };
  });
}

export async function undoCheckIn(ticketId: number, staffId: number) {
  await tx(async (c) => {
    const t = (await qc<any>(c, "SELECT status FROM tickets WHERE id=$1 FOR UPDATE", [ticketId]))[0];
    if (!t || t.status !== "checked_in") throw new AppError("This ticket is not checked in.", 409);
    await qc(c, "UPDATE tickets SET status='valid', checked_in_at=NULL, checked_in_by=NULL, updated_at=now() WHERE id=$1", [ticketId]);
    await qc(c, "INSERT INTO checkins (ticket_id, staff_id, result, note) VALUES ($1,$2,'undone','Check-in reversed by admin')", [ticketId, staffId]);
  });
}

export async function checkinStats() {
  const rows = await q<{ total: number; done: number }>(
    `SELECT count(*) FILTER (WHERE t.status IN ('valid','checked_in'))::int AS total,
            count(*) FILTER (WHERE t.status='checked_in')::int AS done
     FROM tickets t JOIN orders o ON o.id=t.order_id WHERE o.status='active'`
  );
  return rows[0];
}
