import { q } from "./db";

export type Actor = { id: number | null; name: string } | null;

export async function audit(
  actor: Actor,
  action: string,
  entityType = "",
  entityId: string | number = "",
  details?: Record<string, unknown>,
  ip = ""
) {
  try {
    await q(
      "INSERT INTO audit_log (admin_id, admin_name, action, entity_type, entity_id, details, ip) VALUES ($1,$2,$3,$4,$5,$6,$7)",
      [actor?.id ?? null, actor?.name ?? "system", action, entityType, String(entityId), details ? JSON.stringify(details) : null, ip]
    );
  } catch (e) {
    console.error("[audit] failed", e);
  }
}
