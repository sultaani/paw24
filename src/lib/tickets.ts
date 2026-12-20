import { hmac, randomCode, safeEqual, sha256 } from "./crypto";

/** The QR token is derived from the ticket's private uid, so only a hash is stored in the database. */
export function ticketToken(uid: string): string {
  return hmac("ticket", uid, 32);
}
export function ticketTokenHash(uid: string): string {
  return sha256(ticketToken(uid));
}
export function hashToken(token: string): string {
  return sha256(token);
}

export function newTicketRef(): string {
  return `TKT-${randomCode(4)}-${randomCode(4)}`;
}
export function newOrderRef(): string {
  return `PAW-${randomCode(6)}`;
}

export function ticketDownloadSig(uid: string): string {
  return hmac("dl-ticket", uid, 24);
}
export function orderDownloadSig(ref: string): string {
  return hmac("dl-order", ref, 24);
}
export function paySig(ref: string): string {
  return hmac("pay", ref, 20);
}
export function verifySig(expected: string, given: string | null | undefined): boolean {
  return !!given && safeEqual(expected, given);
}

export function ticketPdfPath(uid: string): string {
  return `/api/tickets/${uid}/pdf?sig=${ticketDownloadSig(uid)}`;
}
export function orderPdfPath(ref: string): string {
  return `/api/orders/${ref}/pdf?sig=${orderDownloadSig(ref)}`;
}

export function qrPayload(token: string, base: string): string {
  return `${base}/v/${token}`;
}

/** Accepts a full QR URL, a bare token, or a typed ticket reference. */
export function parseScan(input: string): { token?: string; reference?: string } {
  const s = input.trim();
  if (!s) return {};
  const m = s.match(/\/v\/([A-Za-z0-9_-]{20,64})/);
  if (m) return { token: m[1] };
  if (/^[A-Za-z0-9_-]{32}$/.test(s)) return { token: s };
  const ref = s.toUpperCase().replace(/\s+/g, "");
  if (/^TKT-[A-Z0-9]{4}-?[A-Z0-9]{4}$/.test(ref)) return { reference: ref.replace(/^TKT-([A-Z0-9]{4})-?([A-Z0-9]{4})$/, "TKT-$1-$2") };
  return {};
}
