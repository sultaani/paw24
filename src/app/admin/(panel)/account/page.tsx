import { requirePage, ROLES } from "@/lib/auth";
import { ActionForm } from "@/components/admin-ui";
import { Card, Field, PageHeader } from "@/components/admin-layout-bits";
import { changePasswordAction } from "../../actions";

export const metadata = { title: "My account" };

export default async function AccountPage() {
  const u = await requirePage();
  return (
    <>
      <PageHeader title="My account" sub={`${u.name} · ${u.email} · ${ROLES[u.role].label}`} />
      <Card title="Change password">
        <ActionForm action={changePasswordAction} submit="Change password" resetOnSuccess className="grid max-w-md gap-4">
          <Field label="Current password"><input name="current" type="password" autoComplete="current-password" className="input" required /></Field>
          <Field label="New password" hint="At least 10 characters."><input name="password" type="password" autoComplete="new-password" minLength={10} className="input" required /></Field>
          <Field label="Confirm new password"><input name="confirm" type="password" autoComplete="new-password" minLength={10} className="input" required /></Field>
        </ActionForm>
      </Card>
    </>
  );
}
