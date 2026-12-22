import { env } from "cloudflare:workers";
import { decide } from "@/lib/engine/decide";
import { predict, reasonsFor } from "@/lib/engine/risk";
import { model } from "@/lib/server/db";
import { body, clientKey, limit, respond } from "@/lib/server/http";
import { parseOrder } from "@/lib/server/intake";

/** One order in, one decision out. Stores nothing. */
export const POST = (req: Request) =>
  respond(async () => {
    await limit(env.LIMIT_API, `v1:${clientKey(req)}`);
    const order = parseOrder(await body(req));
    const d = decide(order.amount, predict(order, model));
    const round = (n: number) => Math.round(n * 100) / 100;
    return {
      ask: d.proofs, ship: true,
      cost: round(d.cost), expectedSaving: round(d.saves), disputeChance: +d.chance.toFixed(5),
      likeliestClaim: d.topReason, because: reasonsFor(order, d.topReason, model),
    };
  });
