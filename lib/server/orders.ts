import { PROOF_NAME } from "../engine/economics.ts";
import { dateTime } from "../engine/format.ts";
import type { Delivery, Proof } from "../engine/types.ts";
import { findOrder, isProof, toOrder, viewOrder, type OrderRow } from "./db.ts";
import { Problem } from "./http.ts";
import { ledgerFor } from "./ledger.ts";
import { randomToken } from "./session.ts";

const now = () => new Date().toISOString();
const doorCode = () => String(crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).padStart(6, "0");
export const MAX_TRIES = 5;

async function mustFind(env: Env, shopId: string, id: string) {
  const row = await findOrder(env.DB, shopId, id);
  if (!row) throw new Problem("No such order.", 404);
  return row;
}
const proofsOf = (env: Env, shopId: string, id: string) =>
  env.DB.prepare("SELECT * FROM proofs WHERE shop_id = ? AND order_id = ?").bind(shopId, id).all<never>();

/** Records what we want for this order and mints the private links. The order can still ship at any time. */
export async function ask(env: Env, shopId: string, id: string) {
  const row = await mustFind(env, shopId, id);
  if (row.status !== "waiting") throw new Problem("This order has already shipped.", 409);
  const existing = (await proofsOf(env, shopId, id)).results;
  if (existing.length) return { ok: true };
  const { decision } = viewOrder(row, []);
  if (!decision.proofs.length) throw new Problem("Nothing is worth asking for on this order.", 409);
  await env.DB.batch([
    env.DB.prepare("UPDATE orders SET buyer_token = ?, courier_token = ?, door_code = ? WHERE shop_id = ? AND id = ? AND buyer_token IS NULL")
      .bind(randomToken(), randomToken(), doorCode(), shopId, id),
    ...decision.proofs.map((p) => env.DB.prepare("INSERT INTO proofs (shop_id, order_id, proof) VALUES (?, ?, ?) ON CONFLICT DO NOTHING").bind(shopId, id, p)),
  ]);
  await ledgerFor(env, shopId).append("Saboot", `Asked for ${decision.proofs.map((p) => PROOF_NAME[p].toLowerCase()).join(" and ")}`, {
    order: id, cost: +decision.cost.toFixed(2), expectedSaving: +decision.saves.toFixed(2),
  });
  return { ok: true };
}

/** The courier cannot do this proof here, so the engine picks the next best. */
export async function markUnavailable(env: Env, shopId: string, id: string, proof: unknown) {
  if (!isProof(proof)) throw new Problem("Unknown proof.");
  const row = await mustFind(env, shopId, id);
  const list = [...new Set([...(JSON.parse(row.unavailable) as Proof[]), proof])];
  const [res] = await env.DB.batch([
    env.DB.prepare("UPDATE orders SET unavailable = ? WHERE shop_id = ? AND id = ? AND status = 'waiting' AND buyer_token IS NULL").bind(JSON.stringify(list), shopId, id),
  ]);
  if (!res.meta.changes) throw new Problem("This order is already under way.", 409);
  await ledgerFor(env, shopId).append("You", `Said ${PROOF_NAME[proof].toLowerCase()} is not possible`, { order: id });
  return { ok: true };
}

export async function ship(env: Env, shopId: string, id: string) {
  const row = await mustFind(env, shopId, id);
  const delivery: Delivery = { status: "pending", note: `Handed to ${toOrder(row).courier} on ${dateTime(now())}` };
  const res = await env.DB.prepare("UPDATE orders SET status = 'shipped', delivery = ? WHERE shop_id = ? AND id = ? AND status = 'waiting'").bind(JSON.stringify(delivery), shopId, id).run();
  if (res.meta.changes) await ledgerFor(env, shopId).append("You", "Shipped", { order: id });
  return { ok: true };
}

/** The first proof of each kind wins. Evidence is never overwritten. */
async function collect(env: Env, shopId: string, id: string, proof: Proof, who: string, detail: string, extra: Record<string, unknown> = {}) {
  const res = await env.DB.prepare(
    `INSERT INTO proofs (shop_id, order_id, proof, detail, collected_at) VALUES (?1, ?2, ?3, ?4, ?5)
     ON CONFLICT (shop_id, order_id, proof) DO UPDATE SET detail = ?4, collected_at = ?5 WHERE detail IS NULL`,
  ).bind(shopId, id, proof, detail, now()).run();
  if (res.meta.changes) await ledgerFor(env, shopId).append(who, `Collected: ${PROOF_NAME[proof].toLowerCase()}`, { order: id, detail, ...extra });
}

/** The video stays with the shop. We keep its SHA-256, which proves later that it was not swapped or edited. */
export async function recordVideo(env: Env, shopId: string, id: string, b: Record<string, unknown>) {
  await mustFind(env, shopId, id);
  const hash = String(b.sha256 ?? ""), grams = Number(b.grams);
  if (!/^[0-9a-f]{64}$/.test(hash)) throw new Problem("Choose the packing video first.");
  if (!(grams > 0 && grams < 100_000)) throw new Problem("Enter the packed weight in grams.");
  await collect(env, shopId, id, "video", "Packer", `Packed at ${Math.round(grams)} g on ${dateTime(now())}. Video fingerprint ${hash.slice(0, 16)}…`, { sha256: hash });
  return { ok: true };
}

export const byToken = (env: Env, kind: "buyer" | "courier", token: string) =>
  env.DB.prepare(`SELECT o.*, s.name AS shop_name FROM orders o JOIN shops s ON s.id = o.shop_id WHERE o.${kind}_token = ?`).bind(token).first<OrderRow & { shop_name: string }>();

export async function buyerConfirms(env: Env, token: string) {
  const row = await byToken(env, "buyer", token);
  if (!row) throw new Problem("This link is not valid.", 404);
  await collect(env, row.shop_id, row.id, "confirm", "Buyer", `Buyer tapped “Yes, I ordered this” on their private link, ${dateTime(now())}`);
  return { ok: true };
}

/** Five guesses per order. The counter moves in the same statement that reads the code, so guesses cannot race it. */
export async function handOver(env: Env, token: string, code: unknown, opened: unknown) {
  const before = await byToken(env, "courier", token);
  if (!before) throw new Problem("This link is not valid.", 404);
  if ((JSON.parse(before.delivery) as Delivery).status === "delivered") return { ok: true };
  if (before.status !== "shipped") throw new Problem("The shop has not shipped this order yet.", 409);
  const tried = await env.DB.prepare("UPDATE orders SET code_tries = code_tries + 1 WHERE courier_token = ? AND code_tries < ? RETURNING door_code, code_tries")
    .bind(token, MAX_TRIES).first<{ door_code: string; code_tries: number }>();
  if (!tried) throw new Problem("Too many wrong codes. Hand over the parcel as usual and tell the shop.", 429);
  if (String(code ?? "").trim() !== tried.door_code) {
    const left = MAX_TRIES - tried.code_tries;
    throw new Problem(left ? `That code is not right. ${left} ${left === 1 ? "try" : "tries"} left.` : "That code is not right, and that was the last try.", 422);
  }
  const { city } = toOrder(before), at = dateTime(now());
  const proof: Proof = opened === true ? "openbox" : "otp";
  await env.DB.prepare("UPDATE orders SET delivery = ? WHERE shop_id = ? AND id = ?")
    .bind(JSON.stringify({ status: "delivered", at: now(), note: `Delivered ${at}, ${city}` } satisfies Delivery), before.shop_id, before.id).run();
  await collect(env, before.shop_id, before.id, proof, "Courier",
    proof === "openbox" ? `Buyer opened the box, checked the item and gave their code, ${at}, ${city}` : `Buyer's private code entered at the door, ${at}, ${city}`);
  return { ok: true };
}
