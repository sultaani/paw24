import Link from "next/link";
import { notFound } from "next/navigation";
import { MessageCircle } from "lucide-react";
import { getOrderByRef } from "@/lib/orders";
import { getSettings } from "@/lib/settings";
import { fillTemplate, formatNaira, whatsappLink } from "@/lib/format";
import { paySig, verifySig } from "@/lib/tickets";
import { CopyButton } from "@/components/ui";
import { ReceiptUpload } from "@/components/receipt-upload";

export const dynamic = "force-dynamic";
export const metadata = { title: "Complete your payment", robots: { index: false } };

export default async function PayPage({ params, searchParams }: { params: Promise<{ ref: string }>; searchParams: Promise<{ k?: string }> }) {
  const { ref } = await params;
  const { k } = await searchParams;
  const reference = ref.toUpperCase();
  const [o, s] = await Promise.all([getOrderByRef(reference), getSettings()]);
  if (!o) notFound();
  const canUpload = verifySig(paySig(reference), k);
  const msg = fillTemplate(s.whatsapp_message || "", { ref: o.reference, amount: formatNaira(o.total_kobo), name: o.purchaser_name });
  const wa = whatsappLink(s.whatsapp_number || "", msg);

  if (o.status !== "pending") {
    return (
      <div className="mx-auto max-w-xl px-4 pb-8 pt-16 text-center sm:px-6">
        <h1 className="text-4xl font-semibold">{o.status === "active" ? "Payment confirmed" : "This order was cancelled"}</h1>
        <p className="mt-3 text-muted">{o.status === "active" ? "Your tickets are ready to download." : `If you think this is a mistake, contact us on WhatsApp ${s.whatsapp_number}.`}</p>
        <Link href={`/track?ref=${o.reference}`} className="btn btn-primary mt-6">Track your ticket</Link>
      </div>
    );
  }

  const row = (label: string, value: string, copy = false, big = false) => (
    <div className="flex items-center justify-between gap-3 py-3">
      <div className="min-w-0">
        <dt className="text-sm text-muted">{label}</dt>
        <dd className={`break-words font-semibold ${big ? "font-display text-2xl tracking-wide text-deep" : "text-lg"}`}>{value}</dd>
      </div>
      {copy && <CopyButton value={value} />}
    </div>
  );

  return (
    <div className="mx-auto max-w-3xl px-4 pb-8 pt-10 sm:px-6">
      <p className="badge badge-pending">Order placed · Awaiting payment</p>
      <h1 className="mt-3 text-4xl font-semibold text-balance sm:text-5xl">One more step: send your payment</h1>
      <p className="mt-3 max-w-xl text-lg text-muted text-pretty">Transfer the exact amount below. Your tickets become valid only after we confirm the payment in our bank account.</p>

      <div className="mt-8 overflow-hidden rounded-[2rem] border border-line bg-white shadow-[0_24px_50px_-34px_rgba(112,36,119,.6)]">
        <div className="bg-deep px-6 py-6 text-white sm:px-8" style={{ backgroundImage: "radial-gradient(circle at 100% 0%, rgba(255,123,232,.4), transparent 55%)" }}>
          <p className="text-sm text-blush">Amount to transfer</p>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="font-display text-5xl font-semibold">{formatNaira(o.total_kobo)}</p>
            <CopyButton value={String(o.total_kobo / 100)} label="Copy amount" />
          </div>
        </div>
        <dl className="divide-y divide-line px-6 sm:px-8">
          {row("Bank", s.bank_name || "")}
          {row("Account name", s.account_name || "")}
          {row("Account number", s.account_number || "", true, true)}
          {row("Narration (use this exactly)", o.reference, true, true)}
        </dl>
        <div className="border-t border-dashed border-[#d9c3de] bg-lilac px-6 py-4 text-sm text-deep sm:px-8">
          Put your order code <b>{o.reference}</b> as the transfer narration so we can match your payment quickly.
        </div>
      </div>

      <section className="panel mt-6">
        <h2 className="text-2xl font-semibold">Then send us your receipt</h2>
        <ol className="mt-4 list-decimal space-y-2 pl-5 text-ink/85">
          <li>Take a screenshot or photo of your transfer receipt.</li>
          <li>Tap the button below to open WhatsApp with your order code filled in.</li>
          <li>Attach the receipt and send it.</li>
        </ol>
        <div className="mt-5 flex flex-col gap-4 sm:flex-row sm:items-start">
          <a href={wa} target="_blank" rel="noreferrer" className="btn btn-whatsapp"><MessageCircle size={18} aria-hidden /> Send receipt on WhatsApp</a>
          {canUpload && <ReceiptUpload reference={o.reference} k={k} already={!!o.receipt_media_id} />}
        </div>
        <p className="mt-4 text-sm text-muted">Opening WhatsApp does not confirm your payment. We activate your order after we see the money in our account.</p>
      </section>

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <Link href={`/track?ref=${o.reference}`} className="btn btn-ghost">Track your ticket</Link>
        <p className="text-sm text-muted">Save your order code: <b className="text-ink">{o.reference}</b>. We also emailed it to you.</p>
      </div>
    </div>
  );
}
