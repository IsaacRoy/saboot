/** A hash-chained log. Each entry's hash covers its content and the hash before it. */
export interface Entry {
  n: number;
  at: string;
  who: string;
  did: string;
  data: Record<string, unknown>;
  prev: string;
  hash: string;
}

export async function sha256(text: string | ArrayBuffer) {
  const bytes = typeof text === "string" ? new TextEncoder().encode(text) : text;
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export const START = "start";
const payload = (e: Omit<Entry, "hash">) => JSON.stringify([e.n, e.at, e.who, e.did, e.data, e.prev]);

export async function link(last: Pick<Entry, "n" | "hash"> | undefined, who: string, did: string, data: Entry["data"], at = new Date().toISOString()): Promise<Entry> {
  const entry = { n: (last?.n ?? 0) + 1, at, who, did, data, prev: last?.hash ?? START };
  return { ...entry, hash: await sha256(payload(entry)) };
}

/** Returns the number of the first entry that does not check out, or 0 if the whole log is sound. */
export async function firstBroken(entries: Entry[]) {
  let prev = START;
  for (const [i, e] of entries.entries()) {
    if (e.n !== i + 1 || e.prev !== prev || e.hash !== (await sha256(payload(e)))) return i + 1;
    prev = e.hash;
  }
  return 0;
}
