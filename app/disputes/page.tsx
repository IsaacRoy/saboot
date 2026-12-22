import type { Metadata } from "next";
import Link from "next/link";
import { env } from "cloudflare:workers";
import { AddMessage, Approve, Reading } from "@/components/dispute-actions";
import { Act } from "@/components/act";
import { Bar, mustHaveShop } from "@/components/shell";
import { claimText, contestBody } from "@/lib/engine/case";
import { percent, rupees, shortDate } from "@/lib/engine/format";
import type { Message } from "@/lib/engine/types";
import { isReason, toDispute, type Built, type DisputeRow } from "@/lib/server/db";
import { packetId } from "@/lib/server/disputes";

export const metadata: Metadata = { title: "Disputes" };

type Row = DisputeRow & { item: string | null; customer: string | null };
const TITLE = { contest: "Contest this", refund: "Refund this customer", accept: "Let this one go" };
const SHORT = { contest: "Contest", refund: "Refund", accept: "Let go" };
const STATE: Partial<Record<DisputeRow["status"], string>> = {
  drafted: "Draft saved", sending: "Checking", sent: "Sent to bank", refunded: "Refunded", accepted: "Closed", won: "Won", lost: "Lost", closed: "Closed",
};

export default async function Disputes({ searchParams }: { searchParams: Promise<{ d?: string }> }) {
  const shop = await mustHaveShop();
  const { d } = await searchParams;
  const { results: all } = await env.DB.prepare(
    `SELECT d.*, o.details->>'item' AS item, o.details->>'customer' AS customer FROM disputes d
     LEFT JOIN orders o ON o.shop_id = d.shop_id AND o.id = d.order_id WHERE d.shop_id = ? ORDER BY d.created_at DESC, d.amount_paise DESC LIMIT 200`,
  ).bind(shop.id).all<Row>();
  const built = (r: Row) => (r.built ? (JSON.parse(r.built) as Built) : null);
  const picked = all.find((r) => r.id === d);
  const current = picked ?? (d ? undefined : all[0]);
  const live = all.filter((r) => ["open", "drafted"].includes(r.status));
  const fight = live.filter((r) => built(r)?.verdict === "contest");
  const right = live.filter((r) => built(r)?.verdict === "refund").length;
  const messages = current?.order_id
    ? (await env.DB.prepare("SELECT id, at, text FROM messages WHERE shop_id = ? AND order_id = ? ORDER BY rowid").bind(shop.id, current.order_id).all<Message>()).results : [];

  return (
    <>
      <Bar at="/disputes" shop={shop} />
      <main className={d ? "split picked" : "split"}>
        <section className="side" aria-label="Disputes">
          <h1>{live.length ? `${fight.length} worth fighting${right ? `, ${right} where the customer is right` : ""}` : "No open disputes"}</h1>
          {fight.length > 0 && <p className="lead">{rupees(fight.reduce((s, r) => s + r.amount_paise / 100, 0))} can be defended with proof already on file. Nothing goes to the bank until a person approves it.</p>}
          <ul className="rows" style={{ marginTop: 24 }}>
            {all.map((r) => {
              const c = built(r);
              return (
                <li key={r.id}>
                  <Link href={`/disputes?d=${r.id}`} aria-current={r === current ? "true" : undefined}>
                    <span><b>{r.item ?? r.payment_id}</b><small>{r.customer ?? "No matching order"}{live.includes(r) ? `, reply by ${shortDate(r.respond_by)}` : ""}</small></span>
                    <span className={STATE[r.status] ? "ask quiet" : "ask"}>{STATE[r.status] ?? (c ? SHORT[c.verdict] : "Needs a person")}</span>
                    <span className="num">{rupees(r.amount_paise / 100)}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
        <section className="stage" aria-label="Selected dispute">
          <div className="hold">
            {current && (built(current) || current.order_id === null || !isReason(current.reason))
              ? <Slip key={current.id + current.updated_at} r={current} c={built(current)} messages={messages} demo={shop.mode === "demo"} packet={await packetId(current)} />
              : d || current ? <Reading id={d ?? current!.id} /> : null}
          </div>
        </section>
      </main>
    </>
  );
}

function Slip({ r, c, messages, demo, packet }: { r: Row; c: Built | null; messages: Message[]; demo: boolean; packet: string }) {
  const api = `/api/disputes/${r.id}`, amount = r.amount_paise / 100, open = ["open", "drafted"].includes(r.status);
  if (!c) {
    return (
      <article className="slip pink">
        <div className="top"><h2>This one needs a person</h2><span className="amount">{rupees(amount)}</span></div>
        <section><p>{r.order_id ? `The bank gave a reason Saboot does not know: “${r.reason}”.` : `No order matches payment ${r.payment_id}. Send the order in and the case builds itself.`} Reply in the Razorpay dashboard by {shortDate(r.respond_by)}.</p></section>
      </article>
    );
  }
  const fights = c.verdict === "contest";
  return (
    <article className="slip pink">
      <div className="top">
        <div>
          <p className="soft">{r.customer} {isReason(r.reason) && claimText(r.reason)}</p>
          <h2 className="verdict">{TITLE[c.verdict]}</h2>
          {STATE[r.status] && <span className={r.status === "lost" ? "stamp red" : "stamp"}>{STATE[r.status]}</span>}
        </div>
        <span className="amount">{rupees(amount)}</span>
      </div>
      <p style={{ marginTop: 10 }}>{c.why}</p>

      {fights && (
        <>
          <section className="stackup">
            <h3>The proof</h3>
            <ol className="exhibits">{c.exhibits.map((x) => <li key={x.id}><b>{x.id}</b><span><strong>{x.title}</strong>{x.detail}</span></li>)}</ol>
          </section>
          <section className="stackup">
            <dl className="sums"><div><dt>Chance of winning, by our starting guess</dt><dd>{percent(c.chance)}</dd></div></dl>
            {c.gaps.length > 0 && <><h3>Where the bank may push back</h3><ul className="points">{c.gaps.map((g) => <li key={g}>{g}</li>)}</ul></>}
          </section>
          <details><summary>Read the reply</summary><p>{c.summary}</p><p><a href={`${api}/evidence.pdf`} target="_blank" rel="noreferrer">Open the evidence pack (PDF)</a></p></details>
        </>
      )}
      {!fights && c.verdict === "accept" && c.gaps.length > 0 && <section><ul className="points">{c.gaps.map((g) => <li key={g}>{g}</li>)}</ul></section>}

      {open && (
        <section className="stackup">
          {fights && r.status === "open" && <><Act main path={`${api}/draft`}>Save draft</Act><p className="small">Drafts are never sent on their own.</p></>}
          {(!fights || r.status === "drafted") && <Approve api={api} packet={packet} label={fights ? "Send to bank" : c.verdict === "refund" ? `Refund ${rupees(amount)}` : "Accept the loss"} />}
          {demo && <p className="small">In the demo, nothing leaves Saboot.</p>}
        </section>
      )}
      {r.approved_by && !open && <section><p className="small">Approved by {r.approved_by}.{demo && " This is the demo, so nothing was really sent."}</p></section>}

      <section className="stackup">
        <h3>What the customer wrote</h3>
        {messages.length ? messages.map((m) => <blockquote key={m.id}>{m.text}<cite>{m.at}</cite></blockquote>) : <p className="soft">Nothing yet.</p>}
        {messages.length > 0 && <p className="small">{c.readBy === "model" ? "Read by AI. Only word-for-word quotes count as proof." : "Read by fixed rules. Only word-for-word quotes count as proof."}</p>}
        {open && <AddMessage api={api} />}
      </section>
      {fights && <details><summary>See what Razorpay receives</summary><pre>{`PATCH /v1/disputes/${r.id}/contest\n${JSON.stringify(contestBody(toDispute(r), c, c.documents ?? Object.fromEntries(c.exhibits.map((x) => [x.id, `doc_${x.id}`])), r.status === "open" ? "draft" : "submit"), null, 2)}`}</pre></details>}
    </article>
  );
}
