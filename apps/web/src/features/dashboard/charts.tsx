import { useState } from "react";
import { EmptyState } from "../../components/ui";
import type { CountBy } from "../../types/api";

/** Series colours in order: signal red, ink, then supporting tones. Stable per name via `seriesColor`. */
export const SERIES = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)"];

export function seriesColor(names: string[]) {
  const sorted = [...names].sort((a, b) => a.localeCompare(b));
  return (name: string) => SERIES[Math.max(0, sorted.indexOf(name)) % SERIES.length]!;
}

const fmtDay = (s: string) => new Date(s + "T00:00").toLocaleDateString(undefined, { day: "numeric", month: "short" });

/** Daily check-ins as columns. The most recent day is signal red, the rest are ink; a dashed line marks the period average. */
export function DailyBars({ data }: { data: { date: string; count: number }[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 720, H = 240, P = { t: 14, r: 8, b: 28, l: 30 };
  const total = data.reduce((a, d) => a + d.count, 0);
  if (total === 0) return <EmptyState title="No check-ins in this period" text="Try a wider date range." />;
  const max = Math.max(1, ...data.map((d) => d.count));
  const niceMax = max <= 4 ? max : Math.ceil(max / 4) * 4;
  const iw = W - P.l - P.r, ih = H - P.t - P.b;
  const slot = iw / data.length;
  const bw = Math.max(2, slot * (data.length > 45 ? 0.7 : 0.62));
  const y = (n: number) => P.t + ih - (n / niceMax) * ih;
  const avg = total / data.length;
  const step = Math.ceil(data.length / 7);
  const peak = data.reduce((m, d, i) => (d.count > data[m]!.count ? i : m), 0);
  const h = hover != null ? data[hover]! : null;

  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const vx = ((e.clientX - r.left) / r.width) * W;
    setHover(Math.min(data.length - 1, Math.max(0, Math.floor((vx - P.l) / slot))));
  };

  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" className="h-auto w-full touch-pan-y"
        aria-label={`Daily check-ins, ${total} in total over ${data.length} days. Busiest day ${fmtDay(data[peak]!.date)} with ${data[peak]!.count}.`}
        onPointerMove={onMove} onPointerLeave={() => setHover(null)}>
        {[0, 0.5, 1].map((f) => (
          <g key={f}>
            <line x1={P.l} x2={W - P.r} y1={y(f * niceMax)} y2={y(f * niceMax)} stroke="var(--border)" />
            <text x={P.l - 8} y={y(f * niceMax) + 4} textAnchor="end" fontSize="11" fill="var(--muted-foreground)" className="tabular">{Math.round(f * niceMax)}</text>
          </g>
        ))}
        {data.map((d, i) => {
          const x = P.l + i * slot + (slot - bw) / 2;
          const last = i === data.length - 1;
          const hh = Math.max(d.count > 0 ? 2 : 0, (d.count / niceMax) * ih);
          return (
            <g key={d.date}>
              <rect x={x} y={P.t + ih - hh} width={bw} height={hh} rx={Math.min(2.5, bw / 2)}
                fill={last ? "var(--chart-1)" : "var(--chart-2)"} opacity={hover == null || hover === i ? (last ? 1 : 0.88) : 0.35}
                className="dash-bar" style={{ transformBox: "fill-box", animationDelay: `${Math.min(i * 12, 360)}ms` }} />
              {i % step === 0 && (
                <text x={x + bw / 2} y={H - 8} textAnchor="middle" fontSize="11" fill="var(--muted-foreground)">{fmtDay(d.date)}</text>
              )}
            </g>
          );
        })}
        <line x1={P.l} x2={W - P.r} y1={y(avg)} y2={y(avg)} stroke="var(--chart-1)" strokeDasharray="4 4" opacity={0.7} />
      </svg>
      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-2"><i className="size-2.5 rounded-sm" style={{ background: "var(--chart-2)" }} />Earlier days</span>
        <span className="inline-flex items-center gap-2"><i className="size-2.5 rounded-sm" style={{ background: "var(--chart-1)" }} />Latest day</span>
        <span className="inline-flex items-center gap-2"><i className="h-0 w-4 border-t border-dashed" style={{ borderColor: "var(--chart-1)" }} />Average {avg.toFixed(1)} / day</span>
      </div>
      {h && (
        <div className="pointer-events-none absolute right-0 top-0 rounded-xl border bg-popover px-3 py-2 text-xs shadow-md">
          <span className="text-muted-foreground">{fmtDay(h.date)}</span> · <b className="tabular">{h.count}</b> {h.count === 1 ? "check-in" : "check-ins"}
        </div>
      )}
    </div>
  );
}

/** One stacked 100% bar plus a legend row per series: share is the story, so the bar is the hero. */
export function ShareBar({ rows, color, empty = "No data for this period" }: { rows: CountBy[]; color: (name: string) => string; empty?: string }) {
  const total = rows.reduce((a, r) => a + r.count, 0);
  if (rows.length === 0 || total === 0) return <p className="px-5 py-10 text-center text-sm text-muted-foreground">{empty}</p>;
  const sorted = [...rows].sort((a, b) => b.count - a.count);
  return (
    <div className="p-5">
      <div className="flex h-3 gap-1 overflow-hidden rounded-full" role="img"
        aria-label={sorted.map((r) => `${r.name} ${Math.round((r.count / total) * 100)}%`).join(", ")}>
        {sorted.filter((r) => r.count > 0).map((r) => (
          <div key={r.id} className="h-full first:rounded-l-full last:rounded-r-full transition-[flex-grow] duration-500"
            style={{ flexGrow: r.count, background: color(r.name) }} />
        ))}
      </div>
      <ul className="mt-5 divide-y">
        {sorted.map((r) => (
          <li key={r.id} className="flex items-center gap-3 py-3 text-sm first:pt-0 last:pb-0">
            <i className="size-2.5 shrink-0 rounded-sm" style={{ background: color(r.name) }} />
            <span className="min-w-0 flex-1 truncate font-medium">{r.name}{r.group && <span className="ml-2 font-normal text-muted-foreground">{r.group}</span>}</span>
            <span className="tabular w-10 text-right text-muted-foreground">{Math.round((r.count / total) * 100)}%</span>
            <b className="tabular w-10 text-right">{r.count}</b>
          </li>
        ))}
      </ul>
    </div>
  );
}
