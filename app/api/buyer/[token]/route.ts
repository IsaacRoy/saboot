import { env } from "cloudflare:workers";
import { clientKey, limit, respond, sameOrigin } from "@/lib/server/http";
import { buyerConfirms } from "@/lib/server/orders";

export const POST = (req: Request, { params }: { params: Promise<{ token: string }> }) =>
  respond(async () => {
    sameOrigin(req);
    await limit(env.LIMIT_API, `buyer:${clientKey(req)}`);
    return buyerConfirms(env, (await params).token);
  });
