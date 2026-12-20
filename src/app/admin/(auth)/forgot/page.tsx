import Link from "next/link";
import { ActionForm } from "@/components/admin-ui";
import { forgotPasswordAction } from "../../actions";

export const metadata = { title: "Reset password | Admin" };

export default function ForgotPage() {
  return (
    <>
      <h1 className="text-3xl font-semibold">Reset your password</h1>
      <p className="mt-2 text-sm text-muted">Enter your admin email and we will send you a link to choose a new password.</p>
      <ActionForm action={forgotPasswordAction} submit="Send reset link" className="mt-5 space-y-4" submitClass="btn btn-primary w-full">
        <div><label className="field-label" htmlFor="email">Email</label><input id="email" name="email" type="email" className="input" required /></div>
      </ActionForm>
      <p className="mt-4 text-sm"><Link href="/admin/login" className="font-semibold text-deep underline">Back to sign in</Link></p>
    </>
  );
}
