import { requirePage } from "@/lib/auth";
import { checkinStats } from "@/lib/checkin";
import { Scanner } from "@/components/scanner";
import { PageHeader } from "@/components/admin-layout-bits";

export const metadata = { title: "Scanner and check-in" };

export default async function ScannerPage({ searchParams }: { searchParams: Promise<{ t?: string }> }) {
  await requirePage("scanner.use");
  const { t } = await searchParams;
  const stats = await checkinStats();
  return (
    <>
      <PageHeader title="Scanner and check-in" sub="Scan each guest's QR code at the entrance. Every ticket works once." />
      <Scanner initialToken={t} stats={stats} />
    </>
  );
}
