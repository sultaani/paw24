import Link from "next/link";
import { getUser, can } from "@/lib/auth";
import { redirect } from "next/navigation";

export const metadata = { title: "Ticket QR code", robots: { index: false } };

export default async function VerifyStub({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const user = await getUser();
  if (user && can(user, "scanner.use")) redirect(`/admin/scanner?t=${encodeURIComponent(token)}`);
  return (
    <div className="mx-auto grid min-h-[70vh] max-w-md place-items-center px-6 text-center">
      <div>
        <h1 className="text-3xl font-semibold">This is an event ticket</h1>
        <p className="mt-3 text-muted">This code is checked by our team at the entrance. Keep it private and show it at the gate. No personal details are stored in it.</p>
        <Link href="/" className="btn btn-primary mt-6">Back to the event</Link>
      </div>
    </div>
  );
}
