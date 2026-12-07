"use client";

import { useEffect, useRef } from "react";
import { createChart, LineSeries, HistogramSeries, ColorType, type IChartApi } from "lightweight-charts";

// Validated via the dataviz skill's palette checker against the site's
// light surface (#f5f6f8) — single-series charts each use one of these,
// so no categorical adjacent-pair concern; the donut (multiple segments
// at once) uses its own validated blue/red pair in cost-waterfall.tsx.
export const CHART_BLUE = "#2a78d6";
export const CHART_GREEN = "#008300";
export const CHART_RED = "#e34948";

const CHART_BG = "#ffffff";
const CHART_GRID = "#eef1f5";
const CHART_TEXT = "#5b6472";
const CHART_BORDER = "#dee3e9";

type LinePoint = { time: string; value: number | null };

function hexToRgba(hex: string, alpha: number): string {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/** A single-series sparkline-style trend chart — used for the grid of
 * ratio/multiple trend charts in the Analysis tab, and (with `autoSize`)
 * for the price-history chart in the company overview card, where the
 * available height is set by its flex/grid siblings rather than a fixed
 * pixel value. */
export function SingleLineChart({
  data,
  color = CHART_BLUE,
  height = 160,
  autoSize = false,
  minimal = false,
}: {
  data: LinePoint[];
  color?: string;
  height?: number;
  autoSize?: boolean;
  /** True sparkline mode — no grid, no axes, no crosshair, just the line.
   * Used for compact metric rows (e.g. the homepage macro panel) where a
   * full chart's chrome would be visual noise. */
  minimal?: boolean;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);

  useEffect(() => {
    if (!containerRef.current) return;
    const chart = createChart(containerRef.current, {
      ...(autoSize ? { autoSize: true } : { height, autoSize: false }),
      layout: { background: { type: ColorType.Solid, color: CHART_BG }, textColor: CHART_TEXT, attributionLogo: false },
      localization: { locale: "en-US" },
      grid: minimal
        ? { vertLines: { visible: false }, horzLines: { visible: false } }
        : { vertLines: { color: CHART_GRID }, horzLines: { color: CHART_GRID } },
      rightPriceScale: { borderColor: CHART_BORDER, visible: !minimal },
      timeScale: { borderColor: CHART_BORDER, visible: !minimal },
      ...(minimal
        ? {
            crosshair: {
              vertLine: { visible: false, labelVisible: false },
              horzLine: { visible: false, labelVisible: false },
            },
            handleScroll: false,
            handleScale: false,
          }
        : {}),
    });
    chartRef.current = chart;

    const series = chart.addSeries(LineSeries, { color, lineWidth: minimal ? 1 : 2 });
    series.setData(
      data.filter((d): d is { time: string; value: number } => d.value != null)
    );
    chart.timeScale().fitContent();

    // autoSize handles its own width tracking via ResizeObserver; the
    // fixed-height mode still only needs to follow width changes.
    if (autoSize) {
      return () => {
        chart.remove();
        chartRef.current = null;
      };
    }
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(data), color, height, autoSize, minimal]);

  return <div ref={containerRef} className={autoSize ? "h-full w-full" : "w-full"} />;
}

/** Revenue + Net Income (overlaid translucent bars, pane 0, same $ axis —
 * color follows the entity: blue for Revenue, green for Net Income,
 * carried through to the matching YoY line below) + both series' YoY
 * growth % (two lines, pane 1) sharing one time axis — two panes instead
 * of a dual-axis combo chart, per the dataviz skill's "never one
 * dual-axis plot" rule. Colors validated as a categorical pair via the
 * dataviz skill's palette checker against the light surface. */
export function RevenueGrowthChart({
  revenue,
  netIncome,
  revenueYoyPct,
  netIncomeYoyPct,
  height = 340,
}: {
  revenue: LinePoint[];
  netIncome: LinePoint[];
  revenueYoyPct: LinePoint[];
  netIncomeYoyPct: LinePoint[];
  height?: number;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);

  useEffect(() => {
    if (!containerRef.current) return;
    const chart = createChart(containerRef.current, {
      height,
      autoSize: false,
      layout: { background: { type: ColorType.Solid, color: CHART_BG }, textColor: CHART_TEXT, attributionLogo: false },
      localization: { locale: "en-US" },
      grid: { vertLines: { color: CHART_GRID }, horzLines: { color: CHART_GRID } },
      rightPriceScale: { borderColor: CHART_BORDER },
      timeScale: { borderColor: CHART_BORDER },
    });
    chartRef.current = chart;

    const revenueSeries = chart.addSeries(
      HistogramSeries,
      { color: hexToRgba(CHART_BLUE, 0.45), priceFormat: { type: "volume" } },
      0
    );
    revenueSeries.setData(
      revenue.filter((d): d is { time: string; value: number } => d.value != null)
    );

    const netIncomeSeries = chart.addSeries(
      HistogramSeries,
      { color: hexToRgba(CHART_GREEN, 0.65), priceFormat: { type: "volume" } },
      0
    );
    netIncomeSeries.setData(
      netIncome.filter((d): d is { time: string; value: number } => d.value != null)
    );

    const revenueGrowthSeries = chart.addSeries(LineSeries, { color: CHART_BLUE, lineWidth: 2 }, 1);
    revenueGrowthSeries.setData(
      revenueYoyPct.filter((d): d is { time: string; value: number } => d.value != null)
    );

    const netIncomeGrowthSeries = chart.addSeries(LineSeries, { color: CHART_GREEN, lineWidth: 2 }, 1);
    netIncomeGrowthSeries.setData(
      netIncomeYoyPct.filter((d): d is { time: string; value: number } => d.value != null)
    );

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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(revenue), JSON.stringify(netIncome), JSON.stringify(revenueYoyPct), JSON.stringify(netIncomeYoyPct), height]);

  return <div ref={containerRef} className="w-full" />;
}
