import { Pool, PoolClient, types } from "pg";

// bigint (int8) -> number, numeric -> number, date stays "YYYY-MM-DD"
types.setTypeParser(20, (v) => parseInt(v, 10));
types.setTypeParser(1700, (v) => parseFloat(v));
types.setTypeParser(1082, (v) => v);

const g = globalThis as unknown as { __pawPool?: Pool };

// Neon (and its pooler) closes idle or restarting connections. Those errors are
// transient: the statement never ran, so one retry on a fresh connection is safe.
function isTransient(e: any): boolean {
  const msg = String(e?.message || "");
  return (
    ["57P01", "57P02", "57P03", "08000", "08001", "08003", "08006", "08P01"].includes(e?.code) ||
    ["ECONNRESET", "EPIPE", "ETIMEDOUT", "ECONNREFUSED"].includes(e?.code) ||
    /Connection terminated|server shutting down|terminating connection|Client has encountered a connection error/i.test(msg)
  );
}

function createPool(): Pool {
  const raw = process.env.DATABASE_URL;
  if (!raw) throw new Error("DATABASE_URL is not set.");
  // Set SSL explicitly instead of via ?sslmode=require, which makes pg print a
  // security warning on every cold start.
  let url = raw;
  let ssl: boolean | undefined;
  try {
    const u = new URL(raw);
    const mode = u.searchParams.get("sslmode");
    if (mode) {
      u.searchParams.delete("sslmode");
      url = u.toString();
      ssl = mode !== "disable";
    }
  } catch {}
  const pool = new Pool({
    connectionString: url,
    ...(ssl !== undefined ? { ssl } : {}),
    max: process.env.VERCEL ? 3 : 10,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 10_000,
    keepAlive: true,
  });
  // An idle client that Neon closed is removed from the pool automatically.
  pool.on("error", (e) => console.warn("[pg] idle connection dropped:", e.message));
  return pool;
}

export function pool(): Pool {
  return (g.__pawPool ??= createPool());
}

export async function q<T = any>(text: string, params: unknown[] = []): Promise<T[]> {
  try {
    const res = await pool().query(text, params as any[]);
    return res.rows as T[];
  } catch (e) {
    if (!isTransient(e)) throw e;
    const res = await pool().query(text, params as any[]);
    return res.rows as T[];
  }
}

export async function one<T = any>(text: string, params: unknown[] = []): Promise<T | null> {
  const rows = await q<T>(text, params);
  return rows[0] ?? null;
}

async function begin(): Promise<PoolClient> {
  const client = await pool().connect();
  try {
    await client.query("BEGIN");
    return client;
  } catch (e) {
    client.release(e as Error); // discard the broken connection
    throw e;
  }
}

export async function tx<T>(fn: (c: PoolClient) => Promise<T>): Promise<T> {
  let client: PoolClient;
  try {
    client = await begin();
  } catch (e) {
    if (!isTransient(e)) throw e;
    client = await begin();
  }
  let broken: Error | undefined;
  try {
    const out = await fn(client);
    await client.query("COMMIT");
    return out;
  } catch (e) {
    if (isTransient(e)) broken = e as Error;
    try { await client.query("ROLLBACK"); } catch {}
    throw e;
  } finally {
    client.release(broken);
  }
}

export type Q = Pick<PoolClient, "query">;
export async function qc<T = any>(c: Q, text: string, params: unknown[] = []): Promise<T[]> {
  const res = await c.query(text, params as any[]);
  return res.rows as T[];
}
