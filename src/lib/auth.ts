import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SignJWT, jwtVerify } from "jose";
import { one } from "./db";
import { authSecret } from "./crypto";

export const PERMISSIONS = {
  "dashboard.view": "View dashboard",
  "orders.view": "View orders and attendees",
  "orders.activate": "Verify payment and activate orders",
  "orders.cancel": "Cancel and reopen orders",
  "orders.create": "Create walk-in orders",
  "attendees.edit": "Correct attendee details",
  "tickets.manage": "Resend and revoke tickets",
  "activities.manage": "Manage activities, prices and capacity",
  "content.manage": "Edit website content and event details",
  "settings.manage": "Edit payment, contact and email settings",
  "reports.view": "View and export reports",
  "scanner.use": "Use the scanner and check in guests",
  "users.manage": "Manage admin users",
  "audit.view": "View the audit log",
  "newsletter.manage": "Manage subscribers and send newsletters",
} as const;
export type Permission = keyof typeof PERMISSIONS;

export const ROLES = {
  super_admin: { label: "Super Administrator", perms: Object.keys(PERMISSIONS) as Permission[] },
  event_manager: {
    label: "Event Manager",
    perms: [
      "dashboard.view", "orders.view", "orders.activate", "orders.cancel", "orders.create", "attendees.edit",
      "tickets.manage", "activities.manage", "content.manage", "reports.view", "scanner.use",
    ] as Permission[],
  },
  checkin: { label: "Check-in Staff", perms: ["scanner.use"] as Permission[] },
} as const;
export type Role = keyof typeof ROLES;

export type AdminUser = {
  id: number; name: string; email: string; role: Role; extra_permissions: string[]; is_active: boolean;
  session_version: number; perms: Set<string>;
};

export function can(user: Pick<AdminUser, "perms"> | null | undefined, perm: Permission): boolean {
  return !!user && user.perms.has(perm);
}

const COOKIE = "paw_admin";
const key = () => new TextEncoder().encode(authSecret());
const MAX_AGE = 12 * 60 * 60;

export async function createSession(user: { id: number; session_version: number }) {
  const token = await new SignJWT({ v: user.session_version })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(String(user.id))
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE}s`)
    .sign(key());
  (await cookies()).set(COOKIE, token, {
    httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: MAX_AGE,
  });
}

export async function destroySession() {
  (await cookies()).delete(COOKIE);
}

export const getUser = cache(async (): Promise<AdminUser | null> => {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key());
    const id = Number(payload.sub);
    const row = await one<any>(
      "SELECT id, name, email, role, extra_permissions, is_active, session_version FROM admin_users WHERE id=$1",
      [id]
    );
    if (!row || !row.is_active || row.session_version !== payload.v) return null;
    const role = (row.role in ROLES ? row.role : "checkin") as Role;
    return { ...row, role, perms: new Set<string>([...ROLES[role].perms, ...(row.extra_permissions || [])]) };
  } catch {
    return null;
  }
});

/** For pages: redirects to the login page if signed out, or back to the dashboard if not allowed. */
export async function requirePage(perm?: Permission): Promise<AdminUser> {
  const user = await getUser();
  if (!user) redirect("/admin/login");
  if (perm && !can(user, perm)) {
    redirect(can(user, "dashboard.view") ? "/admin?denied=1" : "/admin/scanner");
  }
  return user;
}

export function homeFor(user: AdminUser): string {
  return can(user, "dashboard.view") ? "/admin" : "/admin/scanner";
}
