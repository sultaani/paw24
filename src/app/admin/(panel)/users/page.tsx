import { q } from "@/lib/db";
import { requirePage, PERMISSIONS, ROLES } from "@/lib/auth";
import { formatDateTime } from "@/lib/format";
import { ActionForm } from "@/components/admin-ui";
import { Card, Field, PageHeader } from "@/components/admin-layout-bits";
import { saveUserAction } from "../../actions";

export const metadata = { title: "Admin users" };

function UserForm({ u }: { u?: any }) {
  const rolePerms = (r: string) => (ROLES[r as keyof typeof ROLES]?.perms ?? []) as string[];
  return (
    <ActionForm action={saveUserAction} submit={u ? "Save user" : "Create user"} resetOnSuccess={!u} className="space-y-4" submitClass="btn btn-primary btn-sm">
      {u && <input type="hidden" name="id" value={u.id} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name"><input name="name" className="input" defaultValue={u?.name} required /></Field>
        <Field label="Email"><input name="email" type="email" className="input" defaultValue={u?.email} required /></Field>
        <Field label="Role"><select name="role" className="input" defaultValue={u?.role ?? "checkin"}>{Object.entries(ROLES).map(([k, r]) => <option key={k} value={k}>{r.label}</option>)}</select></Field>
        <Field label={u ? "New password (leave blank to keep)" : "Password"} hint="At least 10 characters."><input name="password" type="password" autoComplete="new-password" className="input" minLength={10} required={!u} /></Field>
      </div>
      <details className="rounded-2xl border border-line p-4">
        <summary className="cursor-pointer text-sm font-semibold">Extra permissions beyond the role</summary>
        <p className="mt-2 text-xs text-muted">Super Administrators always have everything. For other roles, tick anything this person should also be allowed to do.</p>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {Object.entries(PERMISSIONS).map(([k, label]) => (
            <label key={k} className="flex items-center gap-2 text-sm"><input type="checkbox" name="extra" value={k} defaultChecked={u?.extra_permissions?.includes(k)} className="h-4 w-4" /> {label}</label>
          ))}
        </div>
      </details>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="is_active" defaultChecked={u?.is_active ?? true} className="h-4 w-4" /> Account is active</label>
    </ActionForm>
  );
}

export default async function UsersPage() {
  await requirePage("users.manage");
  const users = await q<any>("SELECT id, name, email, role, extra_permissions, is_active, last_login_at FROM admin_users ORDER BY id");
  return (
    <>
      <PageHeader title="Admin users" sub="Super Administrators run everything. Event Managers handle orders, content and reports. Check-in Staff can only use the scanner." />
      <div className="space-y-6">
        {users.map((u: any) => (
          <Card key={u.id} title={u.name} sub={`${ROLES[u.role as keyof typeof ROLES]?.label ?? u.role} · ${u.email} · ${u.is_active ? "Active" : "Deactivated"} · Last sign-in ${u.last_login_at ? formatDateTime(u.last_login_at) : "never"}`}>
            <UserForm u={u} />
          </Card>
        ))}
        <Card title="Add a user"><UserForm /></Card>
      </div>
    </>
  );
}
