import { env } from "cloudflare:workers";
import { createDemoShop } from "@/lib/server/demo";
import { clientKey, limit, respond, sameOrigin } from "@/lib/server/http";
import { openSession } from "@/lib/server/session";

export const POST = (req: Request) =>
  respond(async () => {
    sameOrigin(req);
    await limit(env.LIMIT_START, clientKey(req));
    const cookie = await openSession(await createDemoShop(env), new URL(req.url).protocol === "https:");
    return new Response(null, { status: 303, headers: { location: "/orders", "set-cookie": cookie } });
  });
