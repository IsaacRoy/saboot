import type { contestBody } from "../engine/case.ts";
import type { Reason } from "../engine/types.ts";
import { Problem } from "./http.ts";

export interface RazorpayDispute {
  id: string; payment_id: string; amount: number; respond_by: number; status: string;
  reason_code?: string; reason_description?: string;
}

/** "off" when there are no keys. Live keys are refused: this build is for Razorpay's Test Mode only. */
export function razorpayState(env: Env): "off" | "test" | "refused" {
  if (!env.RAZORPAY_KEY_ID || !env.RAZORPAY_KEY_SECRET) return "off";
  return env.RAZORPAY_KEY_ID.startsWith("rzp_test_") ? "test" : "refused";
}

/** No clear answer: a timeout, a dropped connection or a 5xx. The request may or may not have gone through. */
export class Unsure extends Error {}

async function call<T>(env: Env, method: string, path: string, payload?: object | FormData): Promise<T> {
  const state = razorpayState(env);
  if (state !== "test") throw new Problem(state === "off" ? "Razorpay is not connected." : "Saboot only accepts Razorpay test keys.", 503);
  const form = payload instanceof FormData;
  let res: Response;
  try {
    res = await fetch(`https://api.razorpay.com/v1${path}`, {
      method,
      headers: {
        authorization: `Basic ${btoa(`${env.RAZORPAY_KEY_ID}:${env.RAZORPAY_KEY_SECRET}`)}`,
        ...(payload && !form ? { "content-type": "application/json" } : {}),
      },
      body: payload ? (form ? payload : JSON.stringify(payload)) : undefined,
      signal: AbortSignal.timeout(15_000),
    });
  } catch (e) {
    throw new Unsure(`Razorpay did not answer: ${e}`);
  }
  if (res.status >= 500) throw new Unsure(`Razorpay answered ${res.status}`);
  const out = (await res.json().catch(() => ({}))) as { error?: { description?: string } };
  if (!res.ok) throw new Problem(`Razorpay said: ${out.error?.description ?? `error ${res.status}`}`, 502);
  return out as T;
}

export const razorpay = {
  list: (env: Env, skip: number) => call<{ items: RazorpayDispute[]; has_more?: boolean }>(env, "GET", `/disputes?count=100&skip=${skip}`),
  contest: (env: Env, id: string, b: ReturnType<typeof contestBody>) => call<RazorpayDispute>(env, "PATCH", `/disputes/${encodeURIComponent(id)}/contest`, b),
  accept: (env: Env, id: string) => call<RazorpayDispute>(env, "POST", `/disputes/${encodeURIComponent(id)}/accept`),
  async upload(env: Env, name: string, pdf: Uint8Array<ArrayBuffer>) {
    const form = new FormData();
    form.set("purpose", "dispute_evidence");
    form.set("file", new File([pdf], name, { type: "application/pdf" }));
    return (await call<{ id: string }>(env, "POST", "/documents", form)).id;
  },
};

/** X-Razorpay-Signature is the hex HMAC-SHA256 of the raw request body. crypto.subtle.verify is constant-time. */
export async function signedByRazorpay(raw: string, signature: string, secret: string) {
  if (!/^[0-9a-f]{64}$/i.test(signature)) return false;
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  return crypto.subtle.verify("HMAC", key, Uint8Array.from(signature.match(/../g)!, (h) => parseInt(h, 16)), enc.encode(raw));
}

/** Maps a bank's reason to one we know how to answer. Unknown reasons return null and go to a person. */
export function reasonFrom(code = "", description = ""): Reason | null {
  const s = `${code} ${description}`.toLowerCase().replace(/[_-]+/g, " ");
  if (/not received|non receipt|not delivered|not provided|partially received/.test(s)) return "not_received";
  if (/not as described|defective|damaged|quality|counterfeit|mismatch/.test(s)) return "not_as_described";
  if (/fraud|unauthori[sz]ed|no authori[sz]ation|not recogni[sz]e|unrecogni[sz]ed|did not participate/.test(s)) return "unauthorised";
  return null;
}
