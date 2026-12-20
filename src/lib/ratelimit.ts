import { headers } from "next/headers";
import { q } from "./db";

export async function clientIp(): Promise<string> {
  const h = await headers();
  const xff = h.get("x-forwarded-for");
  return (xff ? xff.split(",")[0].trim() : h.get("x-real-ip")) || "unknown";
}

/** Fixed-window limiter stored in Postgres. Returns true when the request is allowed. */
export async function rateLimit(key: string, max: number, windowSec: number): Promise<boolean> {
  try {
    const win = Math.floor(Date.now() / 1000 / windowSec);
    const rows = await q<{ hits: number }>(
      `INSERT INTO rate_limits (key, window_start, hits) VALUES ($1,$2,1)
       ON CONFLICT (key, window_start) DO UPDATE SET hits = rate_limits.hits + 1 RETURNING hits`,
      [key, win]
    );
    if (Math.random() < 0.02) {
      q("DELETE FROM rate_limits WHERE window_start < $1", [win - 10]).catch(() => {});
    }
    return rows[0].hits <= max;
  } catch (e) {
    console.error("[ratelimit]", e);
    return true; // never block customers because the limiter failed
  }
}
