/** Scores the rule reader and the Workers AI reader on tests/messages.json. Uses your Cloudflare account's AI. */
import { readFileSync, writeFileSync } from "node:fs";
import { getPlatformProxy } from "wrangler";
import { readWithRules } from "../lib/engine/facts.ts";
import type { Fact, Message } from "../lib/engine/types.ts";
import { askModel } from "../lib/server/reader.ts";

const set = JSON.parse(readFileSync(new URL("../tests/messages.json", import.meta.url), "utf8")) as [string, string[]][];
const messages: Message[] = set.map(([text], i) => ({ id: `m${i}`, at: "", text }));
const { env, dispose } = await getPlatformProxy<Env>({ configPath: "scripts/ai-only.jsonc" });

function score(name: string, facts: Fact[]) {
  const got = new Set(facts.map((f) => `${f.messageId}:${f.says}`)), want = new Set(set.flatMap(([, says], i) => says.map((s) => `m${i}:${s}`)));
  const right = [...got].filter((k) => want.has(k)).length;
  const show = (k: string) => `${k.split(":")[1]} <- ${set[+k.slice(1).split(":")[0]][0]}`;
  console.log(`\n${name}: precision ${right}/${got.size}, recall ${right}/${want.size}`);
  console.log("  wrong:", [...got].filter((k) => !want.has(k)).map(show));
  console.log("  missed:", [...want].filter((k) => !got.has(k)).map(show));
  return { name, precision: right / got.size, recall: right / want.size };
}
const rules = readWithRules(messages);
// One message per call, as in a real case, eight at a time.
const model: Fact[] = [];
let failed = 0;
for (let i = 0; i < messages.length; i += 8) {
  const got = await Promise.all(messages.slice(i, i + 8).map((m) => askModel(env.AI, [m]).catch((e) => { failed++; console.error(m.text, String(e)); return []; })));
  model.push(...got.flat());
}
if (failed) { console.error(`${failed} calls failed, so nothing was saved.`); await dispose(); process.exit(1); }
const key = (f: Fact) => `${f.messageId}:${f.says}`;
const readers = [score("Rules only", rules), score("AI, with quotes checked", model), score("Both together", [...model, ...rules.filter((r) => !model.some((m) => key(m) === key(r)))])];
writeFileSync(new URL("../lib/data/reader.json", import.meta.url), JSON.stringify({ messages: set.length, readers }, null, 1) + "\n");
await dispose();
