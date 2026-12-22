import type { Order, Reason, Risk } from "./types.ts";
import { REASONS } from "./types.ts";

export interface Model {
  mean: number[];
  scale: number[];
  /** Per reason: intercept, then one weight per feature. */
  weights: Record<Reason, number[]>;
}

export const FEATURES: { name: string; of: (o: Order) => number; says: (o: Order) => string }[] = [
  { name: "value", of: (o) => Math.log(o.amount / 1000), says: () => "High-value item" },
  { name: "courier", of: (o) => o.courierLossRate * 100, says: (o) => `${o.courier} loses ${(o.courierLossRate * 100).toFixed(1)}% of parcels` },
  { name: "pincode", of: (o) => +o.hardPincode, says: () => "Hard-to-reach pincode" },
  { name: "address", of: (o) => 1 - o.addressScore, says: () => "Address is incomplete" },
  { name: "disputes", of: (o) => Math.min(o.pastDisputes, 3), says: (o) => `${o.pastDisputes} earlier ${o.pastDisputes === 1 ? "dispute" : "disputes"}` },
  { name: "new", of: (o) => +(o.pastOrders === 0), says: () => "First order from this buyer" },
  { name: "elsewhere", of: (o) => +o.shipsElsewhere, says: () => "Ships to someone other than the payer" },
  { name: "card", of: (o) => +(o.method === "card"), says: () => "Paid by card" },
  { name: "night", of: (o) => +(o.hour < 5), says: () => "Ordered in the middle of the night" },
  { name: "electronics", of: (o) => +(o.category === "electronics"), says: () => "Electronics" },
  { name: "fashion", of: (o) => +(o.category === "fashion"), says: () => "Clothing, often returned" },
];

const sigmoid = (z: number) => 1 / (1 + Math.exp(-z));

export const featurise = (o: Order) => FEATURES.map((f) => f.of(o));

export function predict(o: Order, m: Model): Risk {
  const x = featurise(o).map((v, i) => (v - m.mean[i]) / m.scale[i]);
  return Object.fromEntries(
    REASONS.map((r) => [r, sigmoid(m.weights[r][0] + x.reduce((s, v, i) => s + v * m.weights[r][i + 1], 0))]),
  ) as Risk;
}

/**
 * The things that push this order's main risk up, strongest first. Read straight off the model.
 * A feature only counts when the order has more of it than usual. Without that check, a negative weight
 * made "First order from this buyer" show up on repeat buyers, because *not* being new raised the risk.
 */
export function reasonsFor(o: Order, reason: Reason, m: Model, limit = 3): string[] {
  const x = featurise(o);
  return FEATURES.map((f, i) => ({ f, more: x[i] > m.mean[i], push: ((x[i] - m.mean[i]) / m.scale[i]) * m.weights[reason][i + 1] }))
    .filter(({ push, more }) => more && push > 0.12)
    .sort((a, b) => b.push - a.push)
    .slice(0, limit)
    .map(({ f }) => f.says(o));
}
