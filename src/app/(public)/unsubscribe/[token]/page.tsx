import { one } from "@/lib/db";
import { parseUnsubToken } from "@/lib/newsletter";
import { UnsubscribeForm } from "./form";

export const dynamic = "force-dynamic";
export const metadata = { title: "Email preferences", robots: { index: false, follow: false } };

const mask = (e: string) => e.replace(/^(.).*(@.*)$/, (_m, a, d) => `${a}•••${d}`);

export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const id = parseUnsubToken(token);
  const sub = id ? await one<{ email: string; status: string }>("SELECT email, status FROM subscribers WHERE id=$1", [id]) : null;
  return (
    <div className="mx-auto max-w-md px-4 pb-8 pt-16 sm:px-6">
      <h1 className="text-4xl font-semibold">Email preferences</h1>
      {sub ? (
        <UnsubscribeForm token={token} email={mask(sub.email)} initiallySubscribed={sub.status === "subscribed"} />
      ) : (
        <p className="mt-6 text-lg text-ink/85">
          {token === "preview" ? "This is a preview link. Real emails have a personal unsubscribe link." : "This link is not valid or has expired. Reply to any of our emails and we will remove you by hand."}
        </p>
      )}
    </div>
  );
}
