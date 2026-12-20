import { cache } from "react";
import { q, one } from "./db";

export type Settings = Record<string, string>;

export const getSettings = cache(async (): Promise<Settings> => {
  const rows = await q<{ key: string; value: string }>("SELECT key, value FROM site_settings");
  const s: Settings = {};
  for (const r of rows) s[r.key] = r.value;
  return s;
});

export type EventRow = {
  id: number; name: string; edition: string; theme: string; tagline: string; description: string; about: string;
  event_date: string | null; start_time: string; end_time: string; venue_name: string; venue_address: string; map_url: string;
  registration_opens_at: Date | null; registration_closes_at: Date | null; registration_enabled: boolean;
  closed_message: string; pending_hold_minutes: number; currency: string; timezone: string;
};

export const getCurrentEvent = cache(async (): Promise<EventRow | null> => {
  return one<EventRow>("SELECT * FROM events WHERE is_current LIMIT 1");
});

export type RegState = { open: boolean; reason: null | "disabled" | "not_yet" | "closed" };

export function registrationState(ev: Pick<EventRow, "registration_enabled" | "registration_opens_at" | "registration_closes_at">, now = new Date()): RegState {
  if (!ev.registration_enabled) return { open: false, reason: "disabled" };
  if (ev.registration_opens_at && now < new Date(ev.registration_opens_at)) return { open: false, reason: "not_yet" };
  if (ev.registration_closes_at && now > new Date(ev.registration_closes_at)) return { open: false, reason: "closed" };
  return { open: true, reason: null };
}

export type ActivityRow = {
  id: number; event_id: number; name: string; slug: string; short_description: string; full_description: string; bring_note: string;
  image_url: string; price_kobo: number; capacity: number | null; show_remaining: boolean;
  sales_start_at: Date | null; sales_end_at: Date | null; is_active: boolean; is_archived: boolean; display_order: number;
  reserved: number;
};

const RESERVED_SQL = `
  COALESCE((SELECT count(*) FROM tickets t JOIN orders o ON o.id = t.order_id
    WHERE t.activity_id = a.id
      AND (o.status = 'active' OR (o.status = 'pending' AND (o.expires_at IS NULL OR o.expires_at > now())))), 0)::int`;

export async function listActivities(eventId: number, opts: { publicOnly?: boolean } = {}): Promise<ActivityRow[]> {
  return q<ActivityRow>(
    `SELECT a.*, ${RESERVED_SQL} AS reserved FROM activities a
     WHERE a.event_id = $1 ${opts.publicOnly ? "AND a.is_active AND NOT a.is_archived" : "AND NOT a.is_archived"}
     ORDER BY a.display_order, a.id`,
    [eventId]
  );
}

export async function getActivity(id: number): Promise<ActivityRow | null> {
  return one<ActivityRow>(`SELECT a.*, ${RESERVED_SQL} AS reserved FROM activities a WHERE a.id = $1`, [id]);
}

export type Availability = "available" | "sold_out" | "closed" | "not_started" | "ended";

export function activityAvailability(a: ActivityRow, reg: RegState, now = new Date()): { status: Availability; remaining: number | null } {
  const remaining = a.capacity == null ? null : Math.max(0, a.capacity - a.reserved);
  if (!reg.open) return { status: "closed", remaining };
  if (a.sales_start_at && now < new Date(a.sales_start_at)) return { status: "not_started", remaining };
  if (a.sales_end_at && now > new Date(a.sales_end_at)) return { status: "ended", remaining };
  if (remaining !== null && remaining <= 0) return { status: "sold_out", remaining };
  return { status: "available", remaining };
}
