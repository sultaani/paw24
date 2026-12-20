import type { Metadata, Viewport } from "next";
import "@fontsource/poppins/400.css";
import "@fontsource/poppins/500.css";
import "@fontsource/poppins/600.css";
import "@fontsource/poppins/700.css";
import "@fontsource-variable/fraunces/full.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "Pleasant Art World",
  description: "Hands-on art experiences by Pleasant Art World.",
  metadataBase: process.env.SITE_URL ? new URL(process.env.SITE_URL) : undefined,
};

export const viewport: Viewport = { themeColor: "#702477", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-NG">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
