import Link from "next/link";
import { Mark } from "@/components/shell";
import { decide } from "@/lib/engine/decide";
import { proofList } from "@/lib/engine/economics";
import { oneIn, rupees } from "@/lib/engine/format";
import { predict, reasonsFor } from "@/lib/engine/risk";
import type { Order } from "@/lib/engine/types";
import { model } from "@/lib/server/db";
import { currentShop } from "@/lib/server/session";

const EXAMPLE: Order = {
  id: "SB-58214", paymentId: "", customer: "", item: "Noise-cancelling headphones", category: "electronics", amount: 11990, method: "upi",
  courier: "Bharat Swift", courierLossRate: 0.052, city: "Patna", hardPincode: true, addressScore: 0.6, pastOrders: 1, pastDisputes: 0, shipsElsewhere: false, hour: 14,
};

export default async function Front() {
  const shop = await currentShop();
  const d = decide(EXAMPLE.amount, predict(EXAMPLE, model));
  return (
    <main className="front">
      <div className="say">
        <div className="brand"><Mark /> Saboot</div>
        <div>
          <h1>Win the chargeback before it’s filed.</h1>
          <p className="pitch">
            Shops lose chargebacks because nobody kept proof on the day the parcel left. Saboot checks each order before it ships and
            asks for the cheapest proof that would win, but only when it’s worth the money. It never blocks a customer.
          </p>
          <div className="row">
            {shop ? <Link className="btn main" href="/orders">Back to the shop</Link>
              : <form action="/api/start" method="post"><button className="btn main">Open the demo shop</button></form>}
            <Link className="link" href="/results">See the results</Link>
          </div>
        </div>
        <p className="small">The shop, its buyers and its orders are made up. “Saboot” (सबूत) is Hindi for proof.</p>
      </div>
      <div className="stage">
        <article className="slip">
          <div className="top"><div><h2>{EXAMPLE.item}</h2><p className="soft">To {EXAMPLE.city}, by {EXAMPLE.courier}</p></div><span className="amount">{rupees(EXAMPLE.amount)}</span></div>
          <section>
            <p className="soft">Before you ship, ask for</p>
            <p className="verdict">{proofList(d.proofs)}</p>
          </section>
          <section><ul className="points">{reasonsFor(EXAMPLE, d.topReason, model).map((w) => <li key={w}>{w}</li>)}</ul></section>
          <section>
            <dl className="sums">
              <div><dt>Chance of a chargeback</dt><dd>{oneIn(d.chance)}</dd></div>
              <div><dt>Asking costs</dt><dd>{rupees(d.cost)}</dd></div>
              <div className="total"><dt>Saves, after that cost</dt><dd>{rupees(d.saves)}</dd></div>
            </dl>
          </section>
        </article>
      </div>
    </main>
  );
}
