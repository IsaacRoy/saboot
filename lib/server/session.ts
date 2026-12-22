import { env } from "cloudflare:workers";
import { cookies } from "next/headers";
import { sha256 } from "../engine/chain.ts";

const COOKIE = "saboot";
export interface Shop { id: string; name: string; mode: "demo" | "razorpay" }

export const randomToken = (bytes = 24) => [...crypto.getRandomValues(new Uint8Array(bytes))].map((b) => b.toString(16).padStart(2, "0")).join("");

/** Only a hash of the cookie is stored, so a leaked database does not hand over live sessions. */
export async function openSession(shopId: string, secure: boolean) {
  const token = randomToken(32);
  await env.DB.prepare("INSERT INTO sessions VALUES (?, ?, ?)").bind(await sha256(token), shopId, new Date().toISOString()).run();
  return `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800${secure ? "; Secure" : ""}`;
}
export const endSession = `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;

export async function currentShop(): Promise<Shop | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const weekAgo = new Date(Date.now() - 7 * 864e5).toISOString();
  return env.DB.prepare("SELECT s.id, s.name, s.mode FROM sessions x JOIN shops s ON s.id = x.shop_id WHERE x.token_hash = ? AND x.created_at > ?")
    .bind(await sha256(token), weekAgo).first<Shop>();
}

/** Compares secrets without leaking, through timing, how much of the guess was right. */
export async function sameSecret(a: string, b: string) {
  const [x, y] = await Promise.all([a, b].map((s) => crypto.subtle.digest("SHA-256", new TextEncoder().encode(s))));
  // A Workers addition to Web Crypto that the browser typings do not know about.
  return (crypto.subtle as unknown as { timingSafeEqual(a: ArrayBuffer, b: ArrayBuffer): boolean }).timingSafeEqual(x, y);
}
