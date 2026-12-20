import Link from "next/link";
import { CalendarDays, Clock, MapPin, Mail, MessageCircle, Plus } from "lucide-react";
import { q } from "@/lib/db";
import { activityAvailability, getCurrentEvent, getSettings, listActivities, registrationState } from "@/lib/settings";
import { formatDateTime, formatEventDate, formatTimeRange, whatsappLink } from "@/lib/format";
import { Carousel, type Slide } from "@/components/carousel";
import { ActivityCard, type PublicActivity } from "@/components/activity-card";
import { CartBar } from "@/components/cart-bar";

export const dynamic = "force-dynamic";

const paragraphs = (s: string) => s.split(/\n{2,}/).map((x) => x.trim()).filter(Boolean);

export default async function Home() {
  const ev = await getCurrentEvent();
  if (!ev) {
    return <div className="mx-auto max-w-xl px-4 py-32 text-center"><h1 className="text-4xl">Coming soon</h1><p className="mt-4 text-muted">Event details will be published here shortly.</p></div>;
  }
  const [settings, slides, acts, faqs] = await Promise.all([
    getSettings(),
    q<Slide>("SELECT id, image_url, alt, caption, cta_label, cta_href FROM carousel_slides WHERE event_id=$1 AND is_active ORDER BY display_order, id", [ev.id]),
    listActivities(ev.id, { publicOnly: true }),
    q<{ id: number; question: string; answer: string }>("SELECT id, question, answer FROM faqs WHERE event_id=$1 ORDER BY display_order, id", [ev.id]),
  ]);
  const reg = registrationState(ev);
  const activities: PublicActivity[] = acts.map((a) => {
    const av = activityAvailability(a, reg);
    return {
      id: a.id, name: a.name, short_description: a.short_description, full_description: a.full_description, bring_note: a.bring_note,
      image_url: a.image_url, price_kobo: a.price_kobo, status: av.status, remaining: av.remaining, show_remaining: a.show_remaining,
    };
  });
  const prices = Object.fromEntries(acts.map((a) => [a.id, a.price_kobo]));
  const waHelp = whatsappLink(settings.whatsapp_number || "", "Hello Pleasant Art World, I need help with registration.");

  return (
    <>
      {/* HERO */}
      <div className="mx-auto max-w-6xl px-4 pt-4 sm:px-6 sm:pt-6">
        <Carousel slides={slides} intervalSec={Number(settings.carousel_interval) || 6}>
          <div className="max-w-xl text-white">
            <p className="inline-block rounded-full bg-burgundy px-4 py-1.5 text-sm font-semibold">{ev.edition || "Live event"}</p>
            <h1 className="mt-4 text-[2.6rem] font-semibold leading-[1.02] text-balance sm:text-6xl lg:text-7xl">{ev.name}</h1>
            {ev.theme && <p className="mt-3 font-display text-2xl italic text-blush sm:text-3xl">{ev.theme}</p>}
            <div className="mt-6 hidden sm:block">
              {reg.open ? (
                <Link href="#activities" className="btn btn-primary">Choose your activities</Link>
              ) : (
                <span className="inline-block rounded-full bg-white/90 px-5 py-3 text-sm font-semibold text-deep">Registration is closed</span>
              )}
            </div>
          </div>
        </Carousel>
      </div>

      {/* EVENT INFO */}
      <section aria-label="Event information" className="relative z-10 mx-auto -mt-8 max-w-6xl px-4 sm:-mt-12 sm:px-6">
        <div className="grid gap-px overflow-hidden rounded-3xl border border-line bg-line shadow-[0_24px_50px_-30px_rgba(112,36,119,.55)] sm:grid-cols-3">
          <InfoCell icon={<CalendarDays size={22} />} label="Date" value={formatEventDate(ev.event_date)} />
          <InfoCell icon={<Clock size={22} />} label="Time" value={formatTimeRange(ev.start_time, ev.end_time)} />
          <InfoCell icon={<MapPin size={22} />} label="Location" value={ev.venue_name || "To be announced"} sub={ev.venue_address} href={ev.map_url} />
        </div>
        <p className="mt-4 text-center text-sm text-muted">
          {reg.open && ev.registration_closes_at
            ? <>Registration closes <b className="text-ink">{formatDateTime(ev.registration_closes_at)}</b>.</>
            : !reg.open ? <b className="text-burgundy">{ev.closed_message}</b> : null}
        </p>
      </section>

      {/* ACTIVITIES */}
      <section id="activities" className="mx-auto max-w-6xl scroll-mt-20 px-4 pt-20 sm:px-6">
        <div className="max-w-2xl">
          <h2 className="text-4xl font-semibold text-balance sm:text-5xl">Choose your craft</h2>
          <p className="mt-3 text-lg text-muted text-pretty">Every activity has its own ticket. Add the ones you want, then tell us who is coming.</p>
        </div>
        {!reg.open && (
          <div role="status" className="mt-6 rounded-2xl border border-burgundy/30 bg-[#FBEFF2] px-5 py-4 text-burgundy">
            <p className="font-semibold">{ev.closed_message}</p>
            {settings.whatsapp_number && <p className="mt-1 text-sm">Already ordered? <Link href="/track" className="underline">Track your ticket</Link>.</p>}
          </div>
        )}
        {activities.length === 0 ? (
          <p className="mt-8 rounded-2xl border border-dashed border-line bg-white p-8 text-center text-muted">Activities will be announced soon.</p>
        ) : (
          <div className="mt-10 grid gap-6 md:grid-cols-2 xl:grid-cols-4">
            {activities.map((a) => <ActivityCard key={a.id} a={a} />)}
          </div>
        )}
      </section>

      {/* ABOUT */}
      <section id="about" className="mx-auto max-w-6xl scroll-mt-20 px-4 pt-24 sm:px-6">
        <div className="grid gap-10 lg:grid-cols-[1fr_1.2fr] lg:gap-16">
          <div>
            <h2 className="text-4xl font-semibold text-balance sm:text-5xl">About {ev.name}{ev.edition ? `: ${ev.edition}` : ""}</h2>
            {ev.tagline && <p className="mt-4 font-display text-xl italic text-deep">{ev.tagline}</p>}
          </div>
          <div className="max-w-prose space-y-4 text-lg leading-relaxed text-ink/85">
            {paragraphs(ev.description).map((t, i) => <p key={i} className="text-pretty">{t}</p>)}
            {ev.about && paragraphs(ev.about).map((t, i) => <p key={`a${i}`} className="text-pretty text-ink/70">{t}</p>)}
          </div>
        </div>

        <div className="mt-16 rounded-[2rem] bg-lilac p-6 sm:p-10">
          <h3 className="text-2xl font-semibold sm:text-3xl">How booking works</h3>
          <ol className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {[
              ["Pick activities", "Add a ticket for each activity and each person."],
              ["Name your guests", "Tell us who each ticket is for. Every attendee gets their own ticket."],
              ["Pay by transfer", "Use your order code as the narration, then send us the receipt on WhatsApp."],
              ["Get your tickets", "Once we confirm payment, your tickets are emailed and ready to download."],
            ].map(([t, d], i) => (
              <li key={t} className="flex gap-4">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-plum font-display text-lg font-semibold text-white" aria-hidden>{i + 1}</span>
                <div><p className="font-semibold">{t}</p><p className="mt-1 text-sm text-muted">{d}</p></div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* FAQ */}
      {faqs.length > 0 && (
        <section id="faq" className="mx-auto max-w-3xl scroll-mt-20 px-4 pt-24 sm:px-6">
          <h2 className="text-4xl font-semibold sm:text-5xl">Questions, answered</h2>
          <div className="mt-8 divide-y divide-line rounded-3xl border border-line bg-white">
            {faqs.map((f) => (
              <details key={f.id} className="group px-6 py-1">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 text-left font-semibold marker:hidden [&::-webkit-details-marker]:hidden">
                  {f.question}
                  <Plus size={20} className="shrink-0 text-plum transition-transform group-open:rotate-45" aria-hidden />
                </summary>
                <p className="whitespace-pre-line pb-5 text-ink/75 text-pretty">{f.answer}</p>
              </details>
            ))}
          </div>
        </section>
      )}

      {/* CONTACT */}
      <section id="contact" className="mx-auto max-w-6xl scroll-mt-20 px-4 pt-24 sm:px-6">
        <div className="overflow-hidden rounded-[2rem] bg-deep p-8 text-white sm:p-12 lg:flex lg:items-center lg:justify-between lg:gap-10" style={{ backgroundImage: "radial-gradient(circle at 90% 0%, rgba(255,123,232,.35), transparent 50%), radial-gradient(circle at 0% 100%, rgba(120,31,53,.8), transparent 55%)" }}>
          <div className="max-w-xl">
            <h2 className="text-3xl font-semibold sm:text-4xl text-balance">Need a hand with your booking?</h2>
            <p className="mt-3 text-blush">{settings.registration_help || "Message us and we will help you through it."}</p>
          </div>
          <div className="mt-6 flex flex-wrap gap-3 lg:mt-0">
            {settings.whatsapp_number && <a href={waHelp} target="_blank" rel="noreferrer" className="btn btn-whatsapp"><MessageCircle size={18} aria-hidden /> WhatsApp us</a>}
            {settings.contact_email && <a href={`mailto:${settings.contact_email}`} className="btn bg-white text-deep hover:bg-blush"><Mail size={18} aria-hidden /> Email us</a>}
          </div>
        </div>
      </section>

      <div className="h-24" aria-hidden />
      <CartBar prices={prices} />
    </>
  );
}

function InfoCell({ icon, label, value, sub, href }: { icon: React.ReactNode; label: string; value: string; sub?: string; href?: string }) {
  return (
    <div className="flex items-start gap-4 bg-white px-6 py-5">
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-lilac text-deep">{icon}</span>
      <div className="min-w-0">
        <p className="text-sm text-muted">{label}</p>
        <p className="font-display text-xl font-semibold leading-snug">{value}</p>
        {sub && <p className="text-sm text-muted">{sub}</p>}
        {href && <a href={href} target="_blank" rel="noreferrer" className="text-sm font-semibold text-deep underline decoration-blush decoration-2 underline-offset-4">Get directions</a>}
      </div>
    </div>
  );
}
