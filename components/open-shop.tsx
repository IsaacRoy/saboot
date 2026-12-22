"use client";
import { field, useAct } from "./act";

export function OpenShop() {
  const { act, busy, error, ready } = useAct();
  return (
    <form className="stackup" style={{ maxWidth: 460 }} onSubmit={async (e) => { e.preventDefault(); if (await act("/api/connect", { code: field(e, "code") }, { refresh: false })) location.href = "/disputes"; }}>
      <div className="row" style={{ alignItems: "end" }}>
        <label className="field">Shop access code<input type="password" name="code" required autoComplete="current-password" /></label>
        <button className="btn main" disabled={busy || !ready}>{busy ? "Fetching disputes…" : "Open"}</button>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
    </form>
  );
}
