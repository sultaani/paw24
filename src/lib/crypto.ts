import crypto from "node:crypto";

export function authSecret(): string {
  const s = process.env.AUTH_SECRET;
  if (!s || s.length < 16) throw new Error("AUTH_SECRET is not set (it must be at least 16 characters).");
  return s;
}

/** Keyed hash with domain separation. Output is URL-safe. */
export function hmac(purpose: string, data: string, length = 32): string {
  return crypto.createHmac("sha256", authSecret()).update(`${purpose}:${data}`).digest("base64url").slice(0, length);
}

export function sha256(data: string): string {
  return crypto.createHash("sha256").update(data).digest("hex");
}

export function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ab.length !== bb.length) return false;
  return crypto.timingSafeEqual(ab, bb);
}

// No I, O, 0 or 1 so codes are easy to read out and type.
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export function randomCode(length: number): string {
  let out = "";
  for (let i = 0; i < length; i++) out += ALPHABET[crypto.randomInt(ALPHABET.length)];
  return out;
}

export function randomToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString("base64url");
}

export function siteUrl(fallback?: string): string {
  return (process.env.SITE_URL || fallback || "http://localhost:3000").replace(/\/+$/, "");
}
