"use client";
import { useState } from "react";
import { percent, rupees } from "@/lib/engine/format";

const W = 900, H = 300, L = 88, R = 20, T = 16, B = 44;

export function Curve({ points, breakEven }: { points: { reality: number; saved: number }[]; breakEven: number }) {
  const [at, setAt] = useState<number | null>(null);
  const step = 50_000;
  const lo = Math.floor(Math.min(...points.map((p) => p.saved)) / step) * step, hi = Math.ceil(Math.max(...points.map((p) => p.saved)) / step) * step;
  const max = points.at(-1)!.reality;
  const x = (v: number) => L + (v / max) * (W - L - R), y = (v: number) => T + ((hi - v) / (hi - lo)) * (H - T - B);
  const ticks = Array.from({ length: (hi - lo) / step + 1 }, (_, i) => lo + i * step);
  const p = at === null ? null : points[at];
  return (
    <div className="plot">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Money saved rises as proof helps more. It crosses zero at ${percent(breakEven)} of our assumption.`}
        onPointerMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          const v = ((((e.clientX - box.left) / box.width) * W - L) / (W - L - R)) * max;
          setAt(points.reduce((best, q, i) => (Math.abs(q.reality - v) < Math.abs(points[best].reality - v) ? i : best), 0));
        }}
        onPointerLeave={() => setAt(null)}>
        {ticks.map((t) => <g key={t}><line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke={t === 0 ? "#59618a" : "#e3e6f1"} /><text x={L - 10} y={y(t) + 5} textAnchor="end">{rupees(t)}</text></g>)}
        {[0, 0.5, 1, 1.5].map((v) => <text key={v} x={x(v)} y={H - 20} textAnchor={v === 1.5 ? "end" : "middle"}>{percent(v)}</text>)}
        <text x={(L + W - R) / 2} y={H} textAnchor="middle">How much proof really helps, against our assumption</text>
        <polyline points={points.map((q) => `${x(q.reality)},${y(q.saved)}`).join(" ")} fill="none" stroke="#3049d6" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        <circle cx={x(breakEven)} cy={y(0)} r="5" fill="#3049d6" stroke="#fff" strokeWidth="2" />
        <text x={x(breakEven) + 10} y={y(0) + 21} style={{ fill: "#131a3a" }}>Breaks even at {percent(breakEven)}</text>
        {p && <><line x1={x(p.reality)} x2={x(p.reality)} y1={T} y2={H - B} stroke="#b6bcd6" /><circle cx={x(p.reality)} cy={y(p.saved)} r="5" fill="#3049d6" stroke="#fff" strokeWidth="2" /></>}
      </svg>
      {p && <div className="tip" style={{ left: `${Math.min(88, Math.max(12, (x(p.reality) / W) * 100))}%`, top: `${(y(p.saved) / H) * 100}%` }}>At {percent(p.reality)}: {p.saved < 0 ? "loses" : "saves"} {rupees(Math.abs(p.saved))}</div>}
    </div>
  );
}
