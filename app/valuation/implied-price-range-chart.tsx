"use client";

import { SLATE } from "./slate-theme";

type Point = { value: number; label: string };

function colorForEstimate(estimate: number, current: number): string {
  // A fraction-of-a-cent "equal" band avoids flagging floating-point noise
  // as a meaningful up/down call.
  if (Math.abs(estimate - current) / Math.max(current, 1) < 0.001) return SLATE.headerDate;
  return estimate > current ? "var(--up)" : "var(--down)";
}

function fmtPrice(v: number): string {
  return `$${v.toFixed(2)}`;
}

/** Current price vs. the high/median/low implied price from whichever
 * comps metrics + stat are currently selected above — every position is a
 * plain percentage along one price axis, recomputed from props on every
 * render, so toggling a metric or switching 25th/Median/Mean just moves
 * the same markers (CSS `transition`) instead of redrawing from scratch. */
export function ImpliedPriceRangeChart({
  currentPrice,
  low,
  median,
  high,
  basisLabel,
}: {
  currentPrice: number | null;
  low: number | null;
  median: number | null;
  high: number | null;
  basisLabel: string;
}) {
  if (currentPrice == null || low == null || median == null || high == null) {
    return (
      <div
        className="mt-4 rounded-md bg-white px-4 py-6 text-center text-sm"
        style={{ border: `1px solid ${SLATE.cardBorder}`, color: SLATE.headerDate }}
      >
        Not enough data to estimate an implied price range for the current selection.
      </div>
    );
  }

  const allValues = [currentPrice, low, median, high];
  const rawMin = Math.min(...allValues);
  const rawMax = Math.max(...allValues);
  const span = rawMax - rawMin;
  const pad = Math.max(span, rawMax * 0.06, 1) * 0.3;
  const axisMin = Math.max(0, rawMin - pad);
  const axisMax = rawMax + pad;
  const axisSpan = axisMax - axisMin || 1;
  const pct = (v: number) => ((v - axisMin) / axisSpan) * 100;

  const currentPct = pct(currentPrice);
  // When every active metric agrees exactly (most often: exactly one
  // metric selected), Low/Median/High collapse to the same point — shown
  // as a single "Implied" marker instead of three stacked, overlapping
  // labels at the identical spot.
  const collapsed = low === high;

  const points: (Point & { color: string })[] = collapsed
    ? [{ value: median, label: "Implied", color: colorForEstimate(median, currentPrice) }]
    : [
        { value: low, label: "Low", color: colorForEstimate(low, currentPrice) },
        { value: median, label: "Median", color: colorForEstimate(median, currentPrice) },
        { value: high, label: "High", color: colorForEstimate(high, currentPrice) },
      ];

  return (
    <div className="mt-4 overflow-hidden rounded-md bg-white" style={{ border: `1px solid ${SLATE.cardBorder}` }}>
      <div
        className="flex flex-wrap items-center justify-between gap-2 px-4 py-3"
        style={{ borderBottom: `1px solid ${SLATE.headerDivider}` }}
      >
        <span style={{ color: SLATE.titleText, fontSize: 13, fontWeight: 600 }}>Implied Price Range vs. Current</span>
        <span className="text-[11px]" style={{ color: SLATE.headerDate }}>
          {basisLabel}
        </span>
      </div>

      <div className="px-6 pb-11 pt-12">
        <div style={{ position: "relative", height: 2 }}>
          <div
            aria-hidden
            style={{ position: "absolute", left: 0, right: 0, top: 0, height: 2, borderRadius: 2, background: SLATE.rowDivider }}
          />

          {!collapsed && (
            <div
              aria-hidden
              className="transition-all duration-500 ease-out"
              style={{
                position: "absolute",
                top: 0,
                left: `${Math.min(pct(low), pct(high))}%`,
                width: `${Math.abs(pct(high) - pct(low))}%`,
                height: 6,
                marginTop: -2,
                borderRadius: 999,
                background: "linear-gradient(to right, rgba(179,38,30,0.16), rgba(100,116,139,0.16), rgba(30,122,76,0.16))",
              }}
            />
          )}

          {/* Current price — the fixed reference line, drawn through the
              whole marker band so it's unambiguous which point is "where
              the stock trades" vs. an estimate. */}
          <div
            className="transition-all duration-500 ease-out"
            style={{ position: "absolute", left: `${currentPct}%`, top: -28, bottom: -28, transform: "translateX(-50%)" }}
          >
            <div
              aria-hidden
              style={{ position: "absolute", left: "50%", top: 0, bottom: 0, width: 2, background: SLATE.titleText, transform: "translateX(-50%)" }}
            />
            <div
              className="mono whitespace-nowrap text-[10.5px] font-semibold"
              style={{ position: "absolute", top: -2, left: "50%", transform: "translate(-50%, -100%)", color: SLATE.titleText }}
            >
              Current &middot; {fmtPrice(currentPrice)}
            </div>
          </div>

          {points.map((pt) => (
            <div
              key={pt.label}
              className="transition-all duration-500 ease-out"
              style={{ position: "absolute", left: `${pct(pt.value)}%`, top: 0, transform: "translateX(-50%)" }}
            >
              <div
                aria-hidden
                style={{
                  position: "absolute",
                  top: -5,
                  left: "50%",
                  width: 11,
                  height: 11,
                  borderRadius: "50%",
                  background: pt.color,
                  border: "2px solid #ffffff",
                  boxShadow: "0 0 0 1px rgba(15,23,42,0.1)",
                  transform: "translateX(-50%)",
                }}
              />
              <div
                className="mono whitespace-nowrap text-[10.5px] font-semibold"
                style={{ position: "absolute", top: 12, left: "50%", transform: "translateX(-50%)", color: pt.color }}
              >
                {fmtPrice(pt.value)}
              </div>
              <div
                className="whitespace-nowrap text-[9.5px]"
                style={{ position: "absolute", top: 28, left: "50%", transform: "translateX(-50%)", color: SLATE.headerDate }}
              >
                {pt.label}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
