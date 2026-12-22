import { respond, sameOrigin } from "@/lib/server/http";
import { endSession } from "@/lib/server/session";

export const POST = (req: Request) =>
  respond(async () => {
    sameOrigin(req);
    return new Response(null, { status: 303, headers: { location: "/", "set-cookie": endSession } });
  });
