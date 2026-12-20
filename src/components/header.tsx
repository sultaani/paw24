"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Menu, ShoppingBag, X } from "lucide-react";
import { useCart } from "./cart";

const NAV = [
  { href: "/", label: "Home" },
  { href: "/#activities", label: "Activities" },
  { href: "/#about", label: "About the Event" },
  { href: "/track", label: "Track Your Ticket" },
  { href: "/#contact", label: "Contact" },
];

export function Header({ brand, logoUrl, registrationOpen }: { brand: string; logoUrl: string; registrationOpen: boolean }) {
  const [open, setOpen] = useState(false);
  const { count } = useCart();
  const path = usePathname();

  return (
    <header className="sticky top-0 z-40 border-b border-line/80 bg-paper/90 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-2.5 sm:px-6">
        <Link href="/" className="flex items-center gap-2.5" aria-label={`${brand} home`}>
          {/* The supplied logo has a white background, so multiply blends it into the paper colour. */}
          <img src={logoUrl} alt="" className="h-12 w-12 object-contain" />
          <span className="hidden font-display text-lg font-semibold text-deep sm:block">{brand}</span>
        </Link>

        <nav aria-label="Main" className="ml-auto hidden items-center gap-1 lg:flex">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} className={`rounded-full px-3.5 py-2 text-sm font-medium transition-colors hover:bg-lilac hover:text-deep ${path === n.href ? "text-deep" : "text-ink"}`}>
              {n.label}
            </Link>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-2 lg:ml-3">
          <Link href="/cart" className="btn btn-ghost btn-sm relative" aria-label={`Cart, ${count} ticket${count === 1 ? "" : "s"}`}>
            <ShoppingBag size={18} aria-hidden />
            <span className="hidden sm:inline">Cart</span>
            {count > 0 && <span className="grid h-5 min-w-5 place-items-center rounded-full bg-burgundy px-1 text-xs font-bold text-white">{count}</span>}
          </Link>
          {registrationOpen ? (
            <Link href="/#activities" className="btn btn-primary btn-sm hidden sm:inline-flex">Get tickets</Link>
          ) : (
            <span className="badge badge-neutral hidden sm:inline-flex">Registration closed</span>
          )}
          <button className="btn btn-ghost btn-sm lg:hidden" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls="mobile-nav" aria-label="Menu">
            {open ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </div>
      {open && (
        <nav id="mobile-nav" aria-label="Mobile" className="border-t border-line bg-paper px-4 pb-4 pt-2 lg:hidden">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} onClick={() => setOpen(false)} className="block rounded-xl px-3 py-3 text-base font-medium hover:bg-lilac">
              {n.label}
            </Link>
          ))}
        </nav>
      )}
    </header>
  );
}
