import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Download, MessageCircle } from "lucide-react";
import { q, one } from "@/lib/db";
import { can, requirePage } from "@/lib/auth";
import { getOrderById } from "@/lib/orders";
import { formatDateTime, formatNaira, whatsappLink } from "@/lib/format";
import { ticketPdfPath, orderPdfPath } from "@/lib/tickets";
import { Card, Field, PageHeader, th, td } from "@/components/admin-layout-bits";
import { ActionButton, ActionForm } from "@/components/admin-ui";
import { StatusBadge } from "@/components/ui";
import {
  activateOrderAction, addPaymentNoteAction, cancelOrderAction, reopenOrderAction, resendEmailAction, restoreTicketAction,
  revokeTicketAction, undoCheckInAction, updateAttendeeAction,
} from "../../../actions";

export const metadata = { title: "Order" };

const KIND: Record<string, string> = {
  organizer_new_order: "New-order alert (organizer)", order_created: "Order confirmation (customer)", tickets: "Tickets (customer)",
  tickets_resend: "Tickets resent (customer)", order_cancelled: "Cancellation (customer)", organizer_receipt: "Receipt alert (organizer)",
};

export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePage("orders.view");
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const o = await getOrderById(id);
  if (!o) notFound();

  const [emails, history, receipt] = await Promise.all([
    q<any>("SELECT id, kind, to_email, status, error, created_at FROM email_log WHERE order_id=$1 ORDER BY created_at DESC LIMIT 20", [id]),
    q<any>("SELECT admin_name, action, details, created_at FROM audit_log WHERE (entity_type='order' AND entity_id=$1) OR (entity_type='ticket' AND entity_id = ANY($2::text[])) ORDER BY created_at DESC LIMIT 30", [String(id), o.tickets.map((t) => String(t.id))]),
    o.receipt_media_id ? one<{ mime: string }>("SELECT mime FROM media WHERE id=$1", [o.receipt_media_id]) : Promise.resolve(null),
  ]);
  const canActivate = can(user, "orders.activate");
  const canCancel = can(user, "orders.cancel");
  const canTickets = can(user, "tickets.manage");
  const canEdit = can(user, "attendees.edit");
  const expired = !!o.expires_at && new Date(o.expires_at) < new Date() && o.status === "pending";
  const wa = whatsappLink(o.purchaser_phone.replace(/^\+/, ""), `Hello ${o.purchaser_name}, this is Pleasant Art World about your order ${o.reference}.`);

  return (
    <>
      <Link href="/admin/orders" className="mb-3 inline-flex items-center gap-1.5 text-sm font-semibold text-deep"><ArrowLeft size={16} aria-hidden /> All orders</Link>
      <PageHeader title={o.reference} sub={`Placed ${formatDateTime(o.created_at)}${o.source === "admin" ? " · walk-in order" : ""}`} actions={<StatusBadge status={o.status} />} />

      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className="space-y-6">
          <Card title="Purchaser">
            <dl className="grid gap-x-8 gap-y-3 text-sm sm:grid-cols-2">
              <div><dt className="text-muted">Name</dt><dd className="font-semibold">{o.purchaser_name}</dd></div>
              <div><dt className="text-muted">Phone</dt><dd className="font-semibold"><a className="text-deep underline" href={`tel:${o.purchaser_phone}`}>{o.purchaser_phone}</a>{" "}<a className="ml-2 inline-flex items-center gap-1 text-[#177a41] underline" href={wa} target="_blank" rel="noreferrer"><MessageCircle size={14} aria-hidden /> WhatsApp</a></dd></div>
              <div><dt className="text-muted">Email</dt><dd className="font-semibold break-all">{o.purchaser_email ? <a className="text-deep underline" href={`mailto:${o.purchaser_email}`}>{o.purchaser_email}</a> : "None given"}</dd></div>
              <div><dt className="text-muted">Order total</dt><dd className="font-display text-2xl font-semibold text-deep">{formatNaira(o.total_kobo)}</dd></div>
              {o.status === "pending" && o.expires_at && <div className="sm:col-span-2"><dt className="text-muted">Space hold</dt><dd className={`font-semibold ${expired ? "text-burgundy" : ""}`}>{expired ? "Expired " : "Holds spaces until "}{formatDateTime(o.expires_at)}</dd></div>}
            </dl>
          </Card>

          {o.receipt_media_id && (
            <Card title="Payment receipt" sub={`Uploaded by the customer ${formatDateTime(o.receipt_uploaded_at)}. A receipt is evidence, not proof. Check the bank credit before activating.`}>
              {receipt?.mime === "application/pdf" ? (
                <a className="btn btn-ghost btn-sm" href={`/api/admin/receipt/${o.receipt_media_id}`} target="_blank" rel="noreferrer">Open receipt PDF</a>
              ) : (
                <a href={`/api/admin/receipt/${o.receipt_media_id}`} target="_blank" rel="noreferrer"><img src={`/api/admin/receipt/${o.receipt_media_id}`} alt="Customer payment receipt" className="max-h-96 rounded-2xl border border-line" /></a>
              )}
            </Card>
          )}

          <Card title="Attendees and tickets" sub={`${o.tickets.length} ticket${o.tickets.length === 1 ? "" : "s"} for ${o.attendees.length} attendee${o.attendees.length === 1 ? "" : "s"}`}>
            <div className="-mx-2 overflow-x-auto">
              <table className="block w-full md:table md:min-w-[640px]">
                <thead className="hidden md:table-header-group"><tr className="border-b border-line"><th className={th}>Attendee</th><th className={th}>Activity</th><th className={th}>Ticket</th><th className={th}>Price</th><th className={th}>Status</th><th className={th}></th></tr></thead>
                <tbody className="block md:table-row-group">
                  {o.tickets.map((t, i) => {
                    const first = i === 0 || o.tickets[i - 1].attendee_id !== t.attendee_id;
                    return (
                      <tr key={t.id} className="block border-b border-line/60 py-3 last:border-0 md:table-row md:py-0">
                        <td className={`${td} block font-semibold max-md:!px-2 max-md:!py-1 md:table-cell`}>
                          {first && (canEdit ? (
                            <ActionForm action={updateAttendeeAction} hideSubmit className="flex flex-wrap items-center gap-1.5">
                              <input type="hidden" name="attendeeId" value={t.attendee_id} />
                              <input name="name" defaultValue={t.attendee_name} className="input !min-h-9 !w-44 !py-1.5 text-sm" aria-label="Attendee name" />
                              <button className="btn btn-ghost btn-sm" type="submit">Save</button>
                            </ActionForm>
                          ) : t.attendee_name)}
                        </td>
                        <td className={`${td} block max-md:!px-2 max-md:!py-1 md:table-cell`}><span className="font-semibold md:font-normal">{t.activity_name}</span> <span className="text-muted md:hidden">· {formatNaira(t.price_kobo)}</span></td>
                        <td className={`${td} block whitespace-nowrap text-xs max-md:!px-2 max-md:!py-1 md:table-cell`}>{t.reference}{t.checked_in_at && <div className="text-muted">In {formatDateTime(t.checked_in_at)}</div>}</td>
                        <td className={`${td} hidden md:table-cell`}>{formatNaira(t.price_kobo)}</td>
                        <td className={`${td} block max-md:!px-2 max-md:!py-1 md:table-cell`}><StatusBadge status={t.status} /></td>
                        <td className={`${td} block space-y-1 text-right max-md:!px-2 max-md:!py-1 max-md:flex max-md:flex-wrap max-md:gap-2 max-md:space-y-0 max-md:text-left md:table-cell`}>
                          {["valid", "checked_in"].includes(t.status) && <a className="btn btn-ghost btn-sm" href={ticketPdfPath(t.uid)}><Download size={14} aria-hidden /> PDF</a>}
                          {canTickets && ["valid", "awaiting"].includes(t.status) && <ActionButton action={revokeTicketAction} fields={{ ticketId: t.id }} label="Revoke" confirm={`Revoke ${t.attendee_name}'s ${t.activity_name} ticket? It will be rejected at the gate.`} />}
                          {canTickets && t.status === "revoked" && <ActionButton action={restoreTicketAction} fields={{ ticketId: t.id }} label="Restore" />}
                          {canTickets && t.status === "checked_in" && <ActionButton action={undoCheckInAction} fields={{ ticketId: t.id }} label="Undo check-in" confirm="Reverse this check-in so the ticket can be scanned again?" />}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="mt-4 space-y-1 border-t border-line pt-4 text-sm">
              {o.items.map((i) => <p key={i.activity_id} className="flex justify-between"><span>{i.name} × {i.qty} <span className="text-muted">@ {formatNaira(i.unit_kobo)}</span></span><span>{formatNaira(i.line_kobo)}</span></p>)}
              <p className="flex justify-between pt-1 font-semibold"><span>Total</span><span>{formatNaira(o.total_kobo)}</span></p>
            </div>
            {o.status === "active" && <a href={orderPdfPath(o.reference)} className="btn btn-ghost btn-sm mt-4"><Download size={15} aria-hidden /> Download all tickets (one PDF)</a>}
          </Card>

          <Card title="Emails for this order">
            {emails.length === 0 ? <p className="text-sm text-muted">No emails sent yet.</p> : (
              <ul className="divide-y divide-line text-sm">
                {emails.map((m: any) => (
                  <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                    <span><b>{KIND[m.kind] ?? m.kind}</b><span className="block text-xs text-muted">{m.to_email} · {formatDateTime(m.created_at)}{m.error && <span className="text-burgundy"> · {m.error}</span>}</span></span>
                    <span className="flex items-center gap-2">
                      <span className={`badge ${m.status === "sent" ? "badge-active" : m.status === "failed" ? "badge-cancelled" : "badge-pending"}`}>{m.status}</span>
                      {canTickets && KIND[m.kind] && m.status === "failed" && <ActionButton action={resendEmailAction} fields={{ orderId: id, kind: m.kind }} label="Retry" />}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {canTickets && o.status === "active" && o.purchaser_email && <div className="mt-4"><ActionButton action={resendEmailAction} fields={{ orderId: id, kind: "tickets_resend" }} label="Resend tickets to purchaser" className="btn btn-primary btn-sm" /></div>}
            {canTickets && o.status === "pending" && o.purchaser_email && <div className="mt-4"><ActionButton action={resendEmailAction} fields={{ orderId: id, kind: "order_created" }} label="Resend payment instructions" /></div>}
          </Card>

          {history.length > 0 && (
            <Card title="History">
              <ul className="space-y-2 text-sm">
                {history.map((h: any, i: number) => <li key={i}><b>{h.action.replace(/_/g, " ")}</b> by {h.admin_name}<span className="text-muted"> · {formatDateTime(h.created_at)}</span></li>)}
              </ul>
            </Card>
          )}
        </div>

        <div className="space-y-6">
          {o.status === "pending" && canActivate && (
            <Card title="Verify payment and activate" sub="Only activate after you have seen the money in the bank account.">
              <div className="mb-4 rounded-2xl bg-lilac p-4 text-center">
                <p className="text-sm text-muted">Expect a transfer of</p>
                <p className="font-display text-4xl font-semibold text-deep">{formatNaira(o.total_kobo)}</p>
                <p className="mt-1 text-sm">with narration <b>{o.reference}</b></p>
              </div>
              <ActionForm action={activateOrderAction} submit="Activate order" className="space-y-4"
                confirm={`Activate ${o.reference}? This confirms ${formatNaira(o.total_kobo)} was received and issues ${o.tickets.length} ticket${o.tickets.length === 1 ? "" : "s"} for ${o.attendees.length} attendee${o.attendees.length === 1 ? "" : "s"}.`}>
                <input type="hidden" name="orderId" value={o.id} />
                <Field label="Amount received (₦)"><input name="amount" inputMode="decimal" defaultValue={String(o.total_kobo / 100)} className="input" /></Field>
                <Field label="Bank transaction reference" hint="Optional. From your bank statement."><input name="paymentReference" className="input" defaultValue={o.payment_reference} /></Field>
                <Field label="Internal note"><textarea name="notes" className="input" rows={2} placeholder="e.g. Paid from GTB, matched on statement" /></Field>
                <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="override" className="mt-1 h-4 w-4" /> <span>Activate even if the amount differs from the total (add a note explaining why).</span></label>
                {expired && <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="force" className="mt-1 h-4 w-4" /> <span>Activate even if spaces are full (the hold expired).</span></label>}
                <label className="flex items-start gap-2 rounded-xl border border-line p-3 text-sm font-medium"><input type="checkbox" name="confirm" className="mt-1 h-4 w-4" required /> <span>I have confirmed {formatNaira(o.total_kobo)} in the bank account for this order.</span></label>
              </ActionForm>
            </Card>
          )}
          {o.status === "active" && (
            <Card title="Payment verified">
              <dl className="space-y-2 text-sm">
                <div><dt className="text-muted">Verified by</dt><dd className="font-semibold">{o.verified_by_name ?? "–"} · {formatDateTime(o.verified_at)}</dd></div>
                <div><dt className="text-muted">Amount received</dt><dd className="font-semibold">{o.amount_received_kobo != null ? formatNaira(o.amount_received_kobo) : "–"}</dd></div>
                {o.payment_reference && <div><dt className="text-muted">Bank reference</dt><dd className="font-semibold break-all">{o.payment_reference}</dd></div>}
              </dl>
            </Card>
          )}
          {o.status === "cancelled" && (
            <Card title="Cancelled">
              <p className="text-sm">By <b>{o.cancelled_by_name ?? "–"}</b> · {formatDateTime(o.cancelled_at)}</p>
              {o.cancellation_reason && <p className="mt-2 rounded-xl bg-[#FBEFF2] p-3 text-sm text-burgundy">{o.cancellation_reason}</p>}
              {canCancel && <div className="mt-4"><ActionButton action={reopenOrderAction} fields={{ orderId: id }} label="Reopen as pending" confirm="Reopen this order as Pending? You will need to verify payment again to issue tickets." /></div>}
            </Card>
          )}

          {canActivate && (
            <Card title="Payment notes" sub="Short, over, duplicate or unclear payments? Leave the order pending and record it here.">
              {o.payment_notes ? <pre className="mb-4 whitespace-pre-wrap rounded-xl bg-lilac p-3 font-sans text-sm">{o.payment_notes}</pre> : <p className="mb-4 text-sm text-muted">No notes yet.</p>}
              <ActionForm action={addPaymentNoteAction} submit="Add note" resetOnSuccess className="space-y-3" submitClass="btn btn-ghost btn-sm">
                <input type="hidden" name="orderId" value={o.id} />
                <textarea name="note" className="input" rows={2} placeholder="Add an internal note" required />
                {o.status !== "active" && <input name="paymentReference" className="input" placeholder="Bank transaction reference (optional)" />}
              </ActionForm>
            </Card>
          )}

          {o.status !== "cancelled" && canCancel && (
            <Card title="Cancel order" sub="Cancelled orders have no usable tickets.">
              <ActionForm action={cancelOrderAction} submit="Cancel order" submitClass="btn btn-danger btn-sm" className="space-y-3"
                confirm={`Cancel order ${o.reference}? ${o.status === "active" ? "Its tickets will stop working." : ""}`}>
                <input type="hidden" name="orderId" value={o.id} />
                <textarea name="reason" className="input" rows={2} placeholder="Reason (required)" required />
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="notify" defaultChecked className="h-4 w-4" /> Email the purchaser</label>
              </ActionForm>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
