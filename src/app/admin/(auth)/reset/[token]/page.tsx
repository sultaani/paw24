import Link from "next/link";
import { ActionForm } from "@/components/admin-ui";
import { resetPasswordAction } from "../../../actions";

export const metadata = { title: "Choose a new password | Admin" };

export default async function ResetPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return (
    <>
      <h1 className="text-3xl font-semibold">Choose a new password</h1>
      <ActionForm action={resetPasswordAction} submit="Update password" className="mt-5 space-y-4" submitClass="btn btn-primary w-full">
        <input type="hidden" name="token" value={token} />
        <div><label className="field-label" htmlFor="password">New password</label><input id="password" name="password" type="password" autoComplete="new-password" minLength={10} className="input" required /><p className="field-hint">At least 10 characters.</p></div>
        <div><label className="field-label" htmlFor="confirm">Confirm password</label><input id="confirm" name="confirm" type="password" autoComplete="new-password" minLength={10} className="input" required /></div>
      </ActionForm>
      <p className="mt-4 text-sm"><Link href="/admin/login" className="font-semibold text-deep underline">Back to sign in</Link></p>
    </>
  );
}
