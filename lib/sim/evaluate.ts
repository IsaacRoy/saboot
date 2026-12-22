import { bestWinRate, decide } from "../engine/decide.ts";
import { ECONOMICS as E } from "../engine/economics.ts";
import { predict, type Model } from "../engine/risk.ts";
import type { Proof } from "../engine/types.ts";
import { rng, type SimOrder } from "./shop.ts";

export type Policy = (o: SimOrder) => Proof[];

/**
 * What an order really costs the shop under a policy. Disputes are the ones that happened in
 * the simulation; each is scored at its win chance instead of a coin flip, to cut noise.
 * `reality` scales how much proof truly helps: 1 = as assumed, 0 = proof is useless.
 */
export function costOf(o: SimOrder, proofs: Proof[], reality = 1) {
  const asking = proofs.reduce((s, p) => s + E.cost[p] + E.walkAway[p] * E.margin * o.amount, 0);
  if (!o.claimed) return asking;
  const base = E.winWithout[o.claimed];
  const win = Math.min(0.97, base + (bestWinRate(o.claimed, proofs) - base) * reality);
  return asking + (1 - win) * (o.amount + E.disputeFee);
}

export const total = (orders: SimOrder[], policy: Policy, reality = 1) =>
  orders.reduce((s, o) => s + costOf(o, policy(o), reality), 0);

export const saboot = (m: Model): Policy => (o) => decide(o.amount, predict(o, m)).proofs;

export function score(test: SimOrder[], m: Model) {
  const plan = test.map((o) => ({ o, proofs: saboot(m)(o), chance: decide(o.amount, predict(o, m)).chance }));
  const asked = plan.filter((p) => p.proofs.length);
  const disputes = test.filter((o) => o.claimed);
  const hits = asked.filter((p) => p.o.claimed);
  const money = (xs: SimOrder[]) => xs.reduce((s, o) => s + o.amount, 0);
  const falseAlarms = asked.filter((p) => !p.o.claimed);
  const falseCost = falseAlarms.reduce((s, p) => s + costOf(p.o, p.proofs), 0);

  const nothing = total(test, () => []);
  const planned = new Map(plan.map((p) => [p.o, p.proofs]));
  const mine: Policy = (o) => planned.get(o)!;
  const cost = total(test, mine);

  // A fraud filter refuses its riskiest orders and loses the margin on every good one. It gets
  // the best cut-off we can find for it on these same orders, which flatters it.
  const ranked = [...plan].sort((a, b) => b.chance - a.chance).map((p) => p.o);
  const blocking = [0.001, 0.0025, 0.005, 0.01, 0.02, 0.05]
    .map((share) => {
      const refused = new Set(ranked.slice(0, Math.round(share * test.length)));
      return { share, cost: test.reduce((s, o) => s + (refused.has(o) ? (o.claimed ? 0 : o.amount * E.margin) : costOf(o, [])), 0) };
    })
    .sort((a, b) => a.cost - b.cost)[0];

  // 90% interval: resample the held-out orders 1,000 times.
  const diffs = test.map((o) => costOf(o, []) - costOf(o, mine(o)));
  const r = rng(99);
  const boots = Array.from({ length: 1000 }, () => {
    let s = 0;
    for (let i = 0; i < diffs.length; i++) s += diffs[Math.floor(r() * diffs.length)];
    return s;
  }).sort((a, b) => a - b);

  const curve = Array.from({ length: 16 }, (_, i) => i / 10).map((reality) => ({
    reality, saved: Math.round(total(test, () => [], reality) - total(test, mine, reality)),
  }));
  const lo = curve.findLast((c) => c.saved < 0), hi = curve.find((c) => c.saved >= 0)!;
  const breakEven = lo ? lo.reality + (0.1 * -lo.saved) / (hi.saved - lo.saved) : 0;

  return {
    orders: test.length,
    disputes: disputes.length,
    asked: asked.length,
    precision: hits.length / asked.length,
    recall: hits.length / disputes.length,
    moneyRecall: money(hits.map((h) => h.o)) / money(disputes),
    falseAlarms: falseAlarms.length,
    falseAlarmCost: falseCost / falseAlarms.length,
    blockedGoodOrderCost: falseAlarms.reduce((s, p) => s + p.o.amount * E.margin, 0) / falseAlarms.length,
    policies: [
      { id: "nothing", name: "Do nothing", cost: Math.round(nothing) },
      { id: "saboot", name: "Saboot", cost: Math.round(cost) },
      { id: "otp", name: "Code on every order", cost: Math.round(total(test, () => ["otp"])) },
      { id: "openbox", name: "Open-box on every order", cost: Math.round(total(test, () => ["openbox"])) },
      { id: "block", name: `Refuse the riskiest ${blocking.share * 100}%`, cost: Math.round(blocking.cost) },
    ],
    saved: Math.round(nothing - cost),
    savedRange: [Math.round(boots[50]), Math.round(boots[949])],
    curve,
    breakEven,
    mix: (["confirm", "video", "otp", "openbox"] as Proof[]).map((p) => ({ proof: p, orders: asked.filter((a) => a.proofs.includes(p)).length })),
  };
}
export type Score = ReturnType<typeof score>;
