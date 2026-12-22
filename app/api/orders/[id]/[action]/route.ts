import { env } from "cloudflare:workers";
import { findOrder, isReason, toOrder } from "@/lib/server/db";
import { receive } from "@/lib/server/events";
import { body, Problem, requireShop, respond } from "@/lib/server/http";
import { ask, markUnavailable, recordVideo, ship } from "@/lib/server/orders";
import { randomToken, type Shop } from "@/lib/server/session";
import { dateTime } from "@/lib/engine/format";
import type { Delivery } from "@/lib/engine/types";

const CODE = { not_received: "goods_or_services_not_received", not_as_described: "goods_or_services_not_as_described", unauthorised: "unauthorised_transaction" };

/** Demo only. Plays the bank: builds a Razorpay-shaped event and puts it through the real queue. */
async function pretendDispute(shop: Shop, id: string, reason: unknown) {
  if (shop.mode !== "demo") throw new Problem("Only the demo shop can do this.", 403);
  if (!isReason(reason)) throw new Problem("Pick what the buyer claims.");
  const row = await findOrder(env.DB, shop.id, id);
  if (row?.status !== "shipped") throw new Problem("Ship the order first.", 409);
  const order = toOrder(row), now = new Date().toISOString();
  if (await env.DB.prepare("SELECT 1 FROM disputes WHERE shop_id = ? AND payment_id = ?").bind(shop.id, order.paymentId).first()) throw new Problem("This order already has a dispute.", 409);
  if ((JSON.parse(row.delivery) as Delivery).status === "pending") {
    await env.DB.prepare("UPDATE orders SET delivery = ? WHERE shop_id = ? AND id = ?").bind(JSON.stringify({ status: "delivered", at: now, note: `Delivered ${dateTime(now)}, ${order.city}` }), shop.id, id).run();
  }
  const dispute = `disp_${randomToken(7)}`;
  await receive(env, shop.id, `evt_${randomToken(8)}`, "payment.dispute.created", {
    id: dispute, payment_id: order.paymentId, amount: row.amount_paise, status: "open", reason_code: CODE[reason], respond_by: Math.floor(Date.now() / 1000) + 7 * 86400,
  });
  return { ok: true, dispute };
}

export const POST = (req: Request, { params }: { params: Promise<{ id: string; action: string }> }) =>
  respond(async () => {
    const shop = await requireShop(req);
    const { id, action } = await params;
    const b = await body(req);
    switch (action) {
      case "ask": return ask(env, shop.id, id);
      case "unavailable": return markUnavailable(env, shop.id, id, b.proof);
      case "ship": return ship(env, shop.id, id);
      case "video": return recordVideo(env, shop.id, id, b);
      case "dispute": return pretendDispute(shop, id, b.reason);
      default: throw new Problem("Not found.", 404);
    }
  });
