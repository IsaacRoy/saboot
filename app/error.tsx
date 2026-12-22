"use client";
export default function ErrorPage({ reset }: { reset: () => void }) {
  return <main className="page stackup"><h1>This page didn’t load</h1><p>Your data is safe. Try again in a moment.</p><button className="btn main" onClick={reset}>Try again</button></main>;
}
