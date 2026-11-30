"use client";

import { useEffect, useRef, useState } from "react";
import { createChart, LineSeries, ColorType, type IChartApi } from "lightweight-charts";

const CHART_BG = "#ffffff";
const CHART_GRID = "#eef1f5";
const CHART_TEXT = "#5b6472";
const CHART_BORDER = "#dee3e9";

// Blue/green/red/magenta — validated as a 4-color categorical set (all
// pairs, not just adjacent) via the dataviz skill's palette checker
// against the light surface. Red<->green sits in the 6-8 "legal only with
// secondary encoding" band, which the always-on legend below satisfies.
const COLORS: Record<string, string> = {
  sp500: "#2a78d6",
  nasdaq: "#008300",
  dowjones: "#e34948",
  asx200: "#994a9e",
};

type PricePoint = { date: string; close: number };
type IndexSeries = { key: string; label: string; points: PricePoint[] };

/** Indexes every series to "% change since 1 year ago" so four indices at
 * wildly different levels (S&P ~6,000, Dow ~44,000, Nasdaq ~19,000, ASX
 * ~8,000) share one axis instead of a dual-axis chart. */
function normalize(points: PricePoint[]): { time: string; value: number }[] {
  if (points.length === 0) return [];
  const base = points[0].close;
  if (!base) return [];
  return points.map((p) => ({ time: p.date, value: (p.close / base - 1) * 100 }));
}

/** Replaces the old single-ticker "Model Output Preview" card, which had
 * to run a full SEC EDGAR + NASDAQ + beta pipeline for one company and
 * felt slow on the landing page. This hits only Yahoo's chart endpoint
 * for four index tickers, so it loads fast and doesn't depend on any one
 * company's filing data. */
export function IndexComparisonChart() {
  const [series, setSeries] = useState<IndexSeries[] | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/indices")
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!cancelled) setSeries(json);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!series || !containerRef.current) return;
    const chart = createChart(containerRef.current, {
      height: 240,
      autoSize: false,
      layout: { background: { type: ColorType.Solid, color: CHART_BG }, textColor: CHART_TEXT, attributionLogo: false },
      grid: { vertLines: { color: CHART_GRID }, horzLines: { color: CHART_GRID } },
      rightPriceScale: { borderColor: CHART_BORDER },
      timeScale: { borderColor: CHART_BORDER },
    });
    chartRef.current = chart;

    for (const s of series) {
      const points = normalize(s.points);
      if (points.length === 0) continue;
      const line = chart.addSeries(LineSeries, { color: COLORS[s.key] ?? CHART_TEXT, lineWidth: 2 });
      line.setData(points);
    }
    chart.timeScale().fitContent();

    const handleResize = () => {
      if (containerRef.current) chart.applyOptions({ width: containerRef.current.clientWidth });
    };
    handleResize();
    window.addEventListener("resize", handleResize);
    return () => {
      window.removeEventListener("resize", handleResize);
      chart.remove();
      chartRef.current = null;
    };
  }, [series]);

  if (!series) {
    return <div className="skeleton h-[380px] w-full" />;
  }

  return (
    <div className="card-soft bg-[var(--panel)] p-6 shadow-[0_8px_24px_-4px_rgba(10,37,64,0.06)]">
      <div className="mb-4 flex items-center justify-between">
        <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--accent)]">
          Market Snapshot
        </span>
        <span className="rounded bg-[var(--panel-hover)] px-2 py-0.5 text-[11px] font-semibold text-[var(--muted)]">
          1-Year, Indexed to 0%
        </span>
      </div>

      <div className="mb-3 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-[var(--muted)]">
        {series.map((s) => (
          <span key={s.key} className="flex items-center gap-1.5">
            <span
              aria-hidden
              className="inline-block h-2.5 w-2.5 rounded-full"
              style={{ background: COLORS[s.key] ?? CHART_TEXT }}
            />
            {s.label}
          </span>
        ))}
      </div>

      <div className="border border-[var(--border)] bg-[var(--background)] p-2">
        <div ref={containerRef} className="w-full" />
      </div>
    </div>
  );
}
