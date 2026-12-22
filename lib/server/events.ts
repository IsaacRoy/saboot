import { findDispute, type DisputeStatus } from "./db.ts";
import { build } from "./disputes.ts";
import { ledgerFor } from "./ledger.ts";
import { razorpay, razorpayState, reasonFrom, type RazorpayDispute } from "./razorpay.ts";

export const LIVE_SHOP = "razorpay";
export interface Job { shopId: string; eventId: string }
const now = () => new Date().toISOString();

export const ensureLiveShop = (env: Env) =>
  env.DB.prepare("INSERT INTO shops VALUES (?, 'Your Razorpay account', 'razorpay', ?) ON CONFLICT DO NOTHING").bind(LIVE_SHOP, now()).run();

/** Stores the event, then queues it. If queueing fails, Razorpay retries and we end up back here safely. */
export async function receive(env: Env, shopId: string, eventId: string, type: string, dispute: RazorpayDispute) {
  await env.DB.prepare("INSERT INTO events (shop_id, id, type, body, received_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT DO NOTHING")
    .bind(shopId, eventId, type, JSON.stringify(dispute), now()).run();
  await env.DISPUTE_EVENTS.send({ shopId, eventId } satisfies Job);
}

const NEXT: Record<string, DisputeStatus> = {
  "payment.dispute.under_review": "sent", "payment.dispute.won": "won", "payment.dispute.lost": "lost", "payment.dispute.closed": "closed",
};

/** Safe to run twice for the same event, and safe if events arrive out of order. */
export async function processEvent(env: Env, { shopId, eventId }: Job) {
  const e = await env.DB.prepare("SELECT type, body, processed_at FROM events WHERE shop_id = ? AND id = ?").bind(shopId, eventId).first<{ type: string; body: string; processed_at: string | null }>();
  if (!e || e.processed_at) return;
  const d = JSON.parse(e.body) as RazorpayDispute;
  const log = ledgerFor(env, shopId);
  const order = await env.DB.prepare("SELECT id FROM orders WHERE shop_id = ? AND payment_id = ?").bind(shopId, d.payment_id).first<string>("id");
  const added = await env.DB.prepare(
    `INSERT INTO disputes (shop_id, id, payment_id, order_id, reason, amount_paise, respond_by, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?8, ?8) ON CONFLICT DO NOTHING`,
  ).bind(shopId, d.id, d.payment_id, order, reasonFrom(d.reason_code, d.reason_description) ?? (d.reason_code || "unknown"), d.amount, new Date(d.respond_by * 1000).toISOString(), now()).run();
  if (added.meta.changes) await log.append("Bank", "Opened a dispute", { dispute: d.id, amount: d.amount / 100 });

  const next = NEXT[e.type];
  if (next) {
    // A final result is never overwritten by a late "under review".
    const res = await env.DB.prepare("UPDATE disputes SET status = ?1, updated_at = ?2 WHERE shop_id = ?3 AND id = ?4 AND status NOT IN ('won', 'lost', 'closed', 'refunded', 'accepted') AND status <> ?1").bind(next, now(), shopId, d.id).run();
    if (res.meta.changes) await log.append("Bank", next === "sent" ? "Is reviewing the reply" : `Decided: ${next}`, { dispute: d.id });
  } else {
    if (e.type === "payment.dispute.action_required") {
      await env.DB.prepare("UPDATE disputes SET status = 'open', reminded = 0, updated_at = ? WHERE shop_id = ? AND id = ? AND status = 'sent'").bind(now(), shopId, d.id).run();
      await log.append("Bank", "Asked for more evidence", { dispute: d.id });
    }
    const row = await findDispute(env.DB, shopId, d.id);
    if (row && (!row.built || e.type === "payment.dispute.action_required")) await build(env, shopId, d.id);
  }
  await env.DB.prepare("UPDATE events SET processed_at = ?, error = NULL WHERE shop_id = ? AND id = ?").bind(now(), shopId, eventId).run();
}

/** Every retry failed. Leave a visible trace instead of losing a dispute with a deadline on it. */
export async function giveUp(env: Env, { shopId, eventId }: Job) {
  console.error(JSON.stringify({ at: "dead-letter", shopId, eventId }));
  await env.DB.prepare("UPDATE events SET error = 'Failed after every retry' WHERE shop_id = ? AND id = ? AND processed_at IS NULL").bind(shopId, eventId).run();
}

const STATUS_EVENT: Record<string, string> = {
  open: "payment.dispute.created", under_review: "payment.dispute.under_review", won: "payment.dispute.won", lost: "payment.dispute.lost", closed: "payment.dispute.closed",
};

/** Webhooks can go missing, and Test Mode never sends "created" at all, so we also ask Razorpay for the list. */
export async function syncFromRazorpay(env: Env) {
  if (razorpayState(env) !== "test") return 0;
  await ensureLiveShop(env);
  let seen = 0;
  for (let skip = 0; skip < 1000; skip += 100) {
    const { items } = await razorpay.list(env, skip);
    for (const d of items) {
      const mine = await findDispute(env.DB, LIVE_SHOP, d.id);
      // We were cut off mid-send last time, and Razorpay says it is still open: it never arrived.
      if (mine?.status === "sending" && d.status === "open" && Date.parse(mine.updated_at) < Date.now() - 6e5) {
        await env.DB.prepare("UPDATE disputes SET status = 'open', updated_at = ? WHERE shop_id = ? AND id = ? AND status = 'sending'").bind(now(), LIVE_SHOP, d.id).run();
        await ledgerFor(env, LIVE_SHOP).append("Saboot", "The last send never arrived. It needs approving again", { dispute: d.id });
      }
      await receive(env, LIVE_SHOP, `sync_${d.id}_${d.status}`, STATUS_EVENT[d.status] ?? "payment.dispute.created", d);
    }
    seen += items.length;
    if (items.length < 100) break;
  }
  return seen;
}

export async function daily(env: Env) {
  const jobs: [string, () => Promise<unknown>][] = [
    ["sync", () => syncFromRazorpay(env)],
    ["deadlines", async () => {
      const soon = new Date(Date.now() + 48 * 36e5).toISOString();
      const due = await env.DB.prepare("UPDATE disputes SET reminded = 1 WHERE status IN ('open', 'drafted') AND reminded = 0 AND respond_by > ? AND respond_by < ? RETURNING shop_id, id").bind(now(), soon).all<{ shop_id: string; id: string }>();
      for (const d of due.results) await ledgerFor(env, d.shop_id).append("Saboot", "Reminder: the reply is due within 48 hours", { dispute: d.id });
      const late = await env.DB.prepare("UPDATE disputes SET status = 'closed', updated_at = ?1 WHERE status IN ('open', 'drafted') AND respond_by <= ?1 RETURNING shop_id, id").bind(now()).all<{ shop_id: string; id: string }>();
      for (const d of late.results) await ledgerFor(env, d.shop_id).append("Saboot", "The deadline passed without a reply", { dispute: d.id });
    }],
    ["old demos", async () => {
      const weekAgo = new Date(Date.now() - 7 * 864e5).toISOString();
      const old = await env.DB.prepare("SELECT id FROM shops WHERE mode = 'demo' AND created_at < ? LIMIT 200").bind(weekAgo).all<{ id: string }>();
      for (const { id } of old.results) {
        await ledgerFor(env, id).erase();
        await env.DB.prepare("DELETE FROM shops WHERE id = ?").bind(id).run();
      }
    }],
  ];
  // One failing job must not stop the others.
  for (const [name, job] of jobs) {
    try { await job(); console.log(JSON.stringify({ at: "daily", job: name, ok: true })); }
    catch (e) { console.error(JSON.stringify({ at: "daily", job: name, error: String(e) })); }
  }
}
