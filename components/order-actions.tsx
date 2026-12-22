"use client";
import { useState } from "react";
import { PROOF_ACTION, PROOF_NAME, REASON_NAME } from "@/lib/engine/economics";
import { sha256 } from "@/lib/engine/chain";
import { REASONS, type Proof } from "@/lib/engine/types";
import { Act, useAct } from "./act";

interface V { id: string; status: "waiting" | "shipped"; wants: Proof[]; asked: { proof: Proof; detail: string | null }[]; buyer: string | null; courier: string | null; delivered: boolean }

export function OrderActions({ v, demo }: { v: V; demo: boolean }) {
  const api = `/api/orders/${v.id}`;
  const { act, busy, error, router } = useAct();
  const waiting = v.status === "waiting";
  if (waiting && !v.asked.length) {
    return (
      <section className="stackup">
        <div className="row">
          {v.wants.length > 0 && <Act main path={`${api}/ask`}>Ask for it</Act>}
          <Act main={!v.wants.length} path={`${api}/ship`}>{v.wants.length ? "Ship without it" : "Ship"}</Act>
        </div>
        {v.wants.length > 0 && (
          <details>
            <summary>Can’t get {v.wants.length > 1 ? "one of these" : "this"}?</summary>
            <p className="small">Say which, and Saboot picks the next best.</p>
            <div className="row">{v.wants.map((p) => <button key={p} className="btn" disabled={busy} onClick={() => act(`${api}/unavailable`, { proof: p })}>No {PROOF_NAME[p].toLowerCase()}</button>)}</div>
          </details>
        )}
        {error && <p className="error" role="alert">{error}</p>}
      </section>
    );
  }
  return (
    <>
      {v.asked.length > 0 && (
        <section>
          <ul className="todo">
            {v.asked.map((a) => (
              <li key={a.proof}>
                <div className="head"><h3>{PROOF_NAME[a.proof]}</h3><span className={a.detail ? "good" : "soft"}>{a.detail ? "Collected" : "Waiting"}</span></div>
                <p className="small">{a.detail ?? PROOF_ACTION[a.proof]}</p>
                {!a.detail && a.proof === "confirm" && <Share path={`/p/${v.buyer}`} label="buyer" />}
                {!a.detail && (a.proof === "otp" || a.proof === "openbox") && <><Share path={`/p/${v.buyer}`} label="buyer" /><Share path={`/d/${v.courier}`} label="courier" /></>}
                {!a.detail && a.proof === "video" && waiting && <Video api={api} />}
                {!a.detail && a.proof === "video" && !waiting && <p className="small">Shipped without a video.</p>}
              </li>
            ))}
          </ul>
        </section>
      )}
      {waiting && <section className="stackup"><Act main path={`${api}/ship`}>Ship it</Act><p className="small">You can ship at any time. Missing proof never holds a parcel back.</p></section>}
      {!waiting && demo && (
        <section className="stackup">
          <h3>Now pretend the buyer disputes it</h3>
          <p className="small">This sends a Razorpay-style alert through the real queue.{!v.delivered && " The parcel is marked delivered first."}</p>
          <div className="row">
            {REASONS.map((r) => (
              <button key={r} className="btn" disabled={busy} onClick={async () => {
                const out = await act(`${api}/dispute`, { reason: r }, { refresh: false });
                if (out) router.push(`/disputes?d=${out.dispute}`);
              }}>{REASON_NAME[r]}</button>
            ))}
          </div>
          {error && <p className="error" role="alert">{error}</p>}
        </section>
      )}
    </>
  );
}

function Share({ path, label }: { path: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="row">
      <a className="btn" href={path} target="_blank" rel="noreferrer">Open {label} link</a>
      <button className="link" onClick={async () => { await navigator.clipboard.writeText(location.origin + path); setCopied(true); }}>{copied ? "Copied" : "Copy"}</button>
    </div>
  );
}

function Video({ api }: { api: string }) {
  const { act, busy, error } = useAct();
  const [file, setFile] = useState<File | null>(null);
  const [grams, setGrams] = useState("");
  const [note, setNote] = useState("");
  return (
    <form className="stackup" onSubmit={async (e) => {
      e.preventDefault();
      if (!file) return setNote("Choose the packing video first.");
      if (file.size > 300e6) return setNote("That file is over 300 MB. Record a shorter video.");
      setNote("");
      // Hashed here in the browser. The video itself is never uploaded.
      await act(`${api}/video`, { sha256: await sha256(await file.arrayBuffer()), grams: Number(grams) });
    }}>
      <label className="field">Packing video<input type="file" accept="video/*,image/*" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></label>
      <label className="field">Packed weight, in grams<input inputMode="numeric" value={grams} onChange={(e) => setGrams(e.target.value.replace(/\D/g, ""))} /></label>
      <button className="btn" disabled={busy}>Save fingerprint</button>
      <p className="small">The video stays on this device. Saboot keeps only its fingerprint, so keep the file safe.</p>
      {(note || error) && <p className="error" role="alert">{note || error}</p>}
    </form>
  );
}
