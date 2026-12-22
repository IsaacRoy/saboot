import Link from "next/link";
import { redirect } from "next/navigation";
import { currentShop, type Shop } from "@/lib/server/session";

export const Mark = () => (
  <svg width="30" height="30" viewBox="0 0 32 32" aria-hidden="true">
    <rect width="32" height="32" rx="7" fill="#1c2c9c" />
    <path d="M9 6h14v19l-2.3-2-2.4 2-2.3-2-2.3 2-2.4-2L9 25z" fill="#fff" />
    <path d="M12.5 14.5l2.5 2.5 4.5-5" fill="none" stroke="#1c2c9c" strokeWidth="2.2" />
  </svg>
);

const TABS = [["/orders", "Orders"], ["/disputes", "Disputes"], ["/record", "Record"], ["/results", "Results"], ["/connect", "Connect"]];

export function Bar({ at, shop }: { at: string; shop: Shop | null }) {
  return (
    <header className="bar">
      <Link className="brand" href="/" aria-label="Saboot home"><Mark /><span>Saboot</span></Link>
      <nav className="tabs" aria-label="Main">
        {TABS.map(([href, name]) => <Link key={href} href={href} aria-current={href === at ? "page" : undefined}>{name}</Link>)}
      </nav>
      {shop && <form action="/api/leave" method="post"><button className="link">Leave {shop.mode === "demo" ? "demo" : "shop"}</button></form>}
    </header>
  );
}

export async function mustHaveShop() {
  const shop = await currentShop();
  if (!shop) redirect("/");
  return shop;
}
