"use client";
import { useState } from "react";
import { ActionForm, ImageField } from "@/components/admin-ui";
import { Field } from "@/components/admin-layout-bits";
import { saveNewsletterAction, sendTestAction } from "@/app/admin/newsletter-actions";

type N = { id: number; subject: string; preheader: string; body: string; image_url: string; button_label: string; button_url: string; audience: string; updated_at: string };
export type AudienceOption = { value: string; label: string };

const WELCOME = `Hi {first_name},

You filled in our form for Color & Chill, and you said we could keep in touch. Thank you. We are Pleasant Art World, and we are back with our next event.

(Write the details here: what it is, the date, the place.)

Tickets and details are on our website. If you would rather not hear from us, the link at the bottom of this email removes you in one tap.`;

export function NewsletterEditor({ n, audiences, userEmail }: { n: N; audiences: AudienceOption[]; userEmail: string }) {
  const [version, setVersion] = useState(0);
  const [body, setBody] = useState(n.body);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
      <div className="space-y-6">
        <section className="panel">
          <h2 className="text-xl font-semibold">Write</h2>
          <ActionForm action={saveNewsletterAction} submit="Save draft" onDone={(r) => r.ok && setVersion((v) => v + 1)} className="mt-4 space-y-4">
            <input type="hidden" name="id" value={n.id} />
            <Field label="Subject"><input name="subject" className="input" defaultValue={n.subject} maxLength={150} required /></Field>
            <Field label="Preview text" hint="The grey line shown after the subject in most inboxes."><input name="preheader" className="input" defaultValue={n.preheader} maxLength={150} /></Field>
            <Field label="Message" hint="Leave a blank line between paragraphs. Use **double stars** for bold. {first_name} becomes each person's first name, in the subject too.">
              <textarea name="body" className="input !min-h-[260px]" value={body} onChange={(e) => setBody(e.target.value)} maxLength={20000} />
            </Field>
            {!body.trim() && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setBody(WELCOME)}>Start from a welcome message</button>}
            <ImageField name="image_url" defaultValue={n.image_url} label="Header image (optional)" hint="Shown at the top of the email." />
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Button text (optional)"><input name="button_label" className="input" defaultValue={n.button_label} maxLength={60} placeholder="Get your ticket" /></Field>
              <Field label="Button link"><input name="button_url" className="input" defaultValue={n.button_url} placeholder="https://" /></Field>
            </div>
            <Field label="Send to">
              <select name="audience" className="input" defaultValue={n.audience}>
                {audiences.map((a) => <option key={a.value} value={a.value}>{a.label}</option>)}
              </select>
            </Field>
          </ActionForm>
        </section>
        <section className="panel">
          <h2 className="text-xl font-semibold">Send a test</h2>
          <p className="mt-1 text-sm text-muted">Sends the saved draft to one address so you can check it on your phone.</p>
          <ActionForm action={sendTestAction} submit="Send test" submitClass="btn btn-ghost" className="mt-4 space-y-3">
            <input type="hidden" name="id" value={n.id} />
            <Field label="Email address"><input name="to" type="email" required className="input" defaultValue={userEmail} /></Field>
          </ActionForm>
        </section>
      </div>
      <section className="panel h-fit xl:sticky xl:top-6">
        <h2 className="text-xl font-semibold">Preview</h2>
        <p className="mt-1 text-sm text-muted">Shows the last saved draft.</p>
        <iframe key={version} title="Newsletter preview" src={`/api/admin/newsletters/${n.id}/preview?v=${version}`} className="mt-4 h-[640px] w-full rounded-2xl border border-line bg-[#F7F4F0]" sandbox="" />
      </section>
    </div>
  );
}
