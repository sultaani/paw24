export const TZ = "Africa/Lagos";

export function formatNaira(kobo: number): string {
  const naira = kobo / 100;
  const hasKobo = kobo % 100 !== 0;
  return "₦" + naira.toLocaleString("en-NG", { minimumFractionDigits: hasKobo ? 2 : 0, maximumFractionDigits: 2 });
}

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** event_date is a plain date string (YYYY-MM-DD). */
export function formatEventDate(date: string | null | undefined, style: "long" | "short" | "day" = "long"): string {
  if (!date) return "Date to be announced";
  const [y, m, d] = date.slice(0, 10).split("-").map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  if (style === "short") return `${DAYS[dow].slice(0, 3)}, ${d} ${MONTHS[m - 1].slice(0, 3)} ${y}`;
  if (style === "day") return `${d} ${MONTHS[m - 1]}`;
  return `${DAYS[dow]}, ${d} ${MONTHS[m - 1]} ${y}`;
}

export function formatTime12(t: string | null | undefined): string {
  if (!t) return "";
  const [hh, mm] = t.split(":").map(Number);
  if (Number.isNaN(hh)) return t;
  const ap = hh >= 12 ? "PM" : "AM";
  const h12 = hh % 12 === 0 ? 12 : hh % 12;
  return `${h12}:${String(mm || 0).padStart(2, "0")} ${ap}`;
}

export function formatTimeRange(start?: string | null, end?: string | null): string {
  if (start && end) return `${formatTime12(start)} – ${formatTime12(end)}`;
  if (start) return `From ${formatTime12(start)}`;
  return "Time to be announced";
}

export function formatDateTime(d: Date | string | null | undefined): string {
  if (!d) return "";
  const date = typeof d === "string" ? new Date(d) : d;
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: TZ, day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true,
  }).format(date);
}

export function formatDateOnly(d: Date | string | null | undefined): string {
  if (!d) return "";
  const date = typeof d === "string" ? new Date(d) : d;
  return new Intl.DateTimeFormat("en-GB", { timeZone: TZ, day: "numeric", month: "short", year: "numeric" }).format(date);
}

/** Value for <input type="datetime-local"> in Lagos time. */
export function toLagosInput(d: Date | string | null | undefined): string {
  if (!d) return "";
  const date = typeof d === "string" ? new Date(d) : d;
  const parts = new Intl.DateTimeFormat("sv-SE", {
    timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false,
  }).format(date);
  return parts.replace(" ", "T");
}

/** Lagos is UTC+1 all year (no DST). */
export function fromLagosInput(v: string | null | undefined): Date | null {
  if (!v) return null;
  const s = v.trim();
  if (!s) return null;
  const d = new Date(`${s.length === 16 ? s + ":00" : s}+01:00`);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function digitsOnly(s: string): string {
  return s.replace(/\D+/g, "");
}

export function normalizePhone(raw: string): string {
  const s = raw.trim();
  const plus = s.startsWith("+");
  const d = digitsOnly(s);
  return (plus ? "+" : "") + d;
}

/** 07089005083 -> 2347089005083 (Nigeria assumed for local numbers). */
export function whatsappNumber(raw: string): string {
  let d = digitsOnly(raw);
  if (d.startsWith("00")) d = d.slice(2);
  if (d.startsWith("0")) d = "234" + d.slice(1);
  return d;
}

export function whatsappLink(raw: string, message: string): string {
  return `https://wa.me/${whatsappNumber(raw)}?text=${encodeURIComponent(message)}`;
}

export function fillTemplate(tpl: string, vars: Record<string, string>): string {
  return tpl.replace(/\{(\w+)\}/g, (_, k) => (k in vars ? vars[k] : `{${k}}`));
}

export function slugify(s: string): string {
  return s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
}

export function cn(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(" ");
}

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
}
