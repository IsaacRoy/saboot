import { featurise, type Model } from "../engine/risk.ts";
import { REASONS, type Reason } from "../engine/types.ts";
import type { SimOrder } from "./shop.ts";

/** Solves Ax = b by Gaussian elimination with pivoting. */
function solve(A: number[][], b: number[]) {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = c + 1; r < n; r++) {
      const f = M[r][c] / M[c][c];
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  const x = Array(n).fill(0);
  for (let r = n - 1; r >= 0; r--) x[r] = (M[r][n] - x.reduce((s, v, k) => (k > r ? s + M[r][k] * v : s), 0)) / M[r][r];
  return x;
}

/** Logistic regression by Newton's method with an L2 penalty. One model per kind of claim. */
export function train(orders: SimOrder[], l2 = 8): Model {
  const raw = orders.map(featurise);
  const d = raw[0].length, n = raw.length;
  const mean = Array.from({ length: d }, (_, j) => raw.reduce((s, x) => s + x[j], 0) / n);
  const scale = mean.map((m, j) => Math.sqrt(raw.reduce((s, x) => s + (x[j] - m) ** 2, 0) / n) || 1);
  const X = raw.map((x) => [1, ...x.map((v, j) => (v - mean[j]) / scale[j])]);
  const fit = (reason: Reason) => {
    const y = orders.map((o) => +(o.claimed === reason));
    let w = Array(d + 1).fill(0);
    w[0] = Math.log(Math.max(1, y.reduce((a, b) => a + b, 0)) / n);
    // Penalised log-likelihood. log(1 + e^z) is computed so that it cannot overflow.
    const fitness = (w: number[]) => {
      let s = 0;
      for (let i = 0; i < n; i++) {
        let z = 0;
        for (let j = 0; j <= d; j++) z += w[j] * X[i][j];
        s += y[i] * z - (z > 0 ? z + Math.log1p(Math.exp(-z)) : Math.log1p(Math.exp(z)));
      }
      return s - (l2 / 2) * w.slice(1).reduce((a, v) => a + v * v, 0);
    };
    let best = fitness(w);
    for (let it = 0; it < 40; it++) {
      const g = w.map((v, j) => (j ? -l2 * v : 0));
      const H = w.map((_, j) => w.map((_, k) => (j === k && j ? l2 : 0)));
      for (let i = 0; i < n; i++) {
        const x = X[i];
        let z = 0;
        for (let j = 0; j <= d; j++) z += w[j] * x[j];
        const p = 1 / (1 + Math.exp(-z)), q = p * (1 - p);
        for (let j = 0; j <= d; j++) {
          g[j] += (y[i] - p) * x[j];
          for (let k = 0; k <= j; k++) H[j][k] += q * x[j] * x[k];
        }
      }
      for (let j = 0; j <= d; j++) for (let k = j + 1; k <= d; k++) H[j][k] = H[k][j];
      const step = solve(H, g);
      // A full Newton step can overshoot when disputes are rare, and then the weights run off to
      // NaN. Halve the step until the fit actually improves.
      let size = 1, next = w, f = -Infinity;
      for (; size > 1e-6; size /= 2) {
        next = w.map((v, j) => v + size * step[j]);
        f = fitness(next);
        if (f >= best) break;
      }
      if (!(f >= best)) break;
      const gained = f - best;
      w = next;
      best = f;
      if (gained < 1e-9) break;
    }
    if (!w.every(Number.isFinite)) throw new Error(`Training failed for ${reason}: weights are not finite`);
    return w.map((v) => +v.toPrecision(7));
  };
  return {
    mean: mean.map((v) => +v.toPrecision(7)),
    scale: scale.map((v) => +v.toPrecision(7)),
    weights: Object.fromEntries(REASONS.map((r) => [r, fit(r)])) as Model["weights"],
  };
}
