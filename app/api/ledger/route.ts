import { env } from "cloudflare:workers";
import { requireShop, respond } from "@/lib/server/http";
import { ledgerFor } from "@/lib/server/ledger";

/** Returns the raw log. The browser checks the hashes itself, so nobody has to trust this server's word. */
export const GET = (req: Request) => respond(async () => ({ entries: await ledgerFor(env, (await requireShop(req)).id).list() }));
