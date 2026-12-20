"use client";
import { useState } from "react";
import { Loader2 } from "lucide-react";

export function NewsletterForm() {
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [hp, setHp] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setMsg(null);
    try {
      const res = await fetch("/api/public/subscribe", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, name, website: hp }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) setMsg({ ok: false, text: j.error || "Something went wrong. Please try again." });
      else {
        setMsg({ ok: true, text: j.rejoin ? "You unsubscribed before, so use the link in any of our emails to rejoin." : "You are on the list. We will email you about future events." });
        if (!j.rejoin) { setEmail(""); setName(""); }
      }
    } catch {
      setMsg({ ok: false, text: "No connection. Please try again." });
    } finally { setBusy(false); }
  }

  return (
    <form onSubmit={submit} className="space-y-3" noValidate>
      <div className="grid gap-2 sm:grid-cols-[1fr_1.3fr]">
        <label className="sr-only" htmlFor="nl-name">Your name</label>
        <input id="nl-name" className="input !bg-white/95 !text-ink" placeholder="Your name (optional)" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
        <label className="sr-only" htmlFor="nl-email">Email address</label>
        <input id="nl-email" type="email" inputMode="email" className="input !bg-white/95 !text-ink" placeholder="you@example.com" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
      </div>
      {/* honeypot */}
      <div aria-hidden className="absolute -left-[9999px] h-0 w-0 overflow-hidden"><input tabIndex={-1} autoComplete="off" value={hp} onChange={(e) => setHp(e.target.value)} name="website" /></div>
      <button type="submit" disabled={busy} className="btn btn-primary w-full sm:w-auto">{busy && <Loader2 size={16} className="animate-spin" aria-hidden />} Join the list</button>
      <div aria-live="polite">{msg && <p className={`text-sm font-semibold ${msg.ok ? "text-[#9ee6b8]" : "text-[#ffb3c4]"}`}>{msg.text}</p>}</div>
    </form>
  );
}
