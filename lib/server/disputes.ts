import { buildCase, contestBody, type Case } from "../engine/case.ts";
import { sha256 } from "../engine/chain.ts";
import { dateTime, rupees } from "../engine/format.ts";
import { readWithRules } from "../engine/facts.ts";
import { findDispute, isReason, loadFile, toDispute, type Built, type DisputeRow, type DisputeStatus } from "./db.ts";
import { Problem } from "./http.ts";
import { ledgerFor } from "./ledger.ts";
import { makePdf } from "./pdf.ts";
import { razorpay, Unsure } from "./razorpay.ts";
import { readMessages } from "./reader.ts";
import type { Shop } from "./session.ts";

const now = () => new Date().toISOString();
const VERDICT: Record<Case["verdict"], string> = { contest: "contest", refund: "refund the customer", accept: "let it go" };

async function mustFind(env: Env, shopId: string, id: string) {
  const row = await findDispute(env.DB, shopId, id);
  if (!row) throw new Problem("No such dispute.", 404);
  return row;
}

/** Reads the file, builds the case and stores it. Rebuilding always drops an earlier draft and its approval step. */
export async function build(env: Env, shopId: string, id: string, { useModel = true } = {}) {
  const row = await mustFind(env, shopId, id);
  if (!["open", "drafted"].includes(row.status)) return;
  const file = row.order_id ? await loadFile(env.DB, shopId, row.order_id) : null;
  if (!file || !isReason(row.reason)) {
    await ledgerFor(env, shopId).append("Saboot", file ? "Needs a person: the bank's reason is not one it knows" : "Needs a person: no order matches this payment", { dispute: id });
    return;
  }
  const { facts, readBy } = useModel ? await readMessages(env.AI, file.messages) : { facts: readWithRules(file.messages), readBy: "rules" as const };
  const c = buildCase(toDispute(row), file, facts, readBy);
  await env.DB.prepare("UPDATE disputes SET built = ?, status = 'open', updated_at = ? WHERE shop_id = ? AND id = ? AND status IN ('open', 'drafted')").bind(JSON.stringify(c), now(), shopId, id).run();
  await ledgerFor(env, shopId).append("Saboot", `Advised: ${VERDICT[c.verdict]}`, { dispute: id, amount: row.amount_paise / 100, exhibits: c.exhibits.length });
}

/** Identifies exactly what the approver saw. If the case changes under them, their approval no longer fits. */
export const packetId = (row: DisputeRow) => sha256(`${row.id}|${row.amount_paise}|${row.built}`);

export async function addMessage(env: Env, shop: Shop, id: string, text: unknown) {
  const row = await mustFind(env, shop.id, id);
  const t = String(text ?? "").trim();
  if (!t || t.length > 500) throw new Problem("Write a message of up to 500 characters.");
  if (!row.order_id) throw new Problem("This dispute has no matching order yet.", 409);
  if (!["open", "drafted"].includes(row.status)) throw new Problem("This dispute is already closed.", 409);
  const n = await env.DB.prepare("SELECT count(*) AS n FROM messages WHERE shop_id = ? AND order_id = ?").bind(shop.id, row.order_id).first<number>("n");
  if (n! >= 12) throw new Problem("Twelve messages is the limit for one order.", 409);
  await env.DB.prepare("INSERT INTO messages VALUES (?, ?, ?, ?, ?)").bind(shop.id, row.order_id, `m${crypto.randomUUID().slice(0, 8)}`, dateTime(now()), t).run();
  await ledgerFor(env, shop.id).append("You", "Added a customer message", { dispute: id });
  await build(env, shop.id, id);
  return { ok: true };
}

const exhibitPage = (row: DisputeRow, x: Case["exhibits"][number], head: string) => ({
  title: `Exhibit ${x.id}: ${x.title}`,
  lines: [x.detail, "", `Order ${row.order_id}. Payment ${row.payment_id}. Dispute ${row.id}.`, `Prepared ${dateTime(now())} IST.`, "",
    `Merchant record fingerprint: ${head}`, "This fingerprint covers every step logged up to now. If the merchant edits an earlier entry, it will no longer match."],
});

export async function evidencePdf(env: Env, shopId: string, id: string) {
  const row = await mustFind(env, shopId, id);
  const built = row.built ? (JSON.parse(row.built) as Built) : null;
  if (built?.verdict !== "contest") throw new Problem("There is no evidence pack for this dispute.", 409);
  const head = await ledgerFor(env, shopId).head();
  return makePdf([
    { title: `Reply to dispute ${row.id}`, lines: [`Amount: ${rupees(row.amount_paise / 100)}`, "", built.summary] },
    ...built.exhibits.map((x) => exhibitPage(row, x, head)),
  ]);
}

export async function saveDraft(env: Env, shop: Shop, id: string) {
  const row = await mustFind(env, shop.id, id);
  const built = row.built ? (JSON.parse(row.built) as Built) : null;
  if (row.status !== "open" || built?.verdict !== "contest") throw new Problem("There is nothing to draft here.", 409);
  if (shop.mode === "razorpay") {
    const head = await ledgerFor(env, shop.id).head();
    const documents: Record<string, string> = {};
    for (const x of built.exhibits) documents[x.id] = await razorpay.upload(env, `${id}-${x.id}.pdf`, makePdf([exhibitPage(row, x, head)]));
    await razorpay.contest(env, id, contestBody(toDispute(row), built, documents, "draft"));
    built.documents = documents;
  }
  const res = await env.DB.prepare("UPDATE disputes SET status = 'drafted', built = ?, updated_at = ? WHERE shop_id = ? AND id = ? AND status = 'open' AND built = ?")
    .bind(JSON.stringify(built), now(), shop.id, id, row.built).run();
  if (!res.meta.changes) throw new Problem("The case changed while the draft was being saved. Check it again.", 409);
  await ledgerFor(env, shop.id).append("Saboot", "Saved a draft reply", { dispute: id });
  return { ok: true };
}

/**
 * The only path that moves money. It needs a person's name and the id of the exact case they read,
 * and it claims the dispute in one atomic update so a double click cannot send twice.
 */
export async function decideDispute(env: Env, shop: Shop, id: string, name: unknown, packet: unknown) {
  const who = String(name ?? "").trim();
  if (who.length < 2 || who.length > 40) throw new Problem("Type your name to approve this.");
  const row = await mustFind(env, shop.id, id);
  const built = row.built ? (JSON.parse(row.built) as Built) : null;
  if (!built) throw new Problem("This dispute needs a person to look at it in the Razorpay dashboard.", 409);
  if (packet !== (await packetId(row))) throw new Problem("The case changed after you opened it. Read it again, then approve.", 409);
  if (new Date(row.respond_by).getTime() < Date.now()) throw new Problem("The deadline to reply has passed.", 409);
  const from: DisputeStatus = built.verdict === "contest" ? "drafted" : "open";
  const to: DisputeStatus = built.verdict === "contest" ? "sent" : built.verdict === "refund" ? "refunded" : "accepted";
  const claimed = await env.DB.prepare("UPDATE disputes SET status = 'sending', approved_by = ?, updated_at = ? WHERE shop_id = ? AND id = ? AND status = ? AND built = ?")
    .bind(who, now(), shop.id, id, from, row.built).run();
  if (!claimed.meta.changes) throw new Problem(from === "drafted" && row.status === "open" ? "Save the draft first." : "Someone has already dealt with this dispute.", 409);

  const log = ledgerFor(env, shop.id);
  await log.append(who, built.verdict === "contest" ? "Approved the reply" : built.verdict === "refund" ? "Approved the refund" : "Accepted the loss", { dispute: id, amount: row.amount_paise / 100 });
  try {
    if (shop.mode === "razorpay") {
      if (built.verdict === "contest") await razorpay.contest(env, id, contestBody(toDispute(row), built, built.documents ?? {}, "submit"));
      else await razorpay.accept(env, id);
    }
  } catch (e) {
    // A clear refusal means nothing was sent, so hand it back. Without an answer we cannot know, so
    // it stays in 'sending' until the daily check asks Razorpay what happened.
    if (e instanceof Unsure) {
      await log.append("Saboot", "No answer from Razorpay. Will check what happened", { dispute: id });
      throw new Problem("Razorpay did not answer, so we don't know if this went through. Saboot will check with Razorpay before letting anyone send it again.", 504);
    }
    await env.DB.prepare("UPDATE disputes SET status = ?, updated_at = ? WHERE shop_id = ? AND id = ?").bind(from, now(), shop.id, id).run();
    await log.append("Saboot", "Razorpay refused it. Nothing was sent", { dispute: id });
    throw e;
  }
  await env.DB.prepare("UPDATE disputes SET status = ?, updated_at = ? WHERE shop_id = ? AND id = ?").bind(to, now(), shop.id, id).run();
  await log.append("Saboot", shop.mode === "demo" ? "Marked as done (demo, nothing left Saboot)" : "Razorpay accepted it", { dispute: id });
  return { ok: true };
}
