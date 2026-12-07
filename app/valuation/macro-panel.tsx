"use client";

import { useEffect, useState } from "react";
import { SingleLineChart } from "./trend-chart";
import { SLATE } from "./slate-theme";

type MacroMetric = {
  key: string;
  label: string;
  kind: "index" | "yield";
  level: number | null;
  change: number | null;
  points: { date: string; close: number }[];
};

function fmtLevel(v: number | null, kind: "index" | "yield"): string {
  if (v == null) return "—";
  return kind === "yield" ? `${v.toFixed(2)}%` : v.toLocaleString("en-US", { maximumFractionDigits: 2 });
}

function fmtChange(v: number | null, kind: "index" | "yield"): string {
  if (v == null) return "—";
  const sign = v >= 0 ? "+" : "";
  return kind === "yield" ? `${sign}${(v * 100).toFixed(0)}bps` : `${sign}${v.toFixed(2)}%`;
}

const TABULAR = { fontVariantNumeric: "tabular-nums" as const };
// Canvas-rendered chart colors can't reference a CSS custom property —
// this is the same navy as --accent, spelled out as a literal hex.
const SPARKLINE_COLOR = "#0a2540";

/** Compact valuation-relevant market anchors — real index levels and the
 * US 10Y/VIX, each with a sparkline — replacing a single overlaid 4-line
 * chart (hard to read, no direct valuation relevance) with a metric list
 * the way Koyfin/TIKR-style research tools show a market snapshot. */
export function MacroPanel() {
  const [metrics, setMetrics] = useState<MacroMetric[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/macro")
      .then((res) => (res.ok ? res.json() : []))
      .then((json) => {
        if (!cancelled) setMetrics(json);
      })
      .catch(() => {
        if (!cancelled) setMetrics([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div
      className="overflow-hidden rounded-md bg-white"
      style={{ border: `1px solid ${SLATE.cardBorder}` }}
    >
      <div className="flex items-center justify-between px-4 py-2.5" style={{ borderBottom: `1px solid ${SLATE.headerDivider}` }}>
        <span className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: SLATE.headerDate }}>
          Market Snapshot
        </span>
        <span className="text-[11px]" style={{ color: SLATE.headerDate }}>1-Year</span>
      </div>
      <div>
        {!metrics && (
          <div className="flex flex-col gap-0">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="skeleton m-3 h-10" />
            ))}
          </div>
        )}
        {metrics?.map((m, i) => {
          const isUp = m.change != null && m.change >= 0;
          return (
            <div
              key={m.key}
              className="flex items-center justify-between gap-3 px-4 py-2.5"
              style={{ borderTop: i === 0 ? undefined : `1px solid ${SLATE.rowDivider}` }}
            >
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold" style={{ color: SLATE.titleText }}>
                  {m.label}
                </p>
                <p className="text-sm" style={TABULAR}>
                  <span style={{ color: SLATE.titleText }}>{fmtLevel(m.level, m.kind)}</span>{" "}
                  <span style={{ color: isUp ? "var(--up)" : "var(--down)" }}>{fmtChange(m.change, m.kind)}</span>
                </p>
              </div>
              <div className="h-8 w-20 shrink-0">
                <SingleLineChart
                  data={m.points.map((p) => ({ time: p.date, value: p.close }))}
                  color={SPARKLINE_COLOR}
                  height={32}
                  minimal
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
