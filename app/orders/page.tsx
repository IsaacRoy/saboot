import type { Metadata } from "next";
import Link from "next/link";
import { env } from "cloudflare:workers";
import { OrderActions } from "@/components/order-actions";
import { Bar, mustHaveShop } from "@/components/shell";
import { PROOF_NAME, proofList, REASON_NAME } from "@/lib/engine/economics";
import { oneIn, rupees } from "@/lib/engine/format";
import { listOrders, type OrderView } from "@/lib/server/db";

export const metadata: Metadata = { title: "Orders" };

const names = (v: OrderView) => proofList(v.asked.length ? v.asked.map((a) => a.proof) : v.decision.proofs);
const groupOf = (v: OrderView) => (v.status === "shipped" ? "shipped" : v.decision.proofs.length || v.asked.length ? "ask" : "clear");
const GROUPS = { ask: "Needs proof", clear: "Ship as is", shipped: "Shipped" };

export default async function Orders({ searchParams }: { searchParams: Promise<{ o?: string; show?: string }> }) {
  const shop = await mustHaveShop();
  const { o, show } = await searchParams;
  const all = await listOrders(env.DB, shop.id);
  const picked = all.find((v) => v.order.id === o);
  const group = (show && show in GROUPS ? show : picked ? groupOf(picked) : "ask") as keyof typeof GROUPS;
  const rows = all.filter((v) => groupOf(v) === group).sort((a, b) => b.decision.saves - a.decision.saves || b.order.amount - a.order.amount);
  const current = picked ?? rows[0];
  const ask = all.filter((v) => groupOf(v) === "ask"), waiting = all.filter((v) => v.status === "waiting");
  const sum = (f: (v: OrderView) => number) => ask.reduce((s, v) => s + f(v), 0);

  return (
    <>
      <Bar at="/orders" shop={shop} />
      <main className={picked ? "split picked" : "split"}>
        <section className="side" aria-label="Orders">
          <h1>{waiting.length ? `${ask.length} of ${waiting.length} orders need proof before they ship` : "Nothing is waiting to ship"}</h1>
          {ask.length > 0 && <p className="lead">Asking costs about {rupees(sum((v) => v.decision.cost))} in all and should prevent {rupees(sum((v) => v.decision.lossWithout - v.decision.loss))} of lost chargebacks. Everything else can go.</p>}
          <nav className="filters" aria-label="Filter orders">
            {Object.entries(GROUPS).map(([k, name]) => <Link key={k} href={`/orders?show=${k}`} aria-current={k === group ? "true" : undefined}>{name} {all.filter((v) => groupOf(v) === k).length}</Link>)}
          </nav>
          <ul className="rows">
            {rows.map((v) => (
              <li key={v.order.id}>
                <Link href={`/orders?show=${group}&o=${v.order.id}`} aria-current={v === current ? "true" : undefined}>
                  <span><b>{v.order.item}</b><small>{v.order.customer}, {v.order.city}</small></span>
                  <span className={names(v) ? "ask" : "ask quiet"}>{v.asked.length ? (v.asked.every((a) => a.detail) ? "Proof collected" : `Asked: ${names(v).toLowerCase()}`) : names(v) || "Nothing"}</span>
                  <span className="num">{rupees(v.order.amount)}</span>
                </Link>
              </li>
            ))}
          </ul>
          {!rows.length && <p className="soft">No orders here.</p>}
        </section>
        <section className="stage" aria-label="Selected order">
          <div className="hold">{current && <Slip key={current.order.id} v={current} demo={shop.mode === "demo"} />}</div>
        </section>
      </main>
    </>
  );
}

function Slip({ v, demo }: { v: OrderView; demo: boolean }) {
  const { order, decision: d } = v;
  const others = d.options.filter((x) => x.proofs.join() !== d.proofs.join() && x.proofs.length === 1).slice(0, 3);
  return (
    <article className="slip">
      <div className="top">
        <div>
          <h2>{order.item}</h2>
          <p className="soft">{order.customer}, {order.city}. {order.id}</p>
          {v.status === "shipped" && <span className="stamp">{v.delivery.status === "delivered" ? "Delivered" : v.delivery.status === "lost" ? "Lost" : "Shipped"}</span>}
        </div>
        <span className="amount">{rupees(order.amount)}</span>
      </div>
      <section>
        <p className="soft">{v.asked.length ? "Asked for" : v.status === "shipped" ? "Shipped" : "Before you ship, ask for"}</p>
        <p className="verdict">{names(v) || (v.status === "shipped" ? "Without extra proof" : "Nothing. Ship it.")}</p>
        {v.status === "shipped" && <p className="soft">{v.delivery.note}</p>}
      </section>
      <OrderActions demo={demo} v={{ id: order.id, status: v.status, wants: d.proofs, asked: v.asked, buyer: v.buyerToken, courier: v.courierToken, delivered: v.delivery.status !== "pending" }} />
      {v.status === "waiting" && !v.asked.length && (
        <>
          <section className="stackup">
            <dl className="sums">
              <div><dt>Chance of a chargeback</dt><dd>{oneIn(d.chance)}</dd></div>
              <div><dt>Likely loss if you ask for nothing</dt><dd>{rupees(d.lossWithout)}</dd></div>
              {d.proofs.length > 0 && <>
                <div><dt>Likely loss with this proof</dt><dd>{rupees(d.loss)}</dd></div>
                <div><dt>Cost of asking</dt><dd>{rupees(d.cost)}</dd></div>
                <div className="total"><dt>Saves, after that cost</dt><dd>{rupees(d.saves)}</dd></div>
              </>}
            </dl>
            {!d.proofs.length && <p className="soft">Every proof would cost more than it is likely to save.</p>}
          </section>
          {v.why.length > 0 && <section className="stackup"><h3>Most likely claim: {REASON_NAME[d.topReason]}</h3><ul className="points">{v.why.map((w) => <li key={w}>{w}</li>)}</ul></section>}
          {others.length > 0 && <details><summary>Why not something else?</summary><dl className="sums">{others.map((x) => <div key={x.proofs[0]}><dt>{PROOF_NAME[x.proofs[0]]}</dt><dd>{x.saves >= 0 ? `saves ${rupees(x.saves)}` : `loses ${rupees(-x.saves)}`}</dd></div>)}</dl></details>}
        </>
      )}
    </article>
  );
}
