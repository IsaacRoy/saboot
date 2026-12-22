import type { Proof, Reason } from "./types.ts";

export interface Economics {
  /** How far we believe our own win-rate guesses. 0.5 = assume proof helps half as much as stated. */
  trust: number;
  disputeFee: number;
  margin: number;
  cost: Record<Proof, number>;
  /** Share of good customers who abandon the order because we asked. */
  walkAway: Record<Proof, number>;
  winWithout: Record<Reason, number>;
  winWith: Record<Proof, Record<Reason, number>>;
}

/**
 * Starting assumptions, not measurements. A shop replaces these with its own numbers once
 * it has closed enough disputes. docs/EVALUATION.md shows how wrong they can be before
 * Saboot loses money.
 */
export const ECONOMICS: Economics = {
  trust: 0.5,
  disputeFee: 500,
  margin: 0.25,
  cost: { confirm: 1, video: 6, otp: 5, openbox: 45 },
  walkAway: { confirm: 0.004, video: 0, otp: 0.004, openbox: 0.008 },
  winWithout: { not_received: 0.2, not_as_described: 0.18, unauthorised: 0.15 },
  winWith: {
    confirm: { not_received: 0.22, not_as_described: 0.18, unauthorised: 0.58 },
    video: { not_received: 0.26, not_as_described: 0.48, unauthorised: 0.15 },
    otp: { not_received: 0.74, not_as_described: 0.18, unauthorised: 0.32 },
    openbox: { not_received: 0.72, not_as_described: 0.68, unauthorised: 0.28 },
  },
};

export const PROOF_NAME: Record<Proof, string> = {
  confirm: "Buyer confirmation",
  video: "Packing video",
  otp: "Code at the door",
  openbox: "Open-box check",
};
/** "Packing video and code at the door" */
export const proofList = (proofs: readonly Proof[]) => proofs.map((p, i) => (i ? PROOF_NAME[p].toLowerCase() : PROOF_NAME[p])).join(" and ");

export const PROOF_ACTION: Record<Proof, string> = {
  confirm: "Buyer taps “yes, I ordered this” on a link",
  video: "Packer films the box; we keep its fingerprint",
  otp: "Courier enters the buyer's code to hand over",
  openbox: "Buyer opens the box, then gives the code",
};

export const REASON_NAME: Record<Reason, string> = {
  not_received: "“It never came”",
  not_as_described: "“It was wrong or faulty”",
  unauthorised: "“I didn't pay for this”",
};
