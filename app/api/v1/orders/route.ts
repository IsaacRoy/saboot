import { env } from "cloudflare:workers";
import { ensureLiveShop, LIVE_SHOP } from "@/lib/server/events";
import { findOrder, insertOrders, viewOrder } from "@/lib/server/db";
import { build } from "@/lib/server/disputes";
import { body, clientKey, limit, Problem, respond } from "@/lib/server/http";
import { parseOrder } from "@/lib/server/intake";
import { sameSecret } from "@/lib/server/session";

/** How a real shop sends its orders in. Authorised with the shop's access code. */
export const POST = (req: Request) =>
  respond(async () => {
    await limit(env.LIMIT_API, `orders:${clientKey(req)}`);
    if (!env.SHOP_ACCESS_CODE) throw new Problem("No access code has been set on this Worker yet.", 503);
    const sent = req.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
    if (!(await sameSecret(sent, env.SHOP_ACCESS_CODE))) throw new Problem("Wrong access code.", 401);
    const b = await body(req);
    if (!b.id || !b.paymentId) throw new Problem('"id" and "paymentId" are required.');
    const order = parseOrder(b);
    await ensureLiveShop(env);
    await insertOrders(env.DB, LIVE_SHOP, [{ order, status: "waiting", delivery: { status: "pending", note: "Not shipped yet" }, at: new Date().toISOString() }]).run();
    // A dispute may have arrived before its order did. Join them up now.
    const waiting = await env.DB.prepare("UPDATE disputes SET order_id = ? WHERE shop_id = ? AND payment_id = ? AND order_id IS NULL RETURNING id").bind(order.id, LIVE_SHOP, order.paymentId).all<{ id: string }>();
    for (const d of waiting.results) await build(env, LIVE_SHOP, d.id);
    const { decision } = viewOrder((await findOrder(env.DB, LIVE_SHOP, order.id))!, []);
    return { id: order.id, ask: decision.proofs, ship: true, cost: decision.cost, expectedSaving: decision.saves };
  });
