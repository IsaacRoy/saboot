/** Trains on the first 120 days, measures on the last 60, then on 20 shops it has never seen. */
import { writeFileSync } from "node:fs";
import { score, total, saboot } from "../lib/sim/evaluate.ts";
import { rng, simulate } from "../lib/sim/shop.ts";
import { train } from "../lib/sim/train.ts";

const all = simulate({ seed: 2026, orders: 36000 });
const model = train(all.filter((o) => o.day < 120));
const held = all.filter((o) => o.day >= 120);
const main = score(held, model);

const r = rng(7);
const shops = Array.from({ length: 20 }, (_, i) => {
  const world = {
    seed: 5000 + i, orders: 12000,
    disputeScale: +(0.4 + r() * 1.4).toFixed(2), priceScale: +(0.5 + r() * 1.3).toFixed(2), cardShare: +(0.1 + r() * 0.4).toFixed(2),
  };
  const orders = simulate(world);
  const nothing = total(orders, () => []);
  return {
    ...world,
    disputeRate: orders.filter((o) => o.claimed).length / orders.length,
    saboot: Math.round(nothing - total(orders, saboot(model))),
    otp: Math.round(nothing - total(orders, () => ["otp"])),
  };
});

const out = { trainedOn: all.length - held.length, ...main, shops };
writeFileSync(new URL("../lib/data/model.json", import.meta.url), JSON.stringify(model, null, 1) + "\n");
writeFileSync(new URL("../lib/data/results.json", import.meta.url), JSON.stringify(out, null, 1) + "\n");
const { curve, shops: s, ...rest } = out;
console.log(JSON.stringify(rest, null, 1));
console.log("curve", curve.map((c) => `${c.reality}:${c.saved}`).join(" "));
console.log(`shops where Saboot saves money: ${s.filter((x) => x.saboot > 0).length}/20, beats a code on every order: ${s.filter((x) => x.saboot > x.otp).length}/20`);
console.log("shop savings", s.map((x) => `${x.saboot}/${x.otp}`).join(" "));
