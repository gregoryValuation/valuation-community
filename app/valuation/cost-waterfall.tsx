// Hand-rolled SVG bridge/waterfall chart — the "Revenue -> -COGS -> -R&D ->
// -SG&A -> EBIT" bar-by-bar cost walk sell-side earnings decks use. Colors
// validated via the dataviz skill's palette checker against the light
// surface (#f5f6f8): totals in blue, cost steps in red — a 2-color pair,
// not a multi-category palette, so no adjacent-pair concern.
import { CHART_BLUE, CHART_RED } from "./trend-chart";

type Step = { label: string; low: number; high: number; isTotal: boolean; delta: number | null };

function fmtMoney(v: number): string {
  const abs = Math.abs(v);
  const sign = v < 0 ? "-" : "";
  if (abs >= 1e9) return `${sign}$${(abs / 1e9).toFixed(1)}B`;
  if (abs >= 1e6) return `${sign}$${(abs / 1e6).toFixed(1)}M`;
  return `${sign}$${abs.toFixed(0)}`;
}

export function CostWaterfall({ steps }: { steps: Step[] }) {
  const width = 640;
  const height = 280;
  const padding = { top: 32, right: 16, bottom: 36, left: 16 };
  const plotW = width - padding.left - padding.right;
  const plotH = height - padding.top - padding.bottom;

  const maxValue = Math.max(...steps.map((s) => s.high), 0);
  const scaleY = (v: number) => plotH - (v / maxValue) * plotH;

  const n = steps.length;
  const gap = 16;
  const barW = (plotW - gap * (n - 1)) / n;

  return (
    <div>
      <svg width="100%" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Cost waterfall">
        <g transform={`translate(${padding.left},${padding.top})`}>
          {/* baseline */}
          <line x1={0} y1={plotH} x2={plotW} y2={plotH} stroke="#dee3e9" strokeWidth={1} />

          {steps.map((s, i) => {
            const x = i * (barW + gap);
            const yHigh = scaleY(s.high);
            const yLow = scaleY(s.low);
            const barHeight = Math.max(yLow - yHigh, 1);
            const color = s.isTotal ? CHART_BLUE : CHART_RED;
            const nextX = x + barW + gap / 2;
            // The edge of this bar that touches the next one: a total
            // bar's far edge is its top (`high`); a decreasing step bar's
            // far edge is its bottom (`low`) — the new running total.
            const connectorY = scaleY(s.isTotal ? s.high : s.low);

            return (
              <g key={s.label}>
                {i < n - 1 && (
                  <line
                    x1={x + barW}
                    y1={connectorY}
                    x2={nextX}
                    y2={connectorY}
                    stroke="#c7cdd6"
                    strokeDasharray="3 3"
                    strokeWidth={1}
                  />
                )}
                <rect x={x} y={yHigh} width={barW} height={barHeight} rx={3} fill={color} />
                <text
                  x={x + barW / 2}
                  y={yHigh - 8}
                  textAnchor="middle"
                  fontSize="11"
                  fill="#16233b"
                  className="mono"
                >
                  {s.isTotal ? fmtMoney(s.high) : fmtMoney(s.delta ?? 0)}
                </text>
                <text
                  x={x + barW / 2}
                  y={plotH + 18}
                  textAnchor="middle"
                  fontSize="11"
                  fill="#5b6472"
                >
                  {s.label}
                </text>
              </g>
            );
          })}
        </g>
      </svg>
      <div className="mt-2 flex items-center gap-6 text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
        <span className="flex items-center gap-2">
          <span aria-hidden className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: CHART_BLUE }} />
          Total
        </span>
        <span className="flex items-center gap-2">
          <span aria-hidden className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: CHART_RED }} />
          Cost
        </span>
      </div>
    </div>
  );
}
