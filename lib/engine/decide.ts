import { ECONOMICS, type Economics } from "./economics.ts";
import { PROOFS, REASONS, type Proof, type Reason, type Risk } from "./types.ts";

export interface Option {
  proofs: Proof[];
  /** What asking costs: the proof itself plus sales lost to friction. */
  cost: number;
  /** Expected chargeback loss that remains. */
  loss: number;
  /** Net rupees saved against asking for nothing. */
  saves: number;
}

export interface Decision extends Option {
  risk: Risk;
  chance: number;
  lossWithout: number;
  topReason: Reason;
  options: Option[];
}

/** Proofs do not stack: the bank is persuaded by the strongest one. */
export const bestWinRate = (reason: Reason, proofs: Proof[], e: Economics = ECONOMICS) =>
  Math.max(e.winWithout[reason], ...proofs.map((p) => e.winWith[p][reason]));

const askingCost = (amount: number, proofs: Proof[], e: Economics) =>
  proofs.reduce((sum, p) => sum + e.cost[p] + e.walkAway[p] * e.margin * amount, 0);

const trustedWinRate = (reason: Reason, proofs: Proof[], e: Economics) =>
  e.winWithout[reason] + (bestWinRate(reason, proofs, e) - e.winWithout[reason]) * e.trust;

function subsets<T>(items: T[]): T[][] {
  return Array.from({ length: 1 << items.length }, (_, mask) => items.filter((_, i) => mask & (1 << i)));
}

/** Picks the set of proofs that saves the most rupees, or none if nothing pays for itself. */
export function decide(
  amount: number,
  risk: Risk,
  available: readonly Proof[] = PROOFS,
  e: Economics = ECONOMICS,
): Decision {
  // A broken model must stop the line. Left alone, NaN compares false everywhere and the
  // engine would quietly answer "ask for nothing" on every order.
  if (!(amount > 0) || !REASONS.every((r) => risk[r] >= 0 && risk[r] <= 1)) {
    throw new Error("decide() needs a positive amount and risks between 0 and 1");
  }
  const lossWith = (proofs: Proof[]) =>
    REASONS.reduce((sum, r) => sum + risk[r] * (1 - trustedWinRate(r, proofs, e)) * (amount + e.disputeFee), 0);
  const lossWithout = lossWith([]);
  const options = subsets([...available])
    .map((proofs) => {
      const cost = askingCost(amount, proofs, e);
      const loss = lossWith(proofs);
      return { proofs, cost, loss, saves: lossWithout - loss - cost };
    })
    .sort((a, b) => b.saves - a.saves || a.proofs.length - b.proofs.length);
  const pick = options[0].saves > 0 ? options[0] : options.find((o) => o.proofs.length === 0)!;
  return {
    ...pick,
    risk,
    chance: 1 - REASONS.reduce((p, r) => p * (1 - risk[r]), 1),
    lossWithout,
    topReason: REASONS.reduce((top, r) => (risk[r] > risk[top] ? r : top)),
    options,
  };
}
