import type { Metadata } from "next";
import { env } from "cloudflare:workers";
import { notFound } from "next/navigation";
import { HandOver } from "@/components/hand-over";
import type { Delivery } from "@/lib/engine/types";
import { toOrder } from "@/lib/server/db";
import { byToken } from "@/lib/server/orders";

export const metadata: Metadata = { title: "Delivery" };

export default async function Courier({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const row = await byToken(env, "courier", token);
  if (!row) notFound();
  const order = toOrder(row);
  const openbox = !!(await env.DB.prepare("SELECT 1 FROM proofs WHERE shop_id = ? AND order_id = ? AND proof = 'openbox'").bind(row.shop_id, row.id).first());
  const done = (JSON.parse(row.delivery) as Delivery).status === "delivered";
  return (
    <main className="phone">
      <article className="slip">
        <p className="soft">Deliver to</p>
        <h2>{order.customer}, {order.city}</h2>
        <p className="soft">{order.item}. {order.id}</p>
        <section>{done ? <p className="good">Delivered. Nothing more to do.</p> : row.status === "shipped" ? <HandOver token={token} openbox={openbox} /> : <p>The shop has not shipped this yet. Come back when you have the parcel.</p>}</section>
      </article>
    </main>
  );
}
