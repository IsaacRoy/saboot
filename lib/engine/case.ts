import { bestWinRate } from "./decide.ts";
import { ECONOMICS, type Economics } from "./economics.ts";
import { rupees } from "./format.ts";
import type { Dispute, Fact, OrderFile, Proof, Reason } from "./types.ts";

export type Field = "shipping_proof" | "billing_proof" | "customer_communication" | "proof_of_service";

export interface Exhibit {
  id: string;
  field: Field;
  title: string;
  detail: string;
  supports: Reason[];
}

export interface Case {
  verdict: "contest" | "refund" | "accept";
  why: string;
  /** Expected win chance, from the starting win rates. 0 when we should not fight. */
  chance: number;
  worth: number;
  exhibits: Exhibit[];
  gaps: string[];
  /** The reply to the bank. Empty unless we contest. At most 1,000 characters, Razorpay's limit. */
  summary: string;
  readBy: "rules" | "model";
}

const HANDLING_COST = 150;

const EXHIBIT: Record<Proof, { field: Field; title: string; supports: Reason[] }> = {
  otp: { field: "shipping_proof", title: "Code entered at the door", supports: ["not_received", "unauthorised"] },
  openbox: { field: "proof_of_service", title: "Open-box check, accepted at the door", supports: ["not_received", "not_as_described"] },
  video: { field: "proof_of_service", title: "Packing video and weight", supports: ["not_as_described"] },
  confirm: { field: "customer_communication", title: "Buyer confirmed the order", supports: ["unauthorised"] },
};
const CLAIM: Record<Reason, string> = {
  not_received: "says the parcel never came",
  not_as_described: "says the item was wrong or faulty",
  unauthorised: "says they never made this payment",
};
export const claimText = (r: Reason) => CLAIM[r];

/** Decides whether a dispute is worth fighting and assembles the numbered evidence. No model calls. */
export function buildCase(d: Dispute, file: OrderFile, facts: Fact[], readBy: Case["readBy"] = "rules", e: Economics = ECONOMICS): Case {
  const { order, delivery, proofs, messages } = file;
  const has = (p: Proof) => proofs.some((c) => c.proof === p);
  const fault = facts.find((f) => f.says === "faulty");

  // Our own records come first. If they agree with the customer, the honest answer is a refund.
  let concede = "";
  if (delivery.status === "returned") concede = `The parcel came back to us. ${delivery.note}`;
  else if (d.reason === "not_received" && delivery.status !== "delivered") concede = `Our own courier record says: ${delivery.note}`;
  else if (d.reason === "not_as_described" && fault && !has("openbox") && !has("video")) {
    concede = `The customer told us about the fault and nothing we hold shows otherwise: “${fault.quote}”`;
  }

  const exhibits: Exhibit[] = [];
  const add = (x: Omit<Exhibit, "id">) => exhibits.push({ id: `E${exhibits.length + 1}`, ...x });
  if (delivery.status === "delivered") add({ field: "shipping_proof", title: "Courier tracking", detail: delivery.note, supports: ["not_received"] });
  for (const p of proofs) add({ ...EXHIBIT[p.proof], detail: p.detail });
  for (const f of facts) {
    if (f.says === "faulty") continue;
    const m = messages.find((m) => m.id === f.messageId)!;
    add({
      field: "customer_communication",
      title: f.says === "received" ? "Customer says it arrived" : "Customer recognises the order",
      detail: `“${m.text}” (${m.at})`,
      supports: f.says === "received" ? ["not_received"] : ["unauthorised"],
    });
  }
  add({ field: "billing_proof", title: "Invoice", detail: `${order.item}, ${rupees(order.amount)}, order ${order.id}`, supports: [] });

  const answers = exhibits.filter((x) => x.supports.includes(d.reason));
  const inTheirWords = answers.some((x) => x.field === "customer_communication" && x.title.startsWith("Customer"));
  const chance = concede ? 0 : Math.min(0.9, bestWinRate(d.reason, proofs.map((p) => p.proof), e) + (inTheirWords ? 0.12 : 0));
  const worth = concede ? 0 : chance * d.amount - HANDLING_COST;
  const verdict = concede ? "refund" : worth > 0 && answers.length ? "contest" : "accept";

  const gaps: string[] = [];
  if (d.reason === "not_received" && !has("otp") && !has("openbox")) gaps.push("Tracking shows a delivery, but not who took the parcel.");
  if (d.reason === "not_as_described" && !has("openbox")) gaps.push(has("video") ? "The video shows what was packed, not what arrived." : "Nothing shows the condition of the item.");
  if (d.reason === "unauthorised" && !has("confirm")) gaps.push("Nothing ties the payer to the order.");
  if (order.shipsElsewhere) gaps.push("The parcel went to someone other than the payer.");
  if (fault && verdict === "contest") gaps.push(`The customer did complain: “${fault.quote}”`);

  return {
    verdict, chance, worth, exhibits, gaps, readBy,
    why: verdict === "refund" ? concede
      : verdict === "contest" ? `${answers.length === 1 ? "One exhibit answers" : `${answers.length} exhibits answer`} the claim directly.`
      : answers.length ? `Fighting this costs more than ${rupees(d.amount)} is likely to return.`
      : "Nothing on file answers the claim, so fighting it would only cost time.",
    summary: verdict === "contest" ? reply(d, file, answers, exhibits) : "",
  };
}

function reply(d: Dispute, { order }: OrderFile, answers: Exhibit[], all: Exhibit[]) {
  const invoice = all.find((x) => x.field === "billing_proof")!;
  const lines = [
    `The ${order.method === "card" ? "cardholder" : "customer"} ${CLAIM[d.reason]}. Our records show otherwise.`,
    ...answers.map((x) => `${x.title}: ${x.detail.replace(/\.$/, "")} [${x.id}].`),
    `Payment ${d.paymentId} was for ${order.item} on order ${order.id} [${invoice.id}].`,
    "We ask that the dispute be decided in the merchant's favour.",
  ];
  while (lines.join(" ").length > 1000 && lines.length > 4) lines.splice(lines.length - 3, 1);
  return lines.join(" ").slice(0, 1000);
}

/** The exact body for PATCH /v1/disputes/:id/contest. Amounts go to Razorpay in paise. */
export function contestBody(d: Dispute, c: Case, documents: Record<string, string>, action: "draft" | "submit") {
  const fields: Partial<Record<Field, string[]>> = {};
  for (const x of c.exhibits) if (documents[x.id]) (fields[x.field] ??= []).push(documents[x.id]);
  return { amount: Math.round(d.amount * 100), summary: c.summary, ...fields, action };
}
