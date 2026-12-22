import { env } from "cloudflare:workers";
import { ensureLiveShop, LIVE_SHOP, syncFromRazorpay } from "@/lib/server/events";
import { body, clientKey, limit, Problem, respond, sameOrigin } from "@/lib/server/http";
import { openSession, sameSecret } from "@/lib/server/session";

export const POST = (req: Request) =>
  respond(async () => {
    sameOrigin(req);
    await limit(env.LIMIT_START, `connect:${clientKey(req)}`);
    const { code } = await body(req);
    if (!env.SHOP_ACCESS_CODE) throw new Problem("No access code has been set on this Worker yet.", 503);
    if (!(await sameSecret(String(code ?? ""), env.SHOP_ACCESS_CODE))) throw new Problem("That code is not right.", 403);
    await ensureLiveShop(env);
    await syncFromRazorpay(env);
    const cookie = await openSession(LIVE_SHOP, new URL(req.url).protocol === "https:");
    return Response.json({ ok: true }, { headers: { "set-cookie": cookie } });
  });
