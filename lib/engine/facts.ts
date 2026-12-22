import type { Fact, Message, Says } from "./types.ts";

/**
 * Reads customer messages (English, Hindi in Latin script, or a mix) with plain rules.
 * Runs on every message and is the fallback whenever the language model is unavailable.
 */
export const NEGATED = /\b(not|never|no|n't|nahi|nahin|nhi|nai|mat|didn'?t|hasn'?t|haven'?t|isn'?t|wasn'?t|won'?t|kab|when|where|if|agar|yet|abhi tak|still waiting)\b/i;

const RULES: [Says, RegExp][] = [
  ["faulty", /\b(broken|damaged|defective|torn|cracked|tut[aio]|toot[aio]|kharab|fat[aio]|phat[aio]|wrong (item|size|colou?r|product)|galat|not working|stopped working|fake|nakli|missing (part|piece|item)|leak(ed|ing))\b/i],
  ["recognises", /\b(i (placed|made|did) (this|the) (order|payment)|yes,? (this is )?my order|confirm(ed)? (my|the) order|maine (hi )?(order|payment) kiya|mera (hi )?order hai|my (son|wife|husband|brother|daughter|mother|father|sister) (ordered|placed))\b/i],
  ["received", /\b(received (it|the|my)|got (it|the|my) (parcel|order|package|item)|got it|mil ga(ya|yi|ya hai)|mil gya|aa ga(ya|yi)|aa gya|has arrived|it arrived|was delivered|delivered (today|yesterday)|wearing it|using it)\b/i],
];

export function readWithRules(messages: Message[]): Fact[] {
  return messages.flatMap((m) => {
    for (const part of m.text.split(/(?<=[.!?\n])\s+|\s*,?\s+(?=(?:but|par|lekin|magar)\b)/i)) {
      for (const [says, pattern] of RULES) {
        if (pattern.test(part) && (says === "faulty" || !NEGATED.test(part))) return [{ messageId: m.id, says, quote: part.trim() }];
      }
    }
    return [];
  });
}

/**
 * The gate for anything a model claims. A fact survives only if its quote appears word for word
 * in a real message, and an "it arrived" or "I ordered this" claim is dropped when the quote
 * itself contains a negation. The model can miss things; it cannot invent evidence.
 */
export function verifyFacts(messages: Message[], claimed: unknown): Fact[] {
  if (!Array.isArray(claimed)) return [];
  const seen = new Set<string>();
  return claimed.filter((f): f is Fact => {
    if (!f || typeof f !== "object") return false;
    const { messageId, says, quote } = f as Record<string, unknown>;
    const source = messages.find((m) => m.id === messageId);
    const ok =
      !!source && typeof quote === "string" && quote.trim().length > 2 && source.text.includes(quote) &&
      (says === "faulty" || ((says === "received" || says === "recognises") && !NEGATED.test(quote)));
    const key = `${messageId}:${says}`;
    if (!ok || seen.has(key)) return false;
    seen.add(key);
    return true;
  }).map(({ messageId, says, quote }) => ({ messageId, says, quote: quote.trim() }));
}
