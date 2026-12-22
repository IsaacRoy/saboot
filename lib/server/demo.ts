import { simulate } from "../sim/shop.ts";
import type { CollectedProof, Delivery, Dispute, Message, Order } from "../engine/types.ts";
import { shortDate } from "../engine/format.ts";
import { insertOrders } from "./db.ts";
import { build } from "./disputes.ts";
import { ledgerFor } from "./ledger.ts";

const ago = (days: number) => new Date(Date.now() - days * 864e5).toISOString();
const base: Omit<Order, "id" | "paymentId" | "customer" | "item" | "amount" | "city" | "courier"> = {
  category: "fashion", method: "upi", courierLossRate: 0.021, hardPincode: false, addressScore: 0.8, pastOrders: 1, pastDisputes: 0, shipsElsewhere: false, hour: 14,
};

interface Seed { dispute: Dispute; order: Order; delivery: Delivery; proofs: CollectedProof[]; messages: Message[] }
const seeds = (): Seed[] => [
  {
    dispute: { id: "disp_Rk2vXc81LmQa4T", paymentId: "pay_Rj7hWn35KdUe9B", reason: "not_received", amount: 11990, respondBy: ago(-5) },
    order: { ...base, id: "SB-58214", paymentId: "pay_Rj7hWn35KdUe9B", customer: "Vikram Bose", item: "Noise-cancelling headphones", category: "electronics", amount: 11990, city: "Patna", courier: "Bharat Swift", courierLossRate: 0.052, hardPincode: true, pastDisputes: 1 },
    delivery: { status: "delivered", at: ago(18), note: `Delivered ${shortDate(ago(18))}, 13:42, Patna` },
    proofs: [{ proof: "otp", at: ago(18), detail: `Buyer's private code entered at the door, ${shortDate(ago(18))}, 13:41, Patna` }],
    messages: [{ id: "m1", at: shortDate(ago(17)), text: "Parcel mil gaya but bass is not that good. Return ho sakta hai?" }],
  },
  {
    dispute: { id: "disp_Rk4aZt60PnHs7C", paymentId: "pay_Rh3mQy92VbXc5D", reason: "not_received", amount: 6320, respondBy: ago(-3) },
    order: { ...base, id: "SB-57903", paymentId: "pay_Rh3mQy92VbXc5D", customer: "Lakshmi Pillai", item: "Silk saree", amount: 6320, city: "Kochi", courier: "Kite Logistics", courierLossRate: 0.034 },
    delivery: { status: "lost", note: `Marked lost at the Ernakulam hub on ${shortDate(ago(23))}` },
    proofs: [],
    messages: [{ id: "m1", at: shortDate(ago(20)), text: "Where is my saree? Tracking has not moved for a week." }],
  },
  {
    dispute: { id: "disp_Rk6eBf47RwJu2G", paymentId: "pay_Rg9kLs18TfZa6N", reason: "unauthorised", amount: 18990, respondBy: ago(-8) },
    order: { ...base, id: "SB-58377", paymentId: "pay_Rg9kLs18TfZa6N", customer: "Farhan Mehta", item: "Phone, 128 GB", category: "electronics", amount: 18990, method: "card", city: "Mumbai", courier: "Vayu Post", courierLossRate: 0.012, shipsElsewhere: true, pastOrders: 0 },
    delivery: { status: "delivered", at: ago(15), note: `Delivered ${shortDate(ago(15))}, 11:05, Mumbai` },
    proofs: [{ proof: "confirm", at: ago(17), detail: `Buyer tapped “Yes, I ordered this” on their private link, ${shortDate(ago(17))}, 20:16` }],
    messages: [{ id: "m1", at: shortDate(ago(14)), text: "My brother placed the order from my card, he says it is fine." }],
  },
  {
    dispute: { id: "disp_Rk7gDh29SxLv8J", paymentId: "pay_Rf5pNu64WgYb3M", reason: "not_as_described", amount: 749, respondBy: ago(-9) },
    order: { ...base, id: "SB-58102", paymentId: "pay_Rf5pNu64WgYb3M", customer: "Neha Rao", item: "Vitamin C serum", category: "beauty", amount: 749, city: "Indore", courier: "Trakko" },
    delivery: { status: "delivered", at: ago(16), note: `Delivered ${shortDate(ago(16))}, 17:20, Indore` },
    proofs: [], messages: [],
  },
];

/** Every visitor gets a private copy of the same made-up shop, so nobody can disturb anyone else's. */
export async function createDemoShop(env: Env) {
  const shopId = `demo_${crypto.randomUUID()}`;
  const db = env.DB, at = new Date().toISOString();
  const waiting = simulate({ seed: 4242, orders: 36 }).map(({ day: _d, claimed: _c, ...order }, i) => ({
    order: { ...order, id: `SB-${61200 + i}` }, status: "waiting", delivery: { status: "pending", note: "Not shipped yet" } as Delivery, at: new Date(Date.now() - (36 - i) * 6e5).toISOString(),
  }));
  const past = seeds();
  await db.batch([
    db.prepare("INSERT INTO shops VALUES (?, 'Demo shop', 'demo', ?)").bind(shopId, at),
    insertOrders(db, shopId, [...waiting, ...past.map((s) => ({ order: s.order, status: "shipped", delivery: s.delivery, at: ago(20) }))]),
    ...past.flatMap((s) => [
      ...s.proofs.map((p) => db.prepare("INSERT INTO proofs VALUES (?, ?, ?, ?, ?)").bind(shopId, s.order.id, p.proof, p.detail, p.at)),
      ...s.messages.map((m) => db.prepare("INSERT INTO messages VALUES (?, ?, ?, ?, ?)").bind(shopId, s.order.id, m.id, m.at, m.text)),
      db.prepare("INSERT INTO disputes (shop_id, id, payment_id, order_id, reason, amount_paise, respond_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?8, ?8)")
        .bind(shopId, s.dispute.id, s.dispute.paymentId, s.order.id, s.dispute.reason, s.dispute.amount * 100, s.dispute.respondBy, at),
    ]),
  ]);
  const log = ledgerFor(env, shopId);
  // In parallel: the ledger is a single writer, so the chain stays sound whatever order these finish in.
  await Promise.all(past.map(async (s) => {
    await log.append("Bank", "Opened a dispute", { dispute: s.dispute.id, amount: s.dispute.amount });
    await build(env, shopId, s.dispute.id, { useModel: false });
  }));
  return shopId;
}
