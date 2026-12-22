import { decide, type Decision } from "../engine/decide.ts";
import { predict, reasonsFor, type Model } from "../engine/risk.ts";
import { PROOFS, REASONS, type Delivery, type Dispute, type Message, type Order, type OrderFile, type Proof, type Reason } from "../engine/types.ts";
import type { Case } from "../engine/case.ts";
import modelJson from "../data/model.json";

export const model = modelJson as Model;

export interface OrderRow {
  shop_id: string; id: string; payment_id: string; amount_paise: number; details: string; unavailable: string;
  status: "waiting" | "shipped"; delivery: string; buyer_token: string | null; courier_token: string | null;
  door_code: string | null; code_tries: number; created_at: string;
}
export interface ProofRow { shop_id: string; order_id: string; proof: Proof; detail: string | null; collected_at: string | null }
export type DisputeStatus = "open" | "drafted" | "sending" | "sent" | "refunded" | "accepted" | "won" | "lost" | "closed";
export interface DisputeRow {
  shop_id: string; id: string; payment_id: string; order_id: string | null; reason: string; amount_paise: number;
  respond_by: string; status: DisputeStatus; built: string | null; approved_by: string | null; created_at: string; updated_at: string;
}
export type Built = Case & { documents?: Record<string, string> };

export const toOrder = (r: OrderRow): Order => ({ ...JSON.parse(r.details), id: r.id, paymentId: r.payment_id, amount: r.amount_paise / 100 });
export const isReason = (x: unknown): x is Reason => REASONS.includes(x as Reason);
export const isProof = (x: unknown): x is Proof => PROOFS.includes(x as Proof);

export interface OrderView {
  order: Order;
  decision: Decision;
  why: string[];
  unavailable: Proof[];
  status: OrderRow["status"];
  delivery: Delivery;
  asked: { proof: Proof; detail: string | null }[];
  buyerToken: string | null;
  courierToken: string | null;
}

export function viewOrder(row: OrderRow, proofs: ProofRow[]): OrderView {
  const order = toOrder(row);
  const unavailable = JSON.parse(row.unavailable) as Proof[];
  const decision = decide(order.amount, predict(order, model), PROOFS.filter((p) => !unavailable.includes(p)));
  return {
    order, decision, unavailable,
    why: reasonsFor(order, decision.topReason, model),
    status: row.status,
    delivery: JSON.parse(row.delivery),
    asked: proofs.map(({ proof, detail }) => ({ proof, detail })),
    buyerToken: row.buyer_token, courierToken: row.courier_token,
  };
}

export async function listOrders(db: D1Database, shopId: string): Promise<OrderView[]> {
  const [orders, proofs] = await db.batch<OrderRow | ProofRow>([
    db.prepare("SELECT * FROM orders WHERE shop_id = ? ORDER BY created_at DESC, id DESC LIMIT 200").bind(shopId),
    db.prepare("SELECT * FROM proofs WHERE shop_id = ?").bind(shopId),
  ]);
  const byOrder = Map.groupBy(proofs.results as ProofRow[], (p) => p.order_id);
  return (orders.results as OrderRow[]).map((r) => viewOrder(r, byOrder.get(r.id) ?? []));
}

export const findOrder = (db: D1Database, shopId: string, id: string) =>
  db.prepare("SELECT * FROM orders WHERE shop_id = ? AND id = ?").bind(shopId, id).first<OrderRow>();

export async function loadFile(db: D1Database, shopId: string, orderId: string): Promise<OrderFile | null> {
  const [o, p, m] = await db.batch([
    db.prepare("SELECT * FROM orders WHERE shop_id = ? AND id = ?").bind(shopId, orderId),
    db.prepare("SELECT * FROM proofs WHERE shop_id = ? AND order_id = ? AND detail IS NOT NULL ORDER BY collected_at").bind(shopId, orderId),
    db.prepare("SELECT id, at, text FROM messages WHERE shop_id = ? AND order_id = ? ORDER BY rowid").bind(shopId, orderId),
  ]);
  const row = o.results[0] as unknown as OrderRow | undefined;
  if (!row) return null;
  return {
    order: toOrder(row),
    delivery: JSON.parse(row.delivery),
    proofs: (p.results as unknown as ProofRow[]).map((x) => ({ proof: x.proof, at: x.collected_at!, detail: x.detail! })),
    messages: m.results as unknown as Message[],
  };
}

export const toDispute = (r: DisputeRow): Dispute => ({
  id: r.id, paymentId: r.payment_id, reason: r.reason as Reason, amount: r.amount_paise / 100, respondBy: r.respond_by,
});
export const findDispute = (db: D1Database, shopId: string, id: string) =>
  db.prepare("SELECT * FROM disputes WHERE shop_id = ? AND id = ?").bind(shopId, id).first<DisputeRow>();

/** Inserts many rows with one statement, staying clear of D1's limit on bound parameters. */
export const insertOrders = (db: D1Database, shopId: string, rows: { order: Order; status: string; delivery: Delivery; at: string }[]) =>
  db.prepare(
    `INSERT INTO orders (shop_id, id, payment_id, amount_paise, details, status, delivery, created_at)
     SELECT ?1, value->>'id', value->>'paymentId', value->>'paise', value->>'details', value->>'status', value->>'delivery', value->>'at'
     FROM json_each(?2) WHERE true ON CONFLICT (shop_id, id) DO NOTHING`,
  ).bind(shopId, JSON.stringify(rows.map(({ order: { id, paymentId, amount, ...details }, status, delivery, at }) => ({
    id, paymentId, paise: Math.round(amount * 100), details: JSON.stringify(details), status, delivery: JSON.stringify(delivery), at,
  }))));
