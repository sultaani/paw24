import { requirePage } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { whatsappLink, whatsappNumber } from "@/lib/format";
import { ActionButton, ActionForm } from "@/components/admin-ui";
import { Card, Field, PageHeader } from "@/components/admin-layout-bits";
import { saveContactAction, saveEmailSettingsAction, savePaymentAction, sendTestEmailAction } from "../../actions";

export const metadata = { title: "Settings" };

export default async function SettingsPage() {
  await requirePage("settings.manage");
  const s = await getSettings();
  const smtp = !!(process.env.SMTP_HOST || (process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD));
  return (
    <>
      <PageHeader title="Settings" sub="Payment details, contact numbers and email. Changes apply immediately to the website, emails and tickets." />
      <div className="space-y-6">
        <Card title="Bank transfer details" sub="Shown to customers after they place an order. Double-check before saving.">
          <ActionForm action={savePaymentAction} submit="Save payment details" className="grid gap-4 sm:grid-cols-3">
            <Field label="Bank"><input name="bank_name" className="input" defaultValue={s.bank_name} required /></Field>
            <Field label="Account name"><input name="account_name" className="input" defaultValue={s.account_name} required /></Field>
            <Field label="Account number"><input name="account_number" inputMode="numeric" className="input" defaultValue={s.account_number} required /></Field>
          </ActionForm>
        </Card>

        <Card title="Contact and WhatsApp">
          <ActionForm action={saveContactAction} submit="Save contact settings" className="grid gap-4 sm:grid-cols-2">
            <Field label="Brand name"><input name="brand_name" className="input" defaultValue={s.brand_name} /></Field>
            <Field label="Public contact email" hint="Shown on the website and in emails."><input name="contact_email" type="email" className="input" defaultValue={s.contact_email} /></Field>
            <Field label="New-order alerts go to" hint="Every new order and uploaded receipt emails this address."><input name="notify_email" type="email" className="input" defaultValue={s.notify_email} required /></Field>
            <Field label="WhatsApp number" hint={`Opens as https://wa.me/${whatsappNumber(s.whatsapp_number || "")}`}><input name="whatsapp_number" inputMode="tel" className="input" defaultValue={s.whatsapp_number} required /></Field>
            <Field label="Prefilled WhatsApp message" className="sm:col-span-2" hint="You can use {ref} for the order code, {amount} for the total and {name} for the purchaser."><textarea name="whatsapp_message" className="input" rows={2} defaultValue={s.whatsapp_message} /></Field>
          </ActionForm>
          <p className="mt-4 text-sm"><a className="font-semibold text-deep underline" target="_blank" rel="noreferrer" href={whatsappLink(s.whatsapp_number || "", (s.whatsapp_message || "").replace("{ref}", "PAW-TEST12").replace("{amount}", "₦15,000").replace("{name}", "Test"))}>Test the WhatsApp link</a></p>
        </Card>

        <Card title="Email" sub="Emails are sent through Gmail SMTP. Customers receive them from your Gmail address.">
          <p className={`mb-4 rounded-xl px-4 py-3 text-sm font-semibold ${smtp ? "bg-[#E9F7EE] text-[#14663a]" : "bg-[#FBEFF2] text-burgundy"}`}>
            {smtp ? "Gmail sending is configured on the server." : "Gmail sending is not configured yet. Add GMAIL_USER and GMAIL_APP_PASSWORD in the Vercel environment variables."}
          </p>
          <ActionForm action={saveEmailSettingsAction} submit="Save email text" className="grid gap-4">
            <Field label="Ticket instructions" hint="Appears in the ticket email."><textarea name="ticket_instructions" className="input" rows={2} defaultValue={s.ticket_instructions} /></Field>
            <Field label="Email sign-off"><textarea name="email_signature" className="input" rows={2} defaultValue={s.email_signature} /></Field>
          </ActionForm>
          <div className="mt-5 border-t border-line pt-4">
            <ActionButton action={sendTestEmailAction} fields={{ x: 1 }} label="Send a test email to the alerts address" className="btn btn-ghost btn-sm" />
          </div>
        </Card>
      </div>
    </>
  );
}
