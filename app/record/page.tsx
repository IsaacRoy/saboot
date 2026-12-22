import type { Metadata } from "next";
import { env } from "cloudflare:workers";
import { Record } from "@/components/record";
import { Bar, mustHaveShop } from "@/components/shell";
import { ledgerFor } from "@/lib/server/ledger";

export const metadata: Metadata = { title: "Record" };

export default async function RecordPage() {
  const shop = await mustHaveShop();
  return (
    <>
      <Bar at="/record" shop={shop} />
      <main className="page"><Record entries={await ledgerFor(env, shop.id).list()} /></main>
    </>
  );
}
