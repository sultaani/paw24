import { after, NextResponse } from "next/server";
import { AppError, createOrder } from "@/lib/orders";
import { clientIp, rateLimit } from "@/lib/ratelimit";
import { emailNewOrderToOrganizer, emailOrderCreated } from "@/lib/mailer";
import { paySig } from "@/lib/tickets";
import { addSubscriber } from "@/lib/newsletter";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function POST(req: Request) {
  const ip = await clientIp();
  if (!(await rateLimit(`order:${ip}`, 40, 600))) {
    return NextResponse.json({ error: "Too many attempts. Please wait a few minutes and try again." }, { status: 429 });
  }
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  try {
    const { order, duplicate } = await createOrder(body, "online");
    if (!duplicate && (body as any)?.newsletter === true) {
      // Only people who ticked the box join the list; ordering alone is not consent to marketing.
      await addSubscriber({
        email: String((body as any).purchaser?.email ?? ""), name: String((body as any).purchaser?.name ?? ""), whatsapp: String((body as any).purchaser?.phone ?? ""), source: "checkout",
        tags: ["participants"], consent_note: `Ticked the newsletter box at checkout (order ${order.reference})`,
      }).catch((e) => console.error("[subscribe at checkout]", e));
    }
    if (!duplicate) {
      after(async () => {
        await emailNewOrderToOrganizer(order.id).catch((e) => console.error("[order email]", e));
        await emailOrderCreated(order.id).catch((e) => console.error("[order email]", e));
      });
    }
    return NextResponse.json({
      reference: order.reference,
      total_kobo: order.total_kobo,
      payUrl: `/pay/${order.reference}?k=${paySig(order.reference)}`,
      duplicate,
    });
  } catch (e) {
    if (e instanceof AppError) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error("[create order]", e);
    return NextResponse.json({ error: "Something went wrong while creating your order. Please try again." }, { status: 500 });
  }
}
