import { env } from "cloudflare:workers";
import { findDispute } from "@/lib/server/db";
import { addMessage, decideDispute, evidencePdf, saveDraft } from "@/lib/server/disputes";
import { body, Problem, requireShop, respond } from "@/lib/server/http";

type Ctx = { params: Promise<{ id: string; action: string }> };

export const POST = (req: Request, { params }: Ctx) =>
  respond(async () => {
    const shop = await requireShop(req);
    const { id, action } = await params;
    const b = await body(req);
    switch (action) {
      case "message": return addMessage(env, shop, id, b.text);
      case "draft": return saveDraft(env, shop, id);
      case "approve": return decideDispute(env, shop, id, b.name, b.packet);
      default: throw new Problem("Not found.", 404);
    }
  });

export const GET = (req: Request, { params }: Ctx) =>
  respond(async () => {
    const shop = await requireShop(req);
    const { id, action } = await params;
    if (action === "status") return { status: (await findDispute(env.DB, shop.id, id))?.built ? "ready" : "reading" };
    if (action !== "evidence.pdf") throw new Problem("Not found.", 404);
    return new Response(await evidencePdf(env, shop.id, id), { headers: { "content-type": "application/pdf", "content-disposition": `inline; filename="${id.replace(/\W/g, "")}.pdf"`, "cache-control": "no-store" } });
  });
