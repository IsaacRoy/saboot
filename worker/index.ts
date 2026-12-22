import handler from "vinext/server/fetch-handler";
import { serveVideo } from "../lib/server/range.ts";
import { daily, giveUp, processEvent, type Job } from "../lib/server/events.ts";

export { Ledger } from "../lib/server/ledger.ts";

const SECURITY = {
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
  // Not "no-referrer": that makes browsers send "Origin: null" on form posts, which then fail the same-site check.
  "referrer-policy": "same-origin",
  "permissions-policy": "camera=(), microphone=(), geolocation=()",
  "strict-transport-security": "max-age=31536000",
};

export default {
  async fetch(request, env, ctx) {
    const res = new URL(request.url).pathname === "/pitch.mp4" ? await serveVideo(request, env.ASSETS) : await handler.fetch(request, env, ctx);
    const out = new Response(res.body, res);
    for (const [k, v] of Object.entries(SECURITY)) out.headers.set(k, v);
    return out;
  },

  async queue(batch, env) {
    const dead = batch.queue.endsWith("-failed");
    // Settle messages one by one, so a bad event does not send its neighbours round again.
    for (const m of batch.messages) {
      try {
        await (dead ? giveUp : processEvent)(env, m.body);
        m.ack();
      } catch (e) {
        console.error(JSON.stringify({ at: "queue", queue: batch.queue, job: m.body, attempt: m.attempts, error: String(e) }));
        m.retry();
      }
    }
  },

  async scheduled(_event, env) {
    await daily(env);
  },
} satisfies ExportedHandler<Env, Job>;
