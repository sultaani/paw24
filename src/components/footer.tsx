import Link from "next/link";
import { MapPin, Mail, MessageCircle } from "lucide-react";
import { formatEventDate, formatTimeRange, whatsappLink } from "@/lib/format";
import type { EventRow, Settings } from "@/lib/settings";
import { NewsletterForm } from "./newsletter-form";

export function Footer({ ev, settings }: { ev: EventRow | null; settings: Settings }) {
  const brand = settings.brand_name || "Pleasant Art World";
  return (
    <footer className="mt-24 bg-ink text-[#e9e1ec]">
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-14 sm:px-6 md:grid-cols-[1.4fr_1fr_1fr]">
        <div>
          <p className="font-display text-2xl font-semibold text-white">{brand}</p>
          {ev && (
            <p className="mt-2 max-w-sm text-sm text-[#bfb3c4]">
              {ev.name}{ev.edition ? `, ${ev.edition}` : ""}. {formatEventDate(ev.event_date)}, {formatTimeRange(ev.start_time, ev.end_time)}.
            </p>
          )}
          {settings.footer_text && <p className="mt-3 text-sm text-[#bfb3c4]">{settings.footer_text}</p>}
          <div className="relative mt-6 max-w-sm">
            <p className="font-semibold text-white">Hear about our next event</p>
            <p className="mb-3 mt-1 text-sm text-[#bfb3c4]">Join the list. We email only when there is something to tell you.</p>
            <NewsletterForm />
          </div>
        </div>
        <div className="space-y-3 text-sm">
          <p className="font-semibold text-white">Find us</p>
          {ev?.venue_name && (
            <p className="flex gap-2"><MapPin size={16} className="mt-1 shrink-0 text-blush" aria-hidden />
              <span>{ev.venue_name}{ev.venue_address ? `, ${ev.venue_address}` : ""}{ev.map_url && <> · <a className="underline decoration-blush underline-offset-4" href={ev.map_url} target="_blank" rel="noreferrer">Directions</a></>}</span>
            </p>
          )}
          {settings.whatsapp_number && (
            <p className="flex gap-2"><MessageCircle size={16} className="mt-1 shrink-0 text-blush" aria-hidden />
              <a className="underline decoration-blush underline-offset-4" href={whatsappLink(settings.whatsapp_number, "Hello Pleasant Art World")} target="_blank" rel="noreferrer">WhatsApp {settings.whatsapp_number}</a>
            </p>
          )}
          {settings.contact_email && (
            <p className="flex gap-2"><Mail size={16} className="mt-1 shrink-0 text-blush" aria-hidden />
              <a className="underline decoration-blush underline-offset-4" href={`mailto:${settings.contact_email}`}>{settings.contact_email}</a>
            </p>
          )}
        </div>
        <div className="space-y-3 text-sm">
          <p className="font-semibold text-white">Links</p>
          <ul className="space-y-2">
            <li><Link className="hover:text-white" href="/#activities">Activities</Link></li>
            <li><Link className="hover:text-white" href="/track">Track your ticket</Link></li>
            <li><Link className="hover:text-white" href="/terms">Terms and ticket use</Link></li>
            <li><Link className="hover:text-white" href="/privacy">Privacy</Link></li>
          </ul>
        </div>
      </div>
      <div className="border-t border-white/10 py-5 text-center text-xs text-[#9d90a3]">© {new Date().getFullYear()} {brand}. All rights reserved.</div>
    </footer>
  );
}
