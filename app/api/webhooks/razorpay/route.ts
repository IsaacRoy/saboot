import { env } from "cloudflare:workers";
import { ensureLiveShop, LIVE_SHOP, receive } from "@/lib/server/events";
import { Problem, respond } from "@/lib/server/http";
import { signedByRazorpay, type RazorpayDispute } from "@/lib/server/razorpay";

/** Checks the signature over the raw body, stores the event, queues it, answers. The real work happens in the queue. */
export const POST = (req: Request) =>
  respond(async () => {
    if (!env.RAZORPAY_WEBHOOK_SECRET) throw new Problem("Webhooks are not set up on this Worker.", 503);
    const raw = await req.text();
    if (raw.length > 200_000) throw new Problem("Too large.", 413);
    if (!(await signedByRazorpay(raw, req.headers.get("x-razorpay-signature") ?? "", env.RAZORPAY_WEBHOOK_SECRET))) throw new Problem("Bad signature.", 401);
    const eventId = req.headers.get("x-razorpay-event-id");
    if (!eventId) throw new Problem("Missing x-razorpay-event-id.");
    const event = JSON.parse(raw) as { event?: string; payload?: { dispute?: { entity?: RazorpayDispute } } };
    const dispute = event.payload?.dispute?.entity;
    if (!event.event?.startsWith("payment.dispute.") || !dispute) return { ok: true, ignored: true };
    await ensureLiveShop(env);
    await receive(env, LIVE_SHOP, eventId, event.event, dispute);
    return { ok: true };
  });
