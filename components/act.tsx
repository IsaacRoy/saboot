"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

/** The trimmed value of one field in a submitted form. */
export const field = (e: React.FormEvent<HTMLFormElement>, name: string) => String(new FormData(e.currentTarget).get(name) ?? "").trim();

/** Posts to the API, then refreshes the page's data. Errors come back in plain words and are shown as they are. */
export function useAct() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Forms read their fields on submit and wait for this, so typing before the script loads is never lost.
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  async function act(path: string, body: object = {}, { refresh = true } = {}): Promise<Record<string, unknown> | null> {
    setBusy(true);
    setError("");
    try {
      const res = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const out = (await res.json()) as Record<string, unknown>;
      if (!res.ok) throw new Error(String(out.error));
      if (refresh) router.refresh();
      return out;
    } catch (e) {
      setError(e instanceof TypeError ? "Could not reach Saboot. Check your connection and try again." : (e as Error).message);
      return null;
    } finally {
      setBusy(false);
    }
  }
  return { act, busy, error, router, ready };
}

export function Act({ path, body, main, children }: { path: string; body?: object; main?: boolean; children: React.ReactNode }) {
  const { act, busy, error } = useAct();
  return (
    <>
      <button className={main ? "btn main" : "btn"} disabled={busy} onClick={() => act(path, body)}>{children}</button>
      {error && <p className="error" role="alert">{error}</p>}
    </>
  );
}
