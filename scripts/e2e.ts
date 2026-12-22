/**
 * Walks the whole product over HTTP, the way a judge would: open a shop, collect proof, get disputed, reply.
 *   node scripts/e2e.ts http://localhost:5199
 * With .dev.vars present and a local address, it also tests signed Razorpay webhooks.
 */
import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { firstBroken } from "../lib/engine/chain.ts";

const base = (process.argv[2] ?? "http://localhost:5199").replace(/\/$/, "");
const local = /localhost|127\.0\.0\.1/.test(base);
let passed = 0;
const ok = (name: string) => { passed++; console.log(`  ok  ${name}`); };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function openShop() {
  const res = await fetch(`${base}/api/start`, { method: "POST", redirect: "manual", headers: { origin: base } });
  assert.equal(res.status, 303, `start: ${res.status} ${await res.text()}`);
  const setCookie = res.headers.get("set-cookie")!, cookie = setCookie.split(";")[0];
  assert.match(setCookie, /HttpOnly/);
  const page = async (path: string) => { const r = await fetch(base + path, { headers: { cookie } }); return { status: r.status, html: (await r.text()).replaceAll("<!-- -->", "") }; };
  const post = async (path: string, body: object = {}, headers: Record<string, string> = {}) => {
    const r = await fetch(base + path, { method: "POST", headers: { cookie, origin: base, "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
    const text = await r.text();
    return { status: r.status, body: (text.startsWith("{") ? JSON.parse(text) : { error: text }) as Record<string, string> };
  };
  const get = async (path: string) => { const r = await fetch(base + path, { headers: { cookie } }); return { status: r.status, type: r.headers.get("content-type"), text: await r.text() }; };
  return { page, post, get };
}
const packetOf = (html: string) => /\\?"packet\\?":\s*\\?"([0-9a-f]{64})/.exec(html)?.[1] ?? assert.fail("no packet id on the page");

const a = await openShop();
ok("opens a private demo shop");
for (const [path, text] of [["/orders", "need proof before they ship"], ["/disputes", "worth fighting"], ["/record", "sealed so that edits show"], ["/results", "it had never seen"], ["/connect", "Connect a Razorpay test account"], ["/", "before it’s filed"]]) {
  const { status, html } = await a.page(path);
  assert.equal(status, 200, path);
  assert.ok(html.includes(text), `${path} should say "${text}"`);
}
// "no-referrer" once broke the start button in real browsers, which this script alone could not notice.
assert.equal((await fetch(base)).headers.get("referrer-policy"), "same-origin");
ok("every page loads");

const orders = (await a.page("/orders?show=ask")).html;
const ids = [...new Set([...orders.matchAll(/SB-61\d{3}/g)].map((m) => m[0]))];
let door = "", buyer = "", courier = "";
for (const id of ids) {
  const slip = (await a.page(`/orders?o=${id}`)).html;
  if (!slip.includes("Before you ship, ask for") || !/class="verdict">[^<]*code at the door/i.test(slip)) continue;
  door = id;
  break;
}
assert.ok(door, "expected at least one order that needs a code at the door");
assert.equal((await a.post(`/api/orders/${door}/ask`)).status, 200);
const links = (await a.page(`/orders?o=${door}`)).html;
buyer = /\/p\/([0-9a-f]{48})/.exec(links)?.[1] ?? assert.fail("no buyer link");
courier = /\/d\/([0-9a-f]{48})/.exec(links)?.[1] ?? assert.fail("no courier link");
ok("asks for proof and makes private links");

const code = /class="code">(\d{6})</.exec((await a.page(`/p/${buyer}`)).html)?.[1] ?? assert.fail("buyer page has no code");
assert.ok(!(await a.page(`/d/${courier}`)).html.includes(code), "the courier page must never contain the code");
ok("the buyer sees the code, the courier does not");

const hand = (c: string) => a.post(`/api/courier/${courier}`, { code: c, opened: false });
assert.equal((await hand(code)).status, 409);
assert.equal((await a.post(`/api/orders/${door}/ship`)).status, 200);
assert.equal((await hand(code === "000000" ? "111111" : "000000")).status, 422);
assert.equal((await hand(code)).status, 200);
ok("refuses early and wrong codes, accepts the right one");

const dis = await a.post(`/api/orders/${door}/dispute`, { reason: "not_received" });
assert.equal(dis.status, 200, JSON.stringify(dis.body));
let ready = false;
const t0 = Date.now();
while (!ready && Date.now() - t0 < 40_000) { await sleep(500); ready = JSON.parse((await a.get(`/api/disputes/${dis.body.dispute}/status`)).text).status === "ready"; }
assert.ok(ready, "the queue never built the case");
ok(`the queue builds the case (${((Date.now() - t0) / 1000).toFixed(1)} s)`);

const api = `/api/disputes/${dis.body.dispute}`;
let slip = (await a.page(`/disputes?d=${dis.body.dispute}`)).html;
assert.ok(slip.includes("Contest this") && slip.includes("Code entered at the door"));
ok("the code from the door becomes an exhibit");

assert.equal((await a.post(`${api}/message`, { text: "haan parcel mil gaya, thanks" })).status, 200);
slip = (await a.page(`/disputes?d=${dis.body.dispute}`)).html;
assert.ok(slip.includes("Customer says it arrived"), "a message saying it arrived should become an exhibit");
ok(`reads a Hinglish message (${slip.includes("Read by AI") ? "AI" : "rules"})`);

const pdf = await a.get(`${api}/evidence.pdf`);
assert.equal(pdf.type, "application/pdf");
assert.ok(pdf.text.startsWith("%PDF"));
ok("makes the evidence PDF");

assert.ok(!/Send to bank/.test(slip), "nothing can be sent before a draft exists");
assert.equal((await a.post(`${api}/draft`)).status, 200);
slip = (await a.page(`/disputes?d=${dis.body.dispute}`)).html;
assert.equal((await a.post(`${api}/approve`, { name: "", packet: packetOf(slip) })).status, 400);
assert.equal((await a.post(`${api}/approve`, { name: "Asha", packet: "0".repeat(64) })).status, 409);
const twice = await Promise.all([1, 2].map(() => a.post(`${api}/approve`, { name: "Asha", packet: packetOf(slip) })));
assert.deepEqual(twice.map((r) => r.status).sort(), [200, 409]);
ok("needs a draft, a name and the exact case; a double click sends once");

const { entries } = JSON.parse((await a.get("/api/ledger")).text);
assert.ok(entries.length > 10);
assert.equal(await firstBroken(entries), 0);
entries[2].data.amount = 1;
assert.equal(await firstBroken(entries), 3);
ok(`the record holds ${entries.length} entries and catches a fake`);

const b = await openShop();
assert.equal((await b.get(`${api}/evidence.pdf`)).status, 404);
assert.equal((await b.post(`${api}/approve`, { name: "Eve", packet: packetOf(slip) })).status, 404);
assert.equal((await fetch(`${base}/api/ledger`)).status, 401);
assert.equal((await a.post(`/api/orders/${door}/ship`, {}, { origin: "https://evil.example" })).status, 403);
ok("one shop cannot see or touch another");

const lock = ids.find((i) => i !== door)!;
const other = /class="verdict">/.test((await b.page(`/orders?o=${lock}`)).html);
assert.ok(other);
await b.post(`/api/orders/${door}/ask`);
await b.post(`/api/orders/${door}/ship`);
const bl = (await b.page(`/orders?o=${door}`)).html, bc = /\/d\/([0-9a-f]{48})/.exec(bl)![1], bp = /\/p\/([0-9a-f]{48})/.exec(bl)![1];
const real = /class="code">(\d{6})</.exec((await b.page(`/p/${bp}`)).html)![1], wrong = real === "000000" ? "111111" : "000000";
const guesses = await Promise.all(Array.from({ length: 8 }, () => b.post(`/api/courier/${bc}`, { code: wrong })));
assert.equal(guesses.filter((g) => g.status === 422).length, 5);
assert.equal((await b.post(`/api/courier/${bc}`, { code: real })).status, 429);
ok("five wrong codes lock the door, even all at once");

const decided = await fetch(`${base}/api/v1/decide`, { method: "POST", body: JSON.stringify({ amount: 11990, category: "electronics", courierLossRate: 0.052, hardPincode: true }) });
assert.equal(decided.status, 200);
assert.ok(((await decided.json()) as { ask: string[] }).ask.length);
assert.equal((await fetch(`${base}/api/v1/decide`, { method: "POST", body: JSON.stringify({ amount: "lots" }) })).status, 400);
ok("the public decision API answers and rejects nonsense");

if (local && existsSync(".dev.vars")) {
  const vars = Object.fromEntries(readFileSync(".dev.vars", "utf8").trim().split("\n").map((l) => l.split(/=(.*)/s).slice(0, 2)));
  const pay = `pay_${randomUUID().slice(0, 8)}`, disp = `disp_${randomUUID().slice(0, 8)}`;
  const send = (event: string, extra: object = {}, secret = vars.RAZORPAY_WEBHOOK_SECRET, id = randomUUID()) => {
    const raw = JSON.stringify({ event, payload: { dispute: { entity: { id: disp, payment_id: pay, amount: 560000, status: "open", reason_code: "goods_or_services_not_received", respond_by: Math.floor(Date.now() / 1000) + 5 * 86400, ...extra } } } });
    return fetch(`${base}/api/webhooks/razorpay`, { method: "POST", body: raw, headers: { "x-razorpay-event-id": id, "x-razorpay-signature": createHmac("sha256", secret).update(raw).digest("hex") } });
  };
  assert.equal((await send("payment.dispute.created", {}, "wrong")).status, 401);
  // Results can arrive before the "created" alert, and any alert can arrive twice.
  assert.equal((await send("payment.dispute.won", { status: "won" })).status, 200);
  await sleep(2500);
  const id = randomUUID();
  for (let i = 0; i < 2; i++) assert.equal((await send("payment.dispute.created", {}, vars.RAZORPAY_WEBHOOK_SECRET, id)).status, 200);
  await sleep(3000);
  const login = await fetch(`${base}/api/connect`, { method: "POST", headers: { origin: base }, body: JSON.stringify({ code: vars.SHOP_ACCESS_CODE }) });
  assert.equal(login.status, 200, await login.clone().text());
  const cookie = login.headers.get("set-cookie")!.split(";")[0];
  const { entries: log } = (await (await fetch(`${base}/api/ledger`, { headers: { cookie } })).json()) as { entries: { did: string; data: { dispute?: string } }[] };
  const mine = log.filter((e) => e.data.dispute === disp).map((e) => e.did);
  assert.equal(mine.filter((d) => d === "Opened a dispute").length, 1);
  assert.ok(mine.includes("Decided: won"));
  assert.ok(!mine.some((d) => d.startsWith("Advised")), "a finished dispute must not be reopened by a late alert");
  ok("signed webhooks: bad signature refused, duplicates and wrong order handled");
}
console.log(`\n${passed} checks passed on ${base}`);
