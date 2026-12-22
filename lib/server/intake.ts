import type { Category, Method, Order } from "../engine/types.ts";
import { Problem } from "./http.ts";

const num = (v: unknown, name: string, min: number, max: number, fallback?: number) => {
  const n = v === undefined && fallback !== undefined ? fallback : v;
  if (typeof n !== "number" || !Number.isFinite(n) || n < min || n > max) throw new Problem(`"${name}" must be a number from ${min} to ${max}.`);
  return n;
};
const text = (v: unknown, name: string, fallback?: string) => {
  const s = v ?? fallback;
  if (typeof s !== "string" || !s.trim() || s.length > 120) throw new Problem(`"${name}" must be text of up to 120 characters.`);
  return s.trim();
};
const oneOf = <T extends string>(v: unknown, name: string, all: readonly T[], fallback: T) => {
  const s = (v ?? fallback) as T;
  if (!all.includes(s)) throw new Problem(`"${name}" must be one of: ${all.join(", ")}.`);
  return s;
};

/** Turns an API request into an Order, with sensible middle values for anything the shop does not know. */
export function parseOrder(b: Record<string, unknown>): Order {
  return {
    id: text(b.id, "id", "ORDER"),
    paymentId: text(b.paymentId, "paymentId", "pay_unknown"),
    customer: text(b.customer, "customer", "Customer"),
    item: text(b.item, "item", "Item"),
    amount: num(b.amount, "amount", 1, 10_000_000),
    category: oneOf<Category>(b.category, "category", ["electronics", "fashion", "beauty", "home"], "home"),
    method: oneOf<Method>(b.method, "method", ["upi", "card", "netbanking"], "upi"),
    courier: text(b.courier, "courier", "Courier"),
    courierLossRate: num(b.courierLossRate, "courierLossRate", 0, 0.5, 0.03),
    city: text(b.city, "city", "India"),
    hardPincode: b.hardPincode === true,
    addressScore: num(b.addressScore, "addressScore", 0, 1, 0.8),
    pastOrders: num(b.pastOrders, "pastOrders", 0, 100_000, 0),
    pastDisputes: num(b.pastDisputes, "pastDisputes", 0, 1000, 0),
    shipsElsewhere: b.shipsElsewhere === true,
    hour: num(b.hour, "hour", 0, 23, 14),
  };
}
