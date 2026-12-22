import { describe, expect, it } from "vitest";
import { buildCase, contestBody } from "../lib/engine/case.ts";
import { firstBroken, link, type Entry } from "../lib/engine/chain.ts";
import { decide } from "../lib/engine/decide.ts";
import { readWithRules, verifyFacts } from "../lib/engine/facts.ts";
import { predict, reasonsFor } from "../lib/engine/risk.ts";
import type { Dispute, Fact, Order, OrderFile } from "../lib/engine/types.ts";
import model from "../lib/data/model.json" with { type: "json" };
import results from "../lib/data/results.json" with { type: "json" };

const order: Order = {
  id: "SB-1", paymentId: "pay_1", customer: "A Buyer", item: "Headphones", category: "electronics", amount: 11990, method: "upi", courier: "X",
  courierLossRate: 0.05, city: "Patna", hardPincode: true, addressScore: 0.6, pastOrders: 1, pastDisputes: 0, shipsElsewhere: false, hour: 14,
};
const dispute: Dispute = { id: "disp_1", paymentId: "pay_1", reason: "not_received", amount: 11990, respondBy: "2027-01-01T00:00:00Z" };
const file = (x: Partial<OrderFile> = {}): OrderFile => ({ order, delivery: { status: "delivered", at: "2026-12-01", note: "Delivered 1 Dec" }, proofs: [], messages: [], ...x });
const risk = (n: number) => ({ not_received: n, not_as_described: 0, unauthorised: 0 });
const otp = { proof: "otp" as const, at: "2026-12-01", detail: "Code entered" };

describe("decide", () => {
  it("asks for nothing when nothing pays for itself", () => expect(decide(200, risk(0.001)).proofs).toEqual([]));
  it("asks for the door code when a parcel is likely to be denied", () => expect(decide(11990, risk(0.05)).proofs).toEqual(["otp"]));
  it("never picks a proof that loses money", () => {
    for (const amount of [100, 900, 5000, 60000]) for (const r of [0, 0.002, 0.02, 0.3]) expect(decide(amount, risk(r)).saves).toBeGreaterThanOrEqual(0);
  });
  it("only uses what the courier can do", () => expect(decide(11990, risk(0.05), ["video"]).proofs).not.toContain("otp"));
  // The bug this guards against: a NaN model once made Saboot say "ask for nothing" on every order.
  it("stops on a broken model instead of saying nothing is needed", () => {
    expect(() => decide(5000, risk(NaN))).toThrow();
    expect(() => decide(NaN, risk(0.1))).toThrow();
  });
  it("ships with a model whose every number is finite", () => {
    expect(JSON.stringify(model)).not.toContain("null");
    for (const p of Object.values(predict(order, model as never))) expect(p).toBeGreaterThan(0);
  });
});

describe("reasonsFor", () => {
  it("never gives a reason that is not true of the order", () => {
    for (const reason of ["not_received", "not_as_described", "unauthorised"] as const) {
      const plain = reasonsFor({ ...order, hardPincode: false, addressScore: 1 }, reason, model as never, 20).join();
      expect(plain).not.toMatch(/First order|Paid by card|earlier dispute|other than the payer|middle of the night|pincode|incomplete|Clothing/);
    }
  });
});

describe("buildCase", () => {
  it("contests when the door code was entered", () => {
    const c = buildCase(dispute, file({ proofs: [otp] }), []);
    expect(c.verdict).toBe("contest");
    expect(c.summary.length).toBeLessThanOrEqual(1000);
    expect(c.exhibits.map((x) => x.title)).toContain("Code entered at the door");
  });
  it("refunds when our own courier lost the parcel, whatever else is on file", () =>
    expect(buildCase(dispute, file({ proofs: [otp], delivery: { status: "lost", note: "Lost at hub" } }), []).verdict).toBe("refund"));
  it("lets go when nothing on file answers the claim", () => expect(buildCase({ ...dispute, reason: "not_as_described" }, file(), []).verdict).toBe("accept"));
  it("only cites exhibits that exist", () => {
    const c = buildCase(dispute, file({ proofs: [otp] }), []), ids = c.exhibits.map((x) => x.id);
    for (const [, id] of c.summary.matchAll(/\[(E\d+)\]/g)) expect(ids).toContain(id);
  });
  it("owns up to a complaint instead of hiding it", () => {
    const messages = [{ id: "m1", at: "2 Dec", text: "Mil gaya. Left side is not working" }];
    const facts: Fact[] = [{ messageId: "m1", says: "faulty", quote: "Left side is not working" }];
    expect(buildCase(dispute, file({ proofs: [otp], messages }), facts).gaps.join()).toContain("Left side is not working");
  });
  it("sends paise, never rupees", () => {
    const c = buildCase(dispute, file({ proofs: [otp] }), []);
    expect(contestBody(dispute, c, { E1: "doc_1" }, "draft")).toMatchObject({ amount: 1199000, action: "draft", shipping_proof: ["doc_1"] });
  });
});

describe("facts", () => {
  const messages = [{ id: "m1", at: "", text: "Parcel mil gaya, thanks" }, { id: "m2", at: "", text: "Parcel nahi mila" }];
  it("reads mixed Hindi and English", () => expect(readWithRules(messages)).toMatchObject([{ messageId: "m1", says: "received" }]));
  it("throws out anything the model did not quote word for word", () =>
    expect(verifyFacts(messages, [
      { messageId: "m1", says: "received", quote: "Parcel received by customer" },
      { messageId: "m9", says: "received", quote: "Parcel mil gaya" },
      { messageId: "m2", says: "received", quote: "Parcel nahi mila" },
      { messageId: "m1", says: "guilty", quote: "Parcel mil gaya" }, null, "x",
    ])).toEqual([]));
});

describe("ledger", () => {
  it("catches an edit, a deletion and a swap", async () => {
    const log: Entry[] = [];
    for (let i = 1; i <= 5; i++) log.push(await link(log.at(-1), "Saboot", `step ${i}`, { amount: i * 100 }));
    expect(await firstBroken(log)).toBe(0);
    expect(await firstBroken(log.map((e) => (e.n === 3 ? { ...e, data: { amount: 1 } } : e)))).toBe(3);
    expect(await firstBroken(log.filter((e) => e.n !== 2))).toBe(2);
    expect(await firstBroken([log[1], log[0], ...log.slice(2)])).toBe(1);
  });
});

describe("published results", () => {
  it("beats doing nothing and refusing orders on the held-out set", () => {
    const cost = Object.fromEntries(results.policies.map((p) => [p.id, p.cost]));
    for (const [id, c] of Object.entries(cost)) if (id !== "saboot") expect(cost.saboot).toBeLessThan(c);
  });
});
