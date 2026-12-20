"use client";
import { useState, useTransition } from "react";
import { unsubscribeAction } from "../actions";

export function UnsubscribeForm({ token, email, initiallySubscribed }: { token: string; email: string; initiallySubscribed: boolean }) {
  const [subscribed, setSubscribed] = useState(initiallySubscribed);
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();
  const change = (next: boolean) =>
    start(async () => {
      setErr("");
      const r = await unsubscribeAction(token, next);
      if (r.ok) setSubscribed(next); else setErr(r.error || "Something went wrong.");
    });
  return (
    <div className="mt-6">
      {subscribed ? (
        <>
          <p className="text-lg text-ink/85">{email} is on the Pleasant Art World mailing list. Do you want to stop getting our emails?</p>
          <button className="btn btn-primary mt-6" disabled={pending} onClick={() => change(false)}>{pending ? "Working…" : "Unsubscribe"}</button>
        </>
      ) : (
        <>
          <p className="text-lg text-ink/85">{email} will not get any more newsletters from us. Your tickets and order emails are not affected.</p>
          <button className="btn btn-ghost mt-6" disabled={pending} onClick={() => change(true)}>{pending ? "Working…" : "I changed my mind, subscribe me again"}</button>
        </>
      )}
      {err && <p role="alert" className="mt-4 text-sm font-semibold text-burgundy">{err}</p>}
    </div>
  );
}
