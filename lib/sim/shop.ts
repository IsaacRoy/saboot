import type { Category, Method, Order, Risk } from "../engine/types.ts";

/** Small seeded generator (mulberry32), so every number in the docs can be reproduced. */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ITEMS: [string, Category, number][] = [
  ["Phone, 128 GB", "electronics", 18500], ["Noise-cancelling headphones", "electronics", 11800],
  ["Smartwatch", "electronics", 5600], ["Mechanical keyboard", "electronics", 5200], ["Wireless earbuds", "electronics", 2600],
  ["Silk saree", "fashion", 6400], ["Running shoes", "fashion", 4300], ["Cotton kurta set", "fashion", 1850], ["Linen shirt", "fashion", 1450],
  ["Perfume, 50 ml", "beauty", 2100], ["Sunscreen duo", "beauty", 950], ["Vitamin C serum", "beauty", 690],
  ["Pressure cooker", "home", 2100], ["Bedsheet set", "home", 1750], ["Table lamp", "home", 1600],
];
export const COURIERS: Record<string, number> = { "Vayu Post": 0.012, Trakko: 0.021, "Kite Logistics": 0.034, "Bharat Swift": 0.052 };
const CITIES = ["Mumbai", "Delhi", "Bengaluru", "Pune", "Jaipur", "Lucknow", "Kochi", "Indore", "Patna", "Guwahati"];
const FIRST = ["Aarav", "Diya", "Vikram", "Neha", "Farhan", "Lakshmi", "Arjun", "Isha", "Imran", "Pooja", "Suresh", "Meera", "Harpreet", "Sara", "Tenzin", "Ritika"];
const LAST = ["Nair", "Rao", "Mehta", "Bose", "Gupta", "Pillai", "Khan", "Joshi", "Patel", "Das", "Singh", "Reddy", "Fernandes", "Sharma"];
const ID_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";

export interface World {
  seed: number;
  orders: number;
  /** Scales how often disputes happen, relative to the base shop. */
  disputeScale?: number;
  /** Scales basket size. */
  priceScale?: number;
  cardShare?: number;
}

export interface SimOrder extends Order {
  day: number;
  /** What the buyer went on to claim, if anything. The engine never sees this. */
  claimed: keyof Risk | null;
}

export function simulate({ seed, orders, disputeScale = 1, priceScale = 1, cardShare = 0.26 }: World): SimOrder[] {
  const r = rng(seed);
  const pick = <T,>(xs: readonly T[]) => xs[Math.floor(r() * xs.length)];
  const couriers = Object.entries(COURIERS);
  return Array.from({ length: orders }, (_, i) => {
    const [item, category, base] = pick(ITEMS);
    const [courier, courierLossRate] = pick(couriers);
    const repeatDisputer = r() < 0.012;
    const o: Order = {
      id: `SB-${61000 + i}`,
      paymentId: `pay_${Array.from({ length: 14 }, () => ID_CHARS[Math.floor(r() * ID_CHARS.length)]).join("")}`,
      customer: `${pick(FIRST)} ${pick(LAST)}`,
      item, category, courier, courierLossRate,
      amount: Math.round((base * priceScale * (0.88 + r() * 0.24)) / 10) * 10 - 1,
      method: (r() < cardShare ? "card" : r() < 0.93 ? "upi" : "netbanking") as Method,
      city: pick(CITIES),
      hardPincode: r() < 0.17,
      addressScore: Math.round(Math.min(1, 0.45 + r() * 0.7) * 100) / 100,
      pastOrders: r() < 0.42 ? 0 : 1 + Math.floor(-Math.log(1 - r()) * 3),
      pastDisputes: repeatDisputer ? 1 + Math.floor(r() * 2) : 0,
      shipsElsewhere: r() < 0.13,
      hour: r() < 0.06 ? Math.floor(r() * 5) : 7 + Math.floor(r() * 16),
    };
    // The hidden truth. It has thresholds and combinations the linear model cannot express,
    // plus a per-buyer temperament nobody can observe, so the model is honestly imperfect.
    const temperament = Math.exp((r() + r() + r() - 1.5) * 1.6);
    const k = disputeScale * temperament;
    const lost = o.courierLossRate * (o.hardPincode ? 2.1 : 1) * (o.addressScore < 0.6 ? 1.8 : 1);
    const p: Risk = {
      not_received: k * (0.045 * lost + 0.0009 * (o.amount > 5000 ? 2.4 : 1) + 0.03 * +(o.pastDisputes > 0)),
      not_as_described: k * (0.0017 * (o.category === "fashion" ? 2.3 : o.category === "electronics" ? 1.5 : 1) + 0.008 * +(o.pastDisputes > 0)),
      unauthorised: k * (0.0005 + 0.0028 * +(o.method === "card") * (o.shipsElsewhere ? 3 : 1) * (o.pastOrders === 0 ? 2 : 0.6)) * (o.amount > 5000 ? 1.9 : 1) * (o.hour < 5 ? 1.8 : 1),
    };
    const u = r();
    const a = p.not_received, b = a + p.not_as_described, c = b + p.unauthorised;
    return { ...o, day: Math.floor((i / orders) * 180), claimed: u < a ? "not_received" : u < b ? "not_as_described" : u < c ? "unauthorised" : null };
  });
}
