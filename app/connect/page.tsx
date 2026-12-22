import type { Metadata } from "next";
import { env } from "cloudflare:workers";
import { headers } from "next/headers";
import { OpenShop } from "@/components/open-shop";
import { Bar } from "@/components/shell";
import { razorpayState } from "@/lib/server/razorpay";
import { currentShop } from "@/lib/server/session";

export const metadata: Metadata = { title: "Connect" };

export default async function Connect() {
  const shop = await currentShop();
  const origin = `https://${(await headers()).get("host")}`;
  const keys = razorpayState(env);
  const failed = shop ? ((await env.DB.prepare("SELECT count(*) AS n FROM events WHERE shop_id = ? AND error IS NOT NULL").bind(shop.id).first<number>("n")) ?? 0) : 0;
  const state: [string, string, boolean][] = [
    ["Razorpay test keys", keys === "test" ? "Connected" : keys === "refused" ? "Refused: these are live keys" : "Not set", keys === "test"],
    ["Webhook secret", env.RAZORPAY_WEBHOOK_SECRET ? "Set" : "Not set", !!env.RAZORPAY_WEBHOOK_SECRET],
    ["Shop access code", env.SHOP_ACCESS_CODE ? "Set" : "Not set", !!env.SHOP_ACCESS_CODE],
  ];
  return (
    <>
      <Bar at="/connect" shop={shop} />
      <main className="page">
        <h1>Connect a Razorpay test account</h1>
        <p className="soft" style={{ marginTop: 10, maxWidth: "62ch" }}>The demo shop needs none of this. With test keys, Saboot reads your test disputes and sends real drafts and replies to Razorpay’s Test Mode. It refuses live keys.</p>
        <div className="steps">
          <section>{state.map(([name, text, ok]) => <div className="state" key={name}><span>{name}</span><span className={ok ? "good" : "soft"}>{text}</span></div>)}
            {failed > 0 && <div className="state"><span>Alerts that failed after every retry</span><span className="error">{failed}</span></div>}</section>
          <section className="stackup">
            <h2>1. Set the four secrets</h2>
            <pre>{["RAZORPAY_KEY_ID", "RAZORPAY_KEY_SECRET", "RAZORPAY_WEBHOOK_SECRET", "SHOP_ACCESS_CODE"].map((s) => `npx wrangler secret put ${s}`).join("\n")}</pre>
            <p className="soft">Choose the last two yourself. Make them long and random.</p>
          </section>
          <section className="stackup">
            <h2>2. Add the webhook in Razorpay</h2>
            <p>In Test Mode, add this address with the same webhook secret, and tick every <code>payment.dispute</code> event.</p>
            <pre>{`${origin}/api/webhooks/razorpay`}</pre>
          </section>
          <section className="stackup">
            <h2>3. Send orders in before they ship</h2>
            <pre>{`curl ${origin}/api/v1/orders \\\n  -H "Authorization: Bearer $SHOP_ACCESS_CODE" \\\n  -H "Content-Type: application/json" \\\n  -d '{"id":"ORD-1","paymentId":"pay_…","item":"Smartwatch","amount":5600,\n       "category":"electronics","method":"card","courierLossRate":0.034}'`}</pre>
            <p className="soft">The answer says which proof to ask for. To try the decision alone, with no account, post the same order to <code>/api/v1/decide</code>.</p>
          </section>
          {env.SHOP_ACCESS_CODE && <section className="stackup"><h2>4. Open your shop</h2><OpenShop /></section>}
        </div>
      </main>
    </>
  );
}
