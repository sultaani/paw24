import { requirePage } from "@/lib/auth";
import { activityAvailability, getCurrentEvent, listActivities, registrationState } from "@/lib/settings";
import { WalkInForm } from "@/components/walkin-form";
import { PageHeader } from "@/components/admin-layout-bits";

export const metadata = { title: "Walk-in order" };

export default async function NewOrder() {
  await requirePage("orders.create");
  const ev = await getCurrentEvent();
  const acts = ev ? (await listActivities(ev.id, { publicOnly: true })).map((a) => ({ id: a.id, name: a.name, price_kobo: a.price_kobo, remaining: activityAvailability(a, { open: true, reason: null }).remaining })) : [];
  return (
    <>
      <PageHeader title="Walk-in order" sub="For guests who pay in person or need help registering. Works even after online registration closes." />
      <WalkInForm acts={acts} />
    </>
  );
}
