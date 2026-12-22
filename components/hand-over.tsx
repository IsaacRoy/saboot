"use client";
import { field, useAct } from "./act";

export function HandOver({ token, openbox }: { token: string; openbox: boolean }) {
  const { act, busy, error, ready } = useAct();
  return (
    <form className="stackup" onSubmit={(e) => { e.preventDefault(); act(`/api/courier/${token}`, { code: field(e, "code"), opened: field(e, "opened") === "on" }); }}>
      {openbox && <label className="tick"><input type="checkbox" name="opened" />The buyer opened the box and checked the item</label>}
      <label className="field">Ask the buyer for their 6-digit code<input inputMode="numeric" autoComplete="off" name="code" required pattern="[0-9]{6}" maxLength={6} title="The 6 digits on the buyer’s page" /></label>
      <button className="btn main" disabled={busy || !ready}>Hand over</button>
      {error && <p className="error" role="alert">{error}</p>}
    </form>
  );
}
