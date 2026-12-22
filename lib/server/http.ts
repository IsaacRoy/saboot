import { env } from "cloudflare:workers";
import { currentShop, type Shop } from "./session.ts";

/** An error whose message is safe, and useful, to show to the person who hit it. */
export class Problem extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}

export async function respond(work: () => Promise<Response | object>): Promise<Response> {
  try {
    const out = await work();
    return out instanceof Response ? out : Response.json(out);
  } catch (e) {
    if (e instanceof Problem) return Response.json({ error: e.message }, { status: e.status });
    console.error(JSON.stringify({ at: "api", error: e instanceof Error ? e.stack : String(e) }));
    return Response.json({ error: "Something went wrong on our side. Nothing was sent. Please try again." }, { status: 500 });
  }
}

/** Rejects writes that another website started. SameSite cookies cover most of this; this covers the rest. */
export function sameOrigin(req: Request) {
  const origin = req.headers.get("origin");
  if (!origin) return;
  if (!URL.canParse(origin) || new URL(origin).host !== (req.headers.get("host") ?? new URL(req.url).host)) throw new Problem("Request came from another site.", 403);
}

export async function limit(binding: RateLimit, key: string) {
  if (!(await binding.limit({ key })).success) throw new Problem("Too many requests. Wait a minute and try again.", 429);
}
export const clientKey = (req: Request) => req.headers.get("cf-connecting-ip") ?? "local";

export async function requireShop(req: Request): Promise<Shop> {
  sameOrigin(req);
  const shop = await currentShop();
  if (!shop) throw new Problem("Your session has ended. Open the shop again.", 401);
  await limit(env.LIMIT_API, shop.id);
  return shop;
}

export async function body(req: Request, max = 20_000): Promise<Record<string, unknown>> {
  const text = await req.text();
  if (text.length > max) throw new Problem("That request is too large.", 413);
  if (!text) return {};
  try {
    const v = JSON.parse(text);
    if (v && typeof v === "object" && !Array.isArray(v)) return v;
  } catch {}
  throw new Problem("Expected a JSON object.");
}
