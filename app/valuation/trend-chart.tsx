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

/** A single-series sparkline-style trend chart — used for the grid of
 * ratio/multiple trend charts in the Analysis tab. */
export function SingleLineChart({
  data,
  color = CHART_BLUE,
  height = 160,
}: {
  data: LinePoint[];
  color?: string;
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
      grid: { vertLines: { color: CHART_GRID }, horzLines: { color: CHART_GRID } },
      rightPriceScale: { borderColor: CHART_BORDER },
      timeScale: { borderColor: CHART_BORDER },
    });
    chartRef.current = chart;

    const series = chart.addSeries(LineSeries, { color, lineWidth: 2 });
    series.setData(
      data.filter((d): d is { time: string; value: number } => d.value != null)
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
  }, [JSON.stringify(data), color, height]);

  return <div ref={containerRef} className="w-full" />;
}

/** Revenue (bars, pane 0) + YoY growth % (line, pane 1) sharing one time
 * axis — two panes instead of a dual-axis combo chart, per the dataviz
 * skill's "never one dual-axis plot" rule. */
export function RevenueGrowthChart({
  revenue,
  growthPct,
  height = 340,
}: {
  revenue: LinePoint[];
  growthPct: LinePoint[];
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
      grid: { vertLines: { color: CHART_GRID }, horzLines: { color: CHART_GRID } },
      rightPriceScale: { borderColor: CHART_BORDER },
      timeScale: { borderColor: CHART_BORDER },
    });
    chartRef.current = chart;

    const revenueSeries = chart.addSeries(
      HistogramSeries,
      { color: CHART_BLUE, priceFormat: { type: "volume" } },
      0
    );
    revenueSeries.setData(
      revenue.filter((d): d is { time: string; value: number } => d.value != null)
    );

    const growthSeries = chart.addSeries(LineSeries, { color: CHART_GREEN, lineWidth: 2 }, 1);
    growthSeries.setData(
      growthPct.filter((d): d is { time: string; value: number } => d.value != null)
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
  }, [JSON.stringify(revenue), JSON.stringify(growthPct), height]);

  return <div ref={containerRef} className="w-full" />;
}
