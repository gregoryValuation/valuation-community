// Hand-rolled SVG bridge/waterfall chart — the "Revenue -> -COGS -> -R&D ->
// -SG&A -> EBIT -> ... -> Net Income" bar-by-bar P&L walk sell-side
// earnings decks use. Colors validated via the dataviz skill's palette
// checker against the light surface: totals/deductions/additions form a
// 3-color categorical set, not cycled, each with a fixed meaning.
const COLOR_BY_KIND: Record<Step["kind"], string> = {
  total: "#1d4ed8",
  deduction: "#dc2626",
  addition: "#059669",
};

type Step = { label: string; low: number; high: number; kind: "total" | "deduction" | "addition"; delta: number | null };

function fmtMoney(v: number): string {
  const abs = Math.abs(v);
  const sign = v < 0 ? "-" : "";
  if (abs >= 1e9) return `${sign}$${(abs / 1e9).toFixed(1)}B`;
  if (abs >= 1e6) return `${sign}$${(abs / 1e6).toFixed(1)}M`;
  return `${sign}$${abs.toFixed(0)}`;
}

/** Greedy word-wrap for the x-axis labels — SVG `<text>` doesn't wrap on
 * its own, and 7 narrow bars made longer labels (e.g. "Other Income / Net
 * Interest") overlap their neighbors as one line. Prefers splitting on
 * " / " first (a natural break already in the label), then wraps by word
 * within a character budget. */
function wrapLabel(label: string, maxChars = 13): string[] {
  const segments = label.includes(" / ") ? label.split(" / ") : [label];
  const lines: string[] = [];
  for (const seg of segments) {
    let current = "";
    for (const word of seg.split(" ")) {
      const next = current ? `${current} ${word}` : word;
      if (next.length > maxChars && current) {
        lines.push(current);
        current = word;
      } else {
        current = next;
      }
    }
    if (current) lines.push(current);
  }
  return lines;
}

export function CostWaterfall({ steps, height = 320 }: { steps: Step[]; height?: number }) {
  const width = 640;
  const padding = { top: 32, right: 16, bottom: 44, left: 16 };
  const plotW = width - padding.left - padding.right;
  const plotH = height - padding.top - padding.bottom;

  const maxValue = Math.max(...steps.map((s) => s.high), 0);
  const scaleY = (v: number) => plotH - (v / maxValue) * plotH;

  const n = steps.length;
  const gap = 12;
  const barW = (plotW - gap * (n - 1)) / n;

  return (
    <div>
      <svg width="100%" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Revenue to net income waterfall">
        <g transform={`translate(${padding.left},${padding.top})`}>
          {/* baseline */}
          <line x1={0} y1={plotH} x2={plotW} y2={plotH} stroke="#dee3e9" strokeWidth={1} />

          {steps.map((s, i) => {
            const x = i * (barW + gap);
            const yHigh = scaleY(s.high);
            const yLow = scaleY(s.low);
            const barHeight = Math.max(yLow - yHigh, 1);
            const color = COLOR_BY_KIND[s.kind];
            const nextX = x + barW + gap / 2;
            // The edge of this bar that touches the next one: a total
            // bar's far edge is its top (`high`); a step bar's far edge
            // is whichever end represents the new running total.
            const connectorY = scaleY(s.kind === "total" ? s.high : s.delta != null && s.delta >= 0 ? s.high : s.low);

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
                  fontSize="10.5"
                  fill="#16233b"
                  className="mono"
                >
                  {s.kind === "total" ? fmtMoney(s.high) : fmtMoney(s.delta ?? 0)}
                </text>
                {wrapLabel(s.label).map((line, li) => (
                  <text
                    key={li}
                    x={x + barW / 2}
                    y={plotH + 18 + li * 11}
                    textAnchor="middle"
                    fontSize="10"
                    fill="#5b6472"
                  >
                    {line}
                  </text>
                ))}
              </g>
            );
          })}
        </g>
      </svg>
      <div className="mt-2 flex items-center gap-6 text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
        <span className="flex items-center gap-2">
          <span aria-hidden className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: COLOR_BY_KIND.total }} />
          Total
        </span>
        <span className="flex items-center gap-2">
          <span aria-hidden className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: COLOR_BY_KIND.deduction }} />
          Cost
        </span>
        <span className="flex items-center gap-2">
          <span aria-hidden className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: COLOR_BY_KIND.addition }} />
          Other Income
        </span>
      </div>
    </div>
  );
}
