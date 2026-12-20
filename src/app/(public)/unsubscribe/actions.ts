"use server";
import { parseUnsubToken, setSubscription } from "@/lib/newsletter";
import { clientIp, rateLimit } from "@/lib/ratelimit";

export async function unsubscribeAction(token: string, subscribe: boolean): Promise<{ ok: boolean; error?: string }> {
  if (!(await rateLimit(`unsub:${await clientIp()}`, 30, 3600))) return { ok: false, error: "Too many attempts. Please try again later." };
  const id = parseUnsubToken(token);
  if (!id) return { ok: false, error: "This link is not valid." };
  const r = await setSubscription(id, subscribe);
  return r ? { ok: true } : { ok: false, error: "We could not find you on the list." };
}
