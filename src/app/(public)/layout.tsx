import type { Metadata } from "next";
// The decorative heading font is only needed on the public site, so the admin panel never downloads it.
import "@fontsource-variable/fraunces/full.css";
import { CartProvider } from "@/components/cart";
import { Header } from "@/components/header";
import { Footer } from "@/components/footer";
import { getCurrentEvent, getSettings, registrationState } from "@/lib/settings";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const [ev, s] = await Promise.all([getCurrentEvent(), getSettings()]);
  const brand = s.brand_name || "Pleasant Art World";
  const title = ev ? `${ev.name}${ev.edition ? `: ${ev.edition}` : ""} | ${brand}` : brand;
  return {
    title: { default: title, template: `%s | ${ev?.name ?? brand}` },
    description: ev?.tagline || ev?.description?.slice(0, 160) || "",
    openGraph: { title, description: ev?.tagline || "", type: "website" },
  };
}

export default async function PublicLayout({ children }: { children: React.ReactNode }) {
  const [ev, settings] = await Promise.all([getCurrentEvent(), getSettings()]);
  const reg = ev ? registrationState(ev) : { open: false };
  return (
    <CartProvider>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-full focus:bg-white focus:px-4 focus:py-2">Skip to content</a>
      <Header brand={settings.brand_name || "Pleasant Art World"} logoUrl={settings.logo_url || "/logo.png"} registrationOpen={reg.open} />
      <main id="main">{children}</main>
      <Footer ev={ev} settings={settings} />
    </CartProvider>
  );
}
