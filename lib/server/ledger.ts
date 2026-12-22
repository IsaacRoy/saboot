import { DurableObject } from "cloudflare:workers";
import { link, type Entry } from "../engine/chain.ts";

type Row = { n: number; at: string; who: string; did: string; data: string; prev: string; hash: string };

/**
 * One instance per shop. A hash chain breaks if two writers extend it at once, so every entry
 * goes through this single object, one at a time.
 */
export class Ledger extends DurableObject<Env> {
  private tail: Promise<unknown> = Promise.resolve();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.storage.sql.exec(
      "CREATE TABLE IF NOT EXISTS entries (n INTEGER PRIMARY KEY, at TEXT NOT NULL, who TEXT NOT NULL, did TEXT NOT NULL, data TEXT NOT NULL, prev TEXT NOT NULL, hash TEXT NOT NULL)",
    );
  }

  /** Hashing is async, and other calls can run during an await, so appends queue behind each other. */
  append(who: string, did: string, data: Record<string, string | number> = {}): Promise<Entry> {
    const next = this.tail.then(async () => {
      const last = this.ctx.storage.sql.exec<Row>("SELECT * FROM entries ORDER BY n DESC LIMIT 1").toArray()[0];
      const e = await link(last, who, did, data);
      this.ctx.storage.sql.exec("INSERT INTO entries VALUES (?, ?, ?, ?, ?, ?, ?)", e.n, e.at, e.who, e.did, JSON.stringify(e.data), e.prev, e.hash);
      return e;
    });
    this.tail = next.catch(() => {});
    return next;
  }

  list(limit = 500): Entry[] {
    return this.ctx.storage.sql
      .exec<Row>("SELECT * FROM entries ORDER BY n LIMIT ?", limit)
      .toArray()
      .map((r) => ({ ...r, data: JSON.parse(r.data) }));
  }

  head(): string {
    return this.ctx.storage.sql.exec<Row>("SELECT * FROM entries ORDER BY n DESC LIMIT 1").toArray()[0]?.hash ?? "";
  }

  async erase() {
    await this.ctx.storage.deleteAll();
  }
}

export const ledgerFor = (env: Env, shopId: string) => env.LEDGER.get(env.LEDGER.idFromName(shopId));
