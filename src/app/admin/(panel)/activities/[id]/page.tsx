import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requirePage } from "@/lib/auth";
import { getActivity } from "@/lib/settings";
import { toLagosInput } from "@/lib/format";
import { ActionForm, ImageField } from "@/components/admin-ui";
import { Card, Field, PageHeader } from "@/components/admin-layout-bits";
import { archiveActivityAction, saveActivityAction } from "../../../actions";

export const metadata = { title: "Edit activity" };

export default async function ActivityEdit({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ created?: string }> }) {
  await requirePage("activities.manage");
  const { id } = await params;
  const { created } = await searchParams;
  const isNew = id === "new";
  const a = isNew ? null : await getActivity(Number(id));
  if (!isNew && !a) notFound();
  return (
    <>
      <Link href="/admin/activities" className="mb-3 inline-flex items-center gap-1.5 text-sm font-semibold text-deep"><ArrowLeft size={16} aria-hidden /> All activities</Link>
      <PageHeader title={isNew ? "Add activity" : a!.name} sub={isNew ? "Create a new ticket type." : `${a!.reserved} space${a!.reserved === 1 ? "" : "s"} taken right now.`} />
      {created && <p role="status" className="mb-4 rounded-xl bg-[#E9F7EE] px-4 py-3 text-sm font-semibold text-[#14663a]">Activity created.</p>}
      <ActionForm action={saveActivityAction} submit={isNew ? "Create activity" : "Save changes"} className="space-y-6">
        {a && <input type="hidden" name="id" value={a.id} />}
        <Card title="Basics">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Activity name"><input name="name" className="input" defaultValue={a?.name} required /></Field>
            <Field label="Web address name" hint="Used internally. Leave blank to create it from the name."><input name="slug" className="input" defaultValue={a?.slug} /></Field>
            <Field label="Short description" className="sm:col-span-2" hint="Shown on the ticket card."><input name="short_description" className="input" defaultValue={a?.short_description} /></Field>
            <Field label="Full description" className="sm:col-span-2" hint="Shown under More details."><textarea name="full_description" className="input" rows={4} defaultValue={a?.full_description} /></Field>
            <Field label="What to bring (optional)" className="sm:col-span-2"><input name="bring_note" className="input" defaultValue={a?.bring_note} /></Field>
            <div className="sm:col-span-2"><ImageField name="image_url" label="Card image" defaultValue={a?.image_url} /></div>
          </div>
        </Card>
        <Card title="Price and spaces">
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Ticket price (₦)"><input name="price" inputMode="decimal" className="input" defaultValue={a ? String(a.price_kobo / 100) : ""} required /></Field>
            <Field label="Number of spaces" hint="Leave empty for no limit."><input name="capacity" inputMode="numeric" className="input" defaultValue={a?.capacity ?? ""} /></Field>
            <Field label="Display order"><input name="display_order" type="number" className="input" defaultValue={a?.display_order ?? 99} /></Field>
            <label className="flex items-center gap-2 text-sm sm:col-span-3"><input type="checkbox" name="show_remaining" defaultChecked={a?.show_remaining ?? true} className="h-4 w-4" /> Show &quot;spaces left&quot; on the website when 10 or fewer remain</label>
          </div>
        </Card>
        <Card title="Availability" sub="Times are in Lagos time.">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Sales start (optional)"><input type="datetime-local" name="sales_start_at" className="input" defaultValue={toLagosInput(a?.sales_start_at)} /></Field>
            <Field label="Sales end (optional)" hint="Registration closing still applies."><input type="datetime-local" name="sales_end_at" className="input" defaultValue={toLagosInput(a?.sales_end_at)} /></Field>
            <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" name="is_active" defaultChecked={a?.is_active ?? true} className="h-4 w-4" /> Show this activity on the website and allow ticket sales</label>
          </div>
        </Card>
      </ActionForm>
      {a && (
        <Card title="Remove activity" className="mt-6" sub="Activities that already have tickets are archived and hidden, never deleted, so existing orders stay intact.">
          <ActionForm action={archiveActivityAction} submit="Remove activity" submitClass="btn btn-danger btn-sm" confirm={`Remove ${a.name}? It will disappear from the website.`}><input type="hidden" name="id" value={a.id} /></ActionForm>
        </Card>
      )}
    </>
  );
}
