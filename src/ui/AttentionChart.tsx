import { fmtTime } from "../core/format";
import type { PlanStep } from "../core/types";

interface Point {
  m: number;
  a: number;
}

export function AttentionChart({ steps, startAt, height = 170 }: { steps: PlanStep[]; startAt: number; height?: number }) {
  if (steps.length === 0) return null;
  const total = Math.max(1, steps[steps.length - 1].endMin);
  const pts: Point[] = [];
  for (const s of steps) {
    pts.push({ m: s.startMin, a: s.aStart });
    pts.push({ m: s.endMin, a: s.aEnd });
  }
  const W = 720;
  const H = height;
  const padL = 36;
  const padR = 14;
  const padT = 12;
  const padB = 22;
  const lo = 0.3;
  const hi = 1;
  const x = (m: number) => padL + (m / total) * (W - padL - padR);
  const y = (a: number) => padT + (1 - (a - lo) / (hi - lo)) * (H - padT - padB);
  const line = pts.map((p) => (p.m === 0 ? "M" : "L") + x(p.m).toFixed(1) + "," + y(p.a).toFixed(1)).join(" ");
  const area = line + " L" + x(total).toFixed(1) + "," + y(lo).toFixed(1) + " L" + x(0).toFixed(1) + "," + y(lo).toFixed(1) + " Z";
  const marks = [0.4, 0.6, 0.8, 1];
  const tickCount = Math.min(4, Math.max(2, Math.round(total / 45)));
  const ticks: number[] = [];
  for (let i = 0; i <= tickCount; i++) ticks.push((total * i) / tickCount);

  return (
    <svg viewBox={"0 0 " + W + " " + H} width="100%" height={H} role="img" aria-label="注意力曲线">
      {steps
        .filter((s) => s.kind === "break")
        .map((s, i) => (
          <rect key={"b" + i} x={x(s.startMin)} y={padT} width={Math.max(1, x(s.endMin) - x(s.startMin))} height={H - padT - padB} fill="#f0f3f6" />
        ))}
      {marks.map((a) => (
        <g key={a}>
          <line x1={padL} x2={W - padR} y1={y(a)} y2={y(a)} stroke="#eaeef2" strokeWidth={1} />
          <text x={padL - 6} y={y(a) + 3.5} textAnchor="end" fontSize={9} fill="#59636e">
            {a.toFixed(1)}
          </text>
        </g>
      ))}
      <path d={area} fill="rgba(9,105,218,0.07)" />
      <path d={line} fill="none" stroke="#0969da" strokeWidth={1.6} strokeLinejoin="round" />
      {ticks.map((m) => (
        <text key={m} x={x(m)} y={H - 6} textAnchor={m === 0 ? "start" : m === total ? "end" : "middle"} fontSize={9} fill="#59636e">
          {fmtTime(startAt + m * 60000)}
        </text>
      ))}
    </svg>
  );
}
