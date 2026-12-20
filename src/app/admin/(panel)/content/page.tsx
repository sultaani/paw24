import { q } from "@/lib/db";
import { requirePage } from "@/lib/auth";
import { getCurrentEvent, getSettings } from "@/lib/settings";
import { toLagosInput } from "@/lib/format";
import { ActionButton, ActionForm, ImageField } from "@/components/admin-ui";
import { Card, Field, PageHeader } from "@/components/admin-layout-bits";
import { deleteItemAction, moveItemAction, saveEventAction, saveFaqAction, saveRegistrationAction, saveSiteTextAction, saveSlideAction } from "../../actions";

export const metadata = { title: "Website content" };

export default async function ContentPage() {
  await requirePage("content.manage");
  const ev = await getCurrentEvent();
  if (!ev) return <PageHeader title="Website content" sub="No event configured." />;
  const [s, slides, faqs] = await Promise.all([
    getSettings(),
    q<any>("SELECT * FROM carousel_slides WHERE event_id=$1 ORDER BY display_order, id", [ev.id]),
    q<any>("SELECT * FROM faqs WHERE event_id=$1 ORDER BY display_order, id", [ev.id]),
  ]);
  const links = [["event", "Event details"], ["registration", "Registration"], ["carousel", "Image carousel"], ["faq", "FAQ"], ["text", "Footer, terms and logo"]];
  return (
    <>
      <PageHeader title="Website content" sub="Everything visitors see on the public website. Changes go live as soon as you save." />
      <nav className="mb-6 flex flex-wrap gap-2" aria-label="Sections">{links.map(([id, t]) => <a key={id} href={`#${id}`} className="btn btn-ghost btn-sm">{t}</a>)}</nav>
      <div className="space-y-6">
        <Card id="event" title="Event details">
          <ActionForm action={saveEventAction} submit="Save event details" className="grid gap-4 sm:grid-cols-2">
            <Field label="Event name"><input name="name" className="input" defaultValue={ev.name} required /></Field>
            <Field label="Edition"><input name="edition" className="input" defaultValue={ev.edition} /></Field>
            <Field label="Theme"><input name="theme" className="input" defaultValue={ev.theme} /></Field>
            <Field label="One-line tagline"><input name="tagline" className="input" defaultValue={ev.tagline} /></Field>
            <Field label="Event date"><input type="date" name="event_date" className="input" defaultValue={ev.event_date ?? ""} /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Starts"><input type="time" name="start_time" className="input" defaultValue={ev.start_time} /></Field>
              <Field label="Ends"><input type="time" name="end_time" className="input" defaultValue={ev.end_time} /></Field>
            </div>
            <Field label="Venue name"><input name="venue_name" className="input" defaultValue={ev.venue_name} /></Field>
            <Field label="Venue address or directions" hint="Please add the full address of the venue."><input name="venue_address" className="input" defaultValue={ev.venue_address} /></Field>
            <Field label="Map link (optional)" className="sm:col-span-2" hint="A Google Maps share link adds a Get directions link."><input name="map_url" type="url" className="input" defaultValue={ev.map_url} placeholder="https://maps.app.goo.gl/..." /></Field>
            <Field label="Event description" className="sm:col-span-2" hint="Leave a blank line between paragraphs."><textarea name="description" className="input" rows={6} defaultValue={ev.description} /></Field>
            <Field label="About the organizer (optional)" className="sm:col-span-2"><textarea name="about" className="input" rows={4} defaultValue={ev.about} /></Field>
          </ActionForm>
        </Card>

        <Card id="registration" title="Registration" sub="Registration closes automatically at the deadline. You can reopen it or set a new deadline at any time. Times are Lagos time.">
          <ActionForm action={saveRegistrationAction} submit="Save registration settings" className="grid gap-4 sm:grid-cols-2">
            <label className="flex items-center gap-2 text-sm font-semibold sm:col-span-2"><input type="checkbox" name="registration_enabled" defaultChecked={ev.registration_enabled} className="h-4 w-4" /> Registration is switched on</label>
            <Field label="Opens (optional)"><input type="datetime-local" name="registration_opens_at" className="input" defaultValue={toLagosInput(ev.registration_opens_at)} /></Field>
            <Field label="Closes (deadline)"><input type="datetime-local" name="registration_closes_at" className="input" defaultValue={toLagosInput(ev.registration_closes_at)} /></Field>
            <Field label="Message shown when closed" className="sm:col-span-2"><input name="closed_message" className="input" defaultValue={ev.closed_message} /></Field>
            <Field label="Hold spaces for pending orders (minutes)" hint="0 keeps spaces held until you cancel the order. A number such as 1440 releases unpaid spaces after a day." className="sm:col-span-2"><input name="pending_hold_minutes" type="number" min={0} className="input max-w-xs" defaultValue={ev.pending_hold_minutes} /></Field>
          </ActionForm>
        </Card>

        <Card id="carousel" title="Image carousel" sub="The large images at the top of the home page. Use landscape photos of the activities.">
          <ul className="space-y-5">
            {slides.map((sl: any, i: number) => (
              <li key={sl.id} className="rounded-2xl border border-line p-4">
                <ActionForm action={saveSlideAction} submit="Save slide" className="grid gap-4 sm:grid-cols-2" submitClass="btn btn-primary btn-sm">
                  <input type="hidden" name="id" value={sl.id} />
                  <div className="sm:col-span-2"><ImageField name="image_url" label={`Slide ${i + 1}`} defaultValue={sl.image_url} /></div>
                  <Field label="Caption"><input name="caption" className="input" defaultValue={sl.caption} /></Field>
                  <Field label="Image description (for screen readers)"><input name="alt" className="input" defaultValue={sl.alt} /></Field>
                  <Field label="Button text (optional)"><input name="cta_label" className="input" defaultValue={sl.cta_label} /></Field>
                  <Field label="Button link" hint="For example #activities or https://..."><input name="cta_href" className="input" defaultValue={sl.cta_href} /></Field>
                  <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" name="is_active" defaultChecked={sl.is_active} className="h-4 w-4" /> Show this slide</label>
                </ActionForm>
                <div className="mt-3 flex flex-wrap gap-2 border-t border-line pt-3">
                  <ActionButton action={moveItemAction} fields={{ table: "carousel_slides", id: sl.id, dir: -1 }} label="Move up" />
                  <ActionButton action={moveItemAction} fields={{ table: "carousel_slides", id: sl.id, dir: 1 }} label="Move down" />
                  <ActionButton action={deleteItemAction} fields={{ table: "carousel_slides", id: sl.id }} label="Delete" confirm="Delete this slide?" className="btn btn-ghost btn-sm !text-burgundy" />
                </div>
              </li>
            ))}
          </ul>
          <div className="mt-6 rounded-2xl border border-dashed border-plum/50 bg-lilac/50 p-4">
            <h3 className="font-display text-lg font-semibold">Add a slide</h3>
            <ActionForm action={saveSlideAction} submit="Add slide" resetOnSuccess className="mt-3 grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2"><ImageField name="image_url" label="Image" /></div>
              <Field label="Caption"><input name="caption" className="input" /></Field>
              <Field label="Image description"><input name="alt" className="input" /></Field>
              <Field label="Button text (optional)"><input name="cta_label" className="input" /></Field>
              <Field label="Button link"><input name="cta_href" className="input" /></Field>
            </ActionForm>
          </div>
        </Card>

        <Card id="faq" title="Frequently asked questions">
          <ul className="space-y-4">
            {faqs.map((f: any) => (
              <li key={f.id} className="rounded-2xl border border-line p-4">
                <ActionForm action={saveFaqAction} submit="Save" className="space-y-3" submitClass="btn btn-primary btn-sm">
                  <input type="hidden" name="id" value={f.id} />
                  <Field label="Question"><input name="question" className="input" defaultValue={f.question} /></Field>
                  <Field label="Answer"><textarea name="answer" className="input" rows={3} defaultValue={f.answer} /></Field>
                </ActionForm>
                <div className="mt-3 flex flex-wrap gap-2 border-t border-line pt-3">
                  <ActionButton action={moveItemAction} fields={{ table: "faqs", id: f.id, dir: -1 }} label="Move up" />
                  <ActionButton action={moveItemAction} fields={{ table: "faqs", id: f.id, dir: 1 }} label="Move down" />
                  <ActionButton action={deleteItemAction} fields={{ table: "faqs", id: f.id }} label="Delete" confirm="Delete this question?" className="btn btn-ghost btn-sm !text-burgundy" />
                </div>
              </li>
            ))}
          </ul>
          <div className="mt-6 rounded-2xl border border-dashed border-plum/50 bg-lilac/50 p-4">
            <h3 className="font-display text-lg font-semibold">Add a question</h3>
            <ActionForm action={saveFaqAction} submit="Add question" resetOnSuccess className="mt-3 space-y-3">
              <Field label="Question"><input name="question" className="input" /></Field>
              <Field label="Answer"><textarea name="answer" className="input" rows={3} /></Field>
            </ActionForm>
          </div>
        </Card>

        <Card id="text" title="Footer, terms, privacy and logo">
          <ActionForm action={saveSiteTextAction} submit="Save" className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2"><ImageField name="logo_url" label="Brand logo" defaultValue={s.logo_url} hint="Leave empty to use the standard Pleasant Art World logo. Used on the website and on tickets." /></div>
            <Field label="Footer text"><input name="footer_text" className="input" defaultValue={s.footer_text} /></Field>
            <Field label="Seconds between carousel slides"><input name="carousel_interval" type="number" min={3} max={30} className="input" defaultValue={s.carousel_interval || "6"} /></Field>
            <Field label="Help message (contact section)" className="sm:col-span-2"><input name="registration_help" className="input" defaultValue={s.registration_help} /></Field>
            <Field label="Terms and ticket use" className="sm:col-span-2"><textarea name="terms" className="input" rows={5} defaultValue={s.terms} /></Field>
            <Field label="Privacy notice" className="sm:col-span-2"><textarea name="privacy" className="input" rows={5} defaultValue={s.privacy} /></Field>
          </ActionForm>
        </Card>
      </div>
    </>
  );
}
