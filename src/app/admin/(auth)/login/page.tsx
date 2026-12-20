import Link from "next/link";
import { redirect } from "next/navigation";
import { getUser, homeFor } from "@/lib/auth";
import { ActionForm } from "@/components/admin-ui";
import { loginAction } from "../../actions";

export const metadata = { title: "Sign in | Admin" };
export const dynamic = "force-dynamic";

export default async function LoginPage() {
  const u = await getUser();
  if (u) redirect(homeFor(u));
  return (
    <>
      <h1 className="text-3xl font-semibold">Sign in</h1>
      <ActionForm action={loginAction} submit="Sign in" className="mt-5 space-y-4" submitClass="btn btn-primary w-full">
        <div><label className="field-label" htmlFor="email">Email</label><input id="email" name="email" type="email" autoComplete="username" className="input" required /></div>
        <div><label className="field-label" htmlFor="password">Password</label><input id="password" name="password" type="password" autoComplete="current-password" className="input" required /></div>
      </ActionForm>
      <p className="mt-4 text-sm"><Link href="/admin/forgot" className="font-semibold text-deep underline">Forgot your password?</Link></p>
    </>
  );
}
