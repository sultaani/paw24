"use client";
import { useEffect, useState } from "react";
import { WifiOff } from "lucide-react";

/** Registers the service worker that keeps the admin app's files on the phone, so repeat opens need very little data. */
export function SwRegister() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/admin" }).catch(() => {});
  }, []);
  return null;
}

export function OfflineBanner() {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    const sync = () => setOnline(navigator.onLine);
    sync();
    window.addEventListener("online", sync);
    window.addEventListener("offline", sync);
    return () => { window.removeEventListener("online", sync); window.removeEventListener("offline", sync); };
  }, []);
  if (online) return null;
  return (
    <p role="status" className="mb-4 flex items-start gap-2 rounded-xl bg-[#FFF1D6] px-4 py-3 text-sm font-semibold text-[#7a4b00]">
      <WifiOff size={18} className="mt-0.5 shrink-0" aria-hidden /> No connection. The scanner still works if you downloaded the ticket list. Other pages may not load or save until the signal returns.
    </p>
  );
}

/** Only an explicit sign-out wipes saved pages and the saved ticket list. An expired session must not, or a phone could lose its offline list mid-event. */
export function WipeOnLogout() {
  useEffect(() => {
    try {
      Object.keys(localStorage).filter((k) => k.startsWith("paw_gate")).forEach((k) => localStorage.removeItem(k));
    } catch {}
    try { caches.keys().then((ks) => ks.filter((k) => k.startsWith("paw-pages")).forEach((k) => caches.delete(k))); } catch {}
  }, []);
  return null;
}
