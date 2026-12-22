import type { Metadata } from "next";
import { Curve } from "@/components/curve";
import { Bar } from "@/components/shell";
import { count, percent, rupees } from "@/lib/engine/format";
import data from "@/lib/data/results.json";
import readings from "@/lib/data/reader.json";
import { currentShop } from "@/lib/server/session";

export const metadata: Metadata = { title: "Results" };

export default async function Results() {
  const top = Math.max(...data.policies.map((p) => p.cost));
  const ahead = data.shops.filter((s) => s.saboot > s.otp).length, saving = data.shops.filter((s) => s.saboot > 0).length;
  return (
    <>
      <Bar at="/results" shop={await currentShop()} />
      <main className="page">
        <h1>{rupees(data.saved)} saved on {count(data.orders)} orders it had never seen</h1>
        <p className="soft" style={{ marginTop: 10, maxWidth: "66ch" }}>
          Measured on a simulated shop, not a real one. The model learned from {count(data.trainedOn)} earlier orders, then was tested on these. Resampling the test orders puts the saving between {rupees(data.savedRange[0])} and {rupees(data.savedRange[1])}, nine times in ten.
        </p>
        <dl className="figures">
          <div><dt>Precision</dt><dd>{percent(data.precision, 1)}</dd><dd className="note">of asks met a real chargeback</dd></div>
          <div><dt>Recall</dt><dd>{percent(data.recall)}</dd><dd className="note">of chargebacks had been asked about</dd></div>
          <div><dt>Recall, by value</dt><dd>{percent(data.moneyRecall)}</dd><dd className="note">of the disputed rupees</dd></div>
          <div><dt>False-positive cost</dt><dd>{rupees(data.falseAlarmCost)}</dd><dd className="note">for each needless ask</dd></div>
        </dl>
        <p style={{ maxWidth: "66ch" }}>
          About {Math.round((1 - data.precision) * 100)} in 100 asks turn out to be needless, and that is fine. A needless ask costs {rupees(data.falseAlarmCost)}. Refusing the same order would throw away {rupees(data.blockedGoodOrderCost)} of profit, which is why Saboot asks and never blocks.
        </p>

        <section className="chart">
          <h2>What each approach costs the shop</h2>
          <p>Lost chargebacks plus the cost of asking, over the same {count(data.orders)} orders. Shorter is better.</p>
          <ul className="hbars">
            {[...data.policies].sort((a, b) => a.cost - b.cost).map((p) => (
              <li key={p.id} className={p.id === "saboot" ? "me" : undefined}><span>{p.name}</span><span className="track"><i style={{ width: `${(p.cost / top) * 80}%` }} />{rupees(p.cost)}</span></li>
            ))}
          </ul>
          <p className="small" style={{ marginTop: 12 }}>“Refuse the riskiest” uses the best cut-off for it, picked with hindsight. It still does worse than doing nothing.</p>
        </section>

        <section className="chart">
          <h2>When it stops being worth it</h2>
          <p>How much proof helps is our assumption. If it helps less than {percent(data.breakEven)} as much as we assumed, Saboot loses money.</p>
          <Curve points={data.curve} breakEven={data.breakEven} />
          <details style={{ marginTop: 14 }}><summary>See the numbers</summary><div className="scroll"><table><thead><tr><th>Proof helps, against our guess</th><th>Saved</th></tr></thead><tbody>{data.curve.map((c) => <tr key={c.reality}><td>{percent(c.reality)}</td><td>{rupees(c.saved)}</td></tr>)}</tbody></table></div></details>
        </section>

        <section className="chart">
          <h2>Twenty other shops</h2>
          <p>Same model, no retraining, different prices, dispute rates and card use. It saved money in {saving} of 20, and beat “a code on every order” in {ahead} of 20. Where chargebacks are common, a code on everything can win.</p>
          <details><summary>See all twenty</summary><div className="scroll"><table>
            <thead><tr><th>Shop</th><th>Orders disputed</th><th>Price level</th><th>Paid by card</th><th>Saboot saves</th><th>Code on all saves</th></tr></thead>
            <tbody>{data.shops.map((s, i) => <tr key={s.seed}><td>{i + 1}</td><td>{percent(s.disputeRate, 2)}</td><td>{s.priceScale}×</td><td>{percent(s.cardShare)}</td><td>{rupees(s.saboot)}</td><td>{rupees(s.otp)}</td></tr>)}</tbody>
          </table></div></details>
        </section>

        <section className="chart">
          <h2>How well it reads customers</h2>
          <p>{readings.messages} hand-labelled messages in Hindi, English and a mix. A missed fact only weakens a case. A wrong one would put false evidence in front of a bank, so precision matters most.</p>
          <div className="scroll"><table>
            <thead><tr><th>Reader</th><th>Facts found that were right</th><th>Real facts it found</th></tr></thead>
            <tbody>{readings.readers.map((r) => <tr key={r.name}><td>{r.name}</td><td>{percent(r.precision)}</td><td>{percent(r.recall)}</td></tr>)}</tbody>
          </table></div>
        </section>
      </main>
    </>
  );
}
