import { NextResponse } from "next/server";
import { activityAvailability, getCurrentEvent, getSettings, listActivities, registrationState } from "@/lib/settings";

export const dynamic = "force-dynamic";

export async function GET() {
  const [ev, settings] = await Promise.all([getCurrentEvent(), getSettings()]);
  if (!ev) return NextResponse.json({ error: "No event" }, { status: 503 });
  const reg = registrationState(ev);
  const acts = await listActivities(ev.id, { publicOnly: true });
  return NextResponse.json(
    {
      registration: { open: reg.open, reason: reg.reason, message: ev.closed_message },
      whatsapp: settings.whatsapp_number,
      activities: acts.map((a) => {
        const av = activityAvailability(a, reg);
        return {
          id: a.id, name: a.name, slug: a.slug, price_kobo: a.price_kobo, image_url: a.image_url, short_description: a.short_description,
          status: av.status, remaining: av.remaining,
        };
      }),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
