import Link from "next/link";
import { Plus } from "lucide-react";
import { requirePage } from "@/lib/auth";
import { getCurrentEvent, listActivities } from "@/lib/settings";
import { formatNaira } from "@/lib/format";
import { ActionButton } from "@/components/admin-ui";
import { PageHeader, th, td } from "@/components/admin-layout-bits";
import { moveItemAction } from "../../actions";

export const metadata = { title: "Activities and tickets" };

export default async function ActivitiesPage() {
  await requirePage("activities.manage");
  const ev = await getCurrentEvent();
  const acts = ev ? await listActivities(ev.id) : [];
  return (
    <>
      <PageHeader title="Activities and tickets" sub="Each activity is its own ticket with its own price and number of spaces. Changing a price never changes existing orders."
        actions={<Link href="/admin/activities/new" className="btn btn-primary btn-sm"><Plus size={16} aria-hidden /> Add activity</Link>} />
      <div className="overflow-x-auto rounded-3xl border border-line bg-white">
        <table className="w-full min-w-[720px]">
          <thead><tr className="border-b border-line bg-lilac/50"><th className={th}>Order</th><th className={th}>Activity</th><th className={th}>Price</th><th className={th}>Spaces taken</th><th className={th}>Capacity</th><th className={th}>Status</th></tr></thead>
          <tbody>
            {acts.map((a) => (
              <tr key={a.id} className="border-b border-line/60 last:border-0 hover:bg-lilac/40">
                <td className={td}><div className="flex gap-1"><ActionButton action={moveItemAction} fields={{ table: "activities", id: a.id, dir: -1 }} label="↑" className="btn btn-ghost btn-sm !px-3" /><ActionButton action={moveItemAction} fields={{ table: "activities", id: a.id, dir: 1 }} label="↓" className="btn btn-ghost btn-sm !px-3" /></div></td>
                <td className={td}><Link href={`/admin/activities/${a.id}`} className="font-semibold text-deep underline decoration-blush decoration-2 underline-offset-4">{a.name}</Link></td>
                <td className={`${td} font-semibold`}>{formatNaira(a.price_kobo)}</td>
                <td className={td}>{a.reserved}</td>
                <td className={td}>{a.capacity ?? "No limit"}</td>
                <td className={td}><span className={`badge ${a.is_active ? "badge-active" : "badge-neutral"}`}>{a.is_active ? "On sale" : "Hidden"}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-4 text-sm text-muted">Spaces taken counts active orders plus pending orders that still hold their space.</p>
    </>
  );
}
