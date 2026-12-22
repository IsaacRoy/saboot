import { env } from "cloudflare:workers";
import { body, clientKey, limit, respond, sameOrigin } from "@/lib/server/http";
import { handOver } from "@/lib/server/orders";

export const POST = (req: Request, { params }: { params: Promise<{ token: string }> }) =>
  respond(async () => {
    sameOrigin(req);
    await limit(env.LIMIT_API, `courier:${clientKey(req)}`);
    const b = await body(req);
    return handOver(env, (await params).token, b.code, b.opened);
  });
