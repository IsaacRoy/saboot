"use client";
import { useState } from "react";
import { firstBroken, type Entry } from "@/lib/engine/chain";
import { dateTime, rupees } from "@/lib/engine/format";

const about = (e: Entry) => [e.data.order ?? e.data.dispute, typeof e.data.amount === "number" ? rupees(e.data.amount) : ""].filter(Boolean).join(", ");

export function Record({ entries }: { entries: Entry[] }) {
  const [shown, setShown] = useState(entries);
  const [result, setResult] = useState<{ bad: number; text: string } | null>(null);
  const target = entries.filter((e) => typeof e.data.amount === "number").at(-3);
  const faked = shown !== entries;
  return (
    <>
      <h1>Every step, sealed so that edits show</h1>
      <p className="soft" style={{ marginTop: 10, maxWidth: "62ch" }}>Each entry is sealed with the one before it, so changing an old entry breaks every entry after it. The check runs in your browser, not on our server. Evidence packs carry the record’s fingerprint to the bank, so quietly rebuilding the whole thing would show too.</p>
      <div className="row" style={{ marginTop: 20 }}>
        <button className="btn main" onClick={async () => {
          const bad = await firstBroken(shown);
          setResult({ bad, text: bad ? `Entry ${bad} was changed after it was written.` : `All ${shown.length} entries are untouched.` });
        }}>Check the record</button>
        {!faked && target && <button className="btn" onClick={() => {
          setShown(entries.map((e) => (e === target ? { ...e, data: { ...e.data, amount: 1 } } : e)));
          setResult({ bad: 0, text: `On your screen only, entry ${target.n} now says ₹1. Check the record to see if it gets caught.` });
        }}>Try to fake an entry</button>}
        {faked && <button className="btn" onClick={() => { setShown(entries); setResult(null); }}>Undo the fake</button>}
      </div>
      <p role="status" className={result?.bad ? "error" : result ? "good" : ""} style={{ marginTop: 14, minHeight: "1.5em" }}>{result?.text}</p>
      <ol className="log">
        {[...shown].reverse().map((e) => (
          <li key={e.n} className={result?.bad === e.n ? "bad" : undefined}>
            <span className="soft">{e.n}</span><span className="soft">{dateTime(e.at)}</span><strong>{e.who}</strong>
            <span>{e.did}{about(e) && <span className="soft"> ({about(e)})</span>}</span><code>{e.hash.slice(0, 8)}</code>
          </li>
        ))}
      </ol>
      {!shown.length && <p className="soft">Nothing has happened yet.</p>}
    </>
  );
}
