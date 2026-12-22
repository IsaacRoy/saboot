import { env } from "cloudflare:workers";
import { respond } from "@/lib/server/http";

export const GET = () => respond(async () => ({ ok: (await env.DB.prepare("SELECT 1 AS n").first<number>("n")) === 1 }));
