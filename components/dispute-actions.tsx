"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { field, useAct } from "./act";

export function Approve({ api, packet, label }: { api: string; packet: string; label: string }) {
  const { act, busy, error, ready } = useAct();
  return (
    <form className="stackup" onSubmit={(e) => { e.preventDefault(); act(`${api}/approve`, { name: field(e, "name"), packet }); }}>
      <div className="row" style={{ alignItems: "end" }}>
        <label className="field">Your name, to approve<input name="name" required minLength={2} maxLength={40} autoComplete="name" /></label>
        <button className="btn main" disabled={busy || !ready}>{label}</button>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
    </form>
  );
}

export function AddMessage({ api }: { api: string }) {
  const { act, busy, error, ready } = useAct();
  return (
    <form className="stackup" onSubmit={async (e) => { e.preventDefault(); const form = e.currentTarget; if (await act(`${api}/message`, { text: field(e, "text") })) form.reset(); }}>
      <div className="row" style={{ alignItems: "end" }}>
        <label className="field">Add a message<input name="text" required maxLength={500} autoComplete="off" placeholder="Try: haan parcel mil gaya, thanks" /></label>
        <button className="btn" disabled={busy || !ready}>{busy ? "Reading…" : "Add"}</button>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
    </form>
  );
}

/** Shown while the queue is still working on a new dispute. */
export function Reading({ id }: { id: string }) {
  const router = useRouter();
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    let stop = false, tries = 0;
    (async () => {
      while (!stop && tries++ < 45) {
        await new Promise((r) => setTimeout(r, 1000));
        const res = await fetch(`/api/disputes/${encodeURIComponent(id)}/status`).catch(() => null);
        if (res?.ok && ((await res.json()) as { status: string }).status === "ready") { if (!stop) router.refresh(); return; }
      }
      if (!stop) setSlow(true);
    })();
    return () => { stop = true; };
  }, [id, router]);
  return (
    <article className="slip pink" role="status">
      <h2>{slow ? "This is taking longer than usual" : "The bank’s alert is in the queue"}</h2>
      <p style={{ marginTop: 8 }}>{slow ? "The alert is safe and will be retried. Refresh this page in a minute." : "Saboot is reading the order, its proof and the customer’s messages."}</p>
    </article>
  );
}
