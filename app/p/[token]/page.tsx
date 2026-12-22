import type { Metadata } from "next";
import { env } from "cloudflare:workers";
import { notFound } from "next/navigation";
import { Act } from "@/components/act";
import { rupees } from "@/lib/engine/format";
import type { Delivery, Proof } from "@/lib/engine/types";
import { toOrder } from "@/lib/server/db";
import { byToken } from "@/lib/server/orders";

export const metadata: Metadata = { title: "Your order" };

export default async function Buyer({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const row = await byToken(env, "buyer", token);
  if (!row) notFound();
  const order = toOrder(row);
  const { results } = await env.DB.prepare("SELECT proof, detail FROM proofs WHERE shop_id = ? AND order_id = ?").bind(row.shop_id, row.id).all<{ proof: Proof; detail: string | null }>();
  const confirm = results.find((p) => p.proof === "confirm"), openbox = results.some((p) => p.proof === "openbox");
  const done = (JSON.parse(row.delivery) as Delivery).status === "delivered";
  const code = results.some((p) => p.proof === "otp" || p.proof === "openbox");
  return (
    <main className="phone">
      <article className="slip">
        <div className="top"><div><p className="soft">{row.shop_name}</p><h2>{order.item}</h2></div><span className="amount">{rupees(order.amount)}</span></div>
        {confirm && (confirm.detail
          ? <section><p className="good">Thank you. Your order is confirmed.</p></section>
          : <section className="stackup"><p>Did you place this order, {order.customer.split(" ")[0]}?</p><Act main path={`/api/buyer/${token}`}>Yes, I ordered this</Act><p className="small">If you didn’t, do nothing and contact your bank.</p></section>)}
        {code && (done
          ? <section><p className="good">Delivered.</p></section>
          : <section className="stackup"><p>Your delivery code</p><p className="code">{row.door_code}</p><p>{openbox ? "Open the box and check the item first. Then give this code to the courier." : "Give this to the courier only when the parcel is in your hands."}</p></section>)}
      </article>
    </main>
  );
}
