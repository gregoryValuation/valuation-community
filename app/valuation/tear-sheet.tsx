"use client";

import { Fragment, useMemo, useState, type CSSProperties } from "react";
import {
  rescaleTearSheetToBillions,
  sliceTearSheet,
  type TearSheetData,
  type TearSheetFormat,
  type TearSheetPanel,
  type TearSheetRow,
} from "./tear-sheet-data";
import { downloadCsv, downloadXlsx, type ExportSheet } from "./export-table";
import { SLATE } from "./slate-theme";

/** Negative amounts/multiples/days use parens, e.g. "(4,081.1)" — never a
 * minus sign. Growth-rate percentages are the one exception and keep the
 * minus sign, e.g. "-5%", per the institutional research-note convention
 * this tear sheet follows. Missing/not-meaningful fields render as an
 * empty string, never "N/A" or "0". */
export function formatFinancialValue(value: number | null, format: TearSheetFormat): string {
  if (value == null) return "";

  switch (format) {
    case "money": {
      const abs = Math.abs(value).toLocaleString("en-US", {
        minimumFractionDigits: 1,
        maximumFractionDigits: 1,
      });
      return value < 0 ? `(${abs})` : abs;
    }
    case "perShare": {
      const abs = Math.abs(value).toLocaleString("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
      return value < 0 ? `(${abs})` : abs;
    }
    case "multiple":
    case "days": {
      const abs = Math.abs(value).toLocaleString("en-US", {
        minimumFractionDigits: 1,
        maximumFractionDigits: 1,
      });
      return value < 0 ? `(${abs})` : abs;
    }
    case "pctGrowth": {
      return `${Math.round(value)}%`;
    }
    case "pctRatio": {
      const rounded = Math.round(value);
      return rounded < 0 ? `(${Math.abs(rounded)}%)` : `${rounded}%`;
    }
  }
}

const TABULAR: CSSProperties = { fontVariantNumeric: "tabular-nums" };

// Label column / trend column widths for every panel table, shared with the
// expand-row chart below so bars line up exactly under their year columns —
// no approximate padding math.
const LABEL_COL_PCT = 22;
const TREND_COL_PCT = 8;

/** Zero-anchored geometry for a set of signed values: how much of the bar
 * track sits above vs. below the zero line. Never min-max-stretch raw
 * signed values — that silently inverts the meaning of an all-negative
 * series (the largest expense would render as the shortest bar). */
function computeZeroGeometry(nums: number[]): { maxPos: number; maxNegAbs: number; posFrac: number } {
  const maxPos = Math.max(0, ...nums);
  const maxNegAbs = Math.max(0, ...nums.map((v) => -v));
  const total = maxPos + maxNegAbs;
  return { maxPos, maxNegAbs, posFrac: total > 0 ? maxPos / total : 0.5 };
}

/** A single bar growing away from a correctly-positioned zero line —
 * upward for positive values, downward for negative ones — instead of a
 * min-max stretch. `height` is the pixel height of the whole track. */
function ZeroAnchoredBar({
  v,
  geom,
  height,
}: {
  v: number | null;
  geom: { maxPos: number; maxNegAbs: number; posFrac: number };
  height: number;
}) {
  const zeroTopPct = geom.posFrac * 100;
  const showZeroLine = geom.maxPos > 0 && geom.maxNegAbs > 0;
  if (v == null) return <div style={{ position: "relative", height }} />;

  let topPct: number;
  let heightPct: number;
  if (v >= 0) {
    const h = geom.maxPos > 0 ? (v / geom.maxPos) * zeroTopPct : 0;
    heightPct = v === 0 ? 0 : Math.max(h, 1.5);
    topPct = zeroTopPct - heightPct;
  } else {
    const negZonePct = 100 - zeroTopPct;
    const h = geom.maxNegAbs > 0 ? (-v / geom.maxNegAbs) * negZonePct : 0;
    heightPct = Math.max(h, 1.5);
    topPct = zeroTopPct;
  }

  return (
    <div style={{ position: "relative", height }}>
      {showZeroLine && (
        <div
          aria-hidden
          style={{ position: "absolute", left: 0, right: 0, top: `${zeroTopPct}%`, height: 1, background: SLATE.rowDivider }}
        />
      )}
      <div
        style={{
          position: "absolute",
          left: "10%",
          right: "10%",
          top: `${topPct}%`,
          height: `${heightPct}%`,
          background: v < 0 ? "var(--down)" : "var(--accent)",
          borderRadius: 2,
        }}
      />
    </div>
  );
}

/** Always-visible per-row trend sparkline (no click required) — the
 * "can I see the shape of this line at a glance" view. Expanding a row
 * shows different information (YoY growth + stats), not a repeat of this. */
function Sparkline({ values }: { values: (number | null)[] }) {
  const nums = values.filter((v): v is number => v != null);
  if (nums.length === 0) {
    return <span className="text-[10px]" style={{ color: SLATE.headerDate }}>—</span>;
  }
  const geom = computeZeroGeometry(nums);
  return (
    <div className="flex items-stretch gap-[2px]" style={{ height: 20 }}>
      {values.map((v, i) => (
        <div key={i} className="flex-1">
          <ZeroAnchoredBar v={v} geom={geom} height={20} />
        </div>
      ))}
    </div>
  );
}

function StatLine({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-2">
      <span className="text-[10px]" style={{ color: SLATE.headerDate }}>
        {label}
      </span>
      <span className="mono text-[10px] font-semibold" style={{ color: SLATE.titleText, ...TABULAR }}>
        {value}
      </span>
    </div>
  );
}

// Bars are a light, recessive fill (the $ amount is already in the row
// above); the line is the one dark, prominent mark in the combo chart,
// since it's the only series that isn't already shown as text elsewhere.
const BAR_POS_COLOR = "#60A5FA";
const BAR_NEG_COLOR = "#F87171";
const LINE_COLOR = "#1E3A8A";
const COMBO_CHART_H = 110;

/** Same zero-anchored geometry as the bars, but returning the pixel Y of
 * a single point (not a bar box) — used to plot the YoY line in the same
 * coordinate space as its own (independent) scale. */
function valueToY(v: number, geom: { maxPos: number; maxNegAbs: number; posFrac: number }, height: number): number {
  const zeroY = geom.posFrac * height;
  if (v >= 0) {
    const frac = geom.maxPos > 0 ? v / geom.maxPos : 0;
    return zeroY - frac * geom.posFrac * height;
  }
  const frac = geom.maxNegAbs > 0 ? -v / geom.maxNegAbs : 0;
  return zeroY + frac * (1 - geom.posFrac) * height;
}

/** First/last non-null, non-zero, same-sign values define the CAGR span
 * — a sign flip (e.g. a loss-making year turning profitable) has no
 * meaningful compound "growth rate", so that still reports "n/a" rather
 * than a misleading number. Magnitude (abs) is what compounds, since a
 * sign is a direction, not a quantity. */
function computeCagr(values: (number | null)[]): { span: number; cagr: number | null } {
  const firstIdx = values.findIndex((v) => v != null && v !== 0);
  let lastIdx = -1;
  for (let i = values.length - 1; i >= 0; i--) {
    if (values[i] != null && values[i] !== 0) {
      lastIdx = i;
      break;
    }
  }
  if (firstIdx < 0 || lastIdx <= firstIdx) return { span: 0, cagr: null };
  const first = values[firstIdx]!;
  const last = values[lastIdx]!;
  const span = lastIdx - firstIdx;
  const sameSign = (first > 0 && last > 0) || (first < 0 && last < 0);
  if (!sameSign) return { span, cagr: null };
  return { span, cagr: Math.pow(Math.abs(last) / Math.abs(first), 1 / span) - 1 };
}

function tooltipText(period: string, v: number | null, growthPct: number | null, format: TearSheetFormat): string {
  const amount = v == null ? "—" : formatFinancialValue(v, format);
  const yoy = growthPct == null ? "—" : `${growthPct >= 0 ? "+" : ""}${growthPct.toFixed(1)}%`;
  return `${period}: ${amount}  |  YoY: ${yoy}`;
}

/** Every bar/point's horizontal anchor is expressed as a fraction (0–100)
 * of the FULL chart width, sized against `maxPeriods` (the company's true
 * "All" history length) rather than the currently-shown period count —
 * so switching 1Y/3Y/5Y/All never changes the bar's own width, only how
 * much of the (wider or narrower) column sits empty beside it. Anchored
 * to each column's right edge (minus a small inset) to land under the
 * right-aligned year number in the table header above, not the column's
 * geometric center. */
function barGeometryPct(i: number, currentN: number, maxPeriods: number) {
  const refColPct = 100 / Math.max(maxPeriods, 1);
  const widthPct = 0.8 * refColPct;
  const insetPct = 0.15 * refColPct;
  const colRightPct = ((i + 1) / currentN) * 100;
  const rightPct = colRightPct - insetPct;
  const leftPct = rightPct - widthPct;
  return { leftPct, widthPct, centerPct: rightPct - widthPct / 2 };
}

/** The bar+line combo chart for one expanded row — bars (primary scale,
 * $ amount) and a YoY% line (its own independent scale) share one plot
 * so both are visible without doubling the row's vertical footprint.
 * Deliberately not axis-labeled on either side: a shared pixel height
 * across two unrelated scales is only meaningful with the line's own
 * point labels, never an implied numeric comparison between the two. */
function ComboChart({
  periods,
  maxPeriods,
  values,
  growth,
  format,
}: {
  periods: string[];
  maxPeriods: number;
  values: (number | null)[];
  growth: (number | null)[];
  format: TearSheetFormat;
}) {
  const n = periods.length;
  const nums = values.filter((v): v is number => v != null);
  const geom = nums.length > 0 ? computeZeroGeometry(nums) : null;
  const growthNums = growth.filter((g): g is number => g != null);
  const growthGeom = growthNums.length > 0 ? computeZeroGeometry(growthNums) : null;

  // Group indices with a real YoY value into contiguous runs so the line
  // breaks across a genuine data gap instead of connecting across it.
  const runs: number[][] = [];
  let current: number[] = [];
  growth.forEach((g, i) => {
    if (g == null) {
      if (current.length) runs.push(current);
      current = [];
    } else {
      current.push(i);
    }
  });
  if (current.length) runs.push(current);

  return (
    <div style={{ position: "relative", height: COMBO_CHART_H, marginTop: 16, marginBottom: 8 }}>
      {periods.map((p, i) => {
        const { leftPct, widthPct } = barGeometryPct(i, n, maxPeriods);
        const v = values[i];
        return (
          <div
            key={p}
            className="absolute inset-y-0"
            style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
            title={tooltipText(p, v, growth[i], format)}
          >
            {v == null || !geom ? (
              <span
                aria-hidden
                className="absolute text-[10px]"
                style={{ left: "50%", top: "50%", color: SLATE.headerDate, transform: "translate(-50%, -50%)" }}
              >
                —
              </span>
            ) : (
              <div
                style={{
                  position: "absolute",
                  left: 0,
                  right: 0,
                  ...(() => {
                    const zeroTopPct = geom.posFrac * 100;
                    let topPct: number;
                    let heightPct: number;
                    if (v >= 0) {
                      const h = geom.maxPos > 0 ? (v / geom.maxPos) * zeroTopPct : 0;
                      heightPct = v === 0 ? 0 : Math.max(h, 1.5);
                      topPct = zeroTopPct - heightPct;
                    } else {
                      const negZonePct = 100 - zeroTopPct;
                      const h = geom.maxNegAbs > 0 ? (-v / geom.maxNegAbs) * negZonePct : 0;
                      heightPct = Math.max(h, 1.5);
                      topPct = zeroTopPct;
                    }
                    return { top: `${topPct}%`, height: `${heightPct}%` };
                  })(),
                  background: v < 0 ? BAR_NEG_COLOR : BAR_POS_COLOR,
                  borderRadius: 2,
                }}
              />
            )}
          </div>
        );
      })}

      {geom && geom.maxPos > 0 && geom.maxNegAbs > 0 && (
        <div
          aria-hidden
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            top: `${geom.posFrac * 100}%`,
            height: 1,
            background: SLATE.rowDivider,
          }}
        />
      )}

      {growthGeom && (
        <svg
          viewBox={`0 0 100 ${COMBO_CHART_H}`}
          preserveAspectRatio="none"
          style={{ position: "absolute", inset: 0, width: "100%", height: "100%", overflow: "visible" }}
        >
          {runs.map((run, ri) => (
            <polyline
              key={ri}
              points={run
                .map((i) => `${barGeometryPct(i, n, maxPeriods).centerPct},${valueToY(growth[i]!, growthGeom, COMBO_CHART_H)}`)
                .join(" ")}
              fill="none"
              stroke={LINE_COLOR}
              strokeWidth={1.5}
              vectorEffect="non-scaling-stroke"
            />
          ))}
        </svg>
      )}

      {growthGeom &&
        growth.map((g, i) => {
          if (g == null) return null;
          const y = valueToY(g, growthGeom, COMBO_CHART_H);
          return (
            <div
              key={i}
              style={{
                position: "absolute",
                left: `${barGeometryPct(i, n, maxPeriods).centerPct}%`,
                top: y,
                width: 5,
                height: 5,
                borderRadius: "50%",
                background: LINE_COLOR,
                transform: "translate(-50%, -50%)",
              }}
            />
          );
        })}
    </div>
  );
}

/** Click-to-expand detail view, shown aligned exactly under the table's
 * year columns via the same CSS Grid column template as the parent
 * table's colgroup (label % + N equal period cols + trend %), so the
 * combo chart below never drifts out from under its header. Shows
 * information NOT already visible in the collapsed row: a bar+line
 * combo (zero-anchored $ bars plus a YoY% line, each on its own scale)
 * and a compact CAGR readout — no repeated value text, no Max/Min
 * (redundant with the bars themselves). */
function ExpandedTrend({
  periods,
  maxPeriods,
  values,
  format,
}: {
  periods: string[];
  maxPeriods: number;
  values: (number | null)[];
  format: TearSheetFormat;
}) {
  const nums = values.filter((v): v is number => v != null);
  if (nums.length === 0) {
    return <p className="px-3 py-3 text-xs" style={{ color: SLATE.headerDate }}>No data available.</p>;
  }

  // Institutional convention: YoY for a cost/expense line (stored
  // negative) tracks how its magnitude changed, not its signed delta —
  // SG&A deepening from (2,858.0) to (3,039.0) is a +6.3% increase in
  // spend, not a negative-over-negative artifact.
  const growth: (number | null)[] = values.map((v, i) => {
    if (i === 0) return null;
    const prev = values[i - 1];
    if (v == null || prev == null || prev === 0) return null;
    return ((Math.abs(v) - Math.abs(prev)) / Math.abs(prev)) * 100;
  });

  const { span, cagr } = computeCagr(values);
  const gridTemplate = `${LABEL_COL_PCT}% repeat(${periods.length}, 1fr) ${TREND_COL_PCT}%`;

  return (
    <div className="px-2 py-3">
      <div style={{ display: "grid", gridTemplateColumns: gridTemplate, alignItems: "center" }}>
        <div className="px-3">
          <div className="flex flex-col gap-1.5">
            <StatLine label={span > 0 ? `${span}Y CAGR` : "CAGR"} value={cagr == null ? "n/a" : `${(cagr * 100).toFixed(1)}%`} />
            <div className="flex items-center gap-1.5">
              <span style={{ display: "inline-block", width: 7, height: 7, borderRadius: 2, background: BAR_POS_COLOR }} />
              <span className="text-[9.5px]" style={{ color: SLATE.headerDate }}>
                Value
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <span style={{ display: "inline-block", width: 7, height: 1.5, background: LINE_COLOR }} />
              <span className="text-[9.5px]" style={{ color: SLATE.headerDate }}>
                YoY &Delta;%
              </span>
            </div>
          </div>
        </div>
        <div style={{ gridColumn: `2 / span ${periods.length}` }}>
          <ComboChart periods={periods} maxPeriods={maxPeriods} values={values} growth={growth} format={format} />
        </div>
        <div />
      </div>
      {/* The line's actual YoY% figures, as plain right-aligned text —
          numbers set directly on the line itself were unreadable at this
          scale, so they live in their own row instead, column-aligned
          the same way the table's own value row is. */}
      <div style={{ display: "grid", gridTemplateColumns: gridTemplate, alignItems: "center" }}>
        <div className="px-3 text-[10px]" style={{ color: SLATE.headerDate }}>
          YoY &Delta;%
        </div>
        {periods.map((p, i) => {
          const g = growth[i];
          return (
            <div
              key={p}
              className="mono px-1 text-right text-[10.5px] font-semibold"
              style={{ color: g == null ? SLATE.headerDate : g >= 0 ? "var(--up)" : "var(--down)", ...TABULAR }}
            >
              {g == null ? "—" : `${g >= 0 ? "+" : ""}${g.toFixed(1)}%`}
            </div>
          );
        })}
        <div />
      </div>
    </div>
  );
}

function PanelTable({
  panelKey,
  panel,
  periods,
  maxPeriods,
  currencyUnit,
  expanded,
  onToggle,
}: {
  panelKey: string;
  panel: TearSheetPanel;
  periods: string[];
  maxPeriods: number;
  currencyUnit: string;
  expanded: Set<string>;
  onToggle: (key: string) => void;
}) {
  const unitBadge = panel.unit === "currency" ? currencyUnit : panel.unit === "percent" ? "%" : null;

  return (
    <div
      className="overflow-hidden rounded-xl bg-white"
      style={{ border: `1px solid ${SLATE.cardBorder}`, boxShadow: SLATE.cardShadow }}
    >
      <div
        className="flex items-center justify-between gap-2 px-4 py-3"
        style={{ borderBottom: `1px solid ${SLATE.headerDivider}` }}
      >
        <span style={{ color: SLATE.titleText, fontSize: 16, fontWeight: 600 }}>{panel.title}</span>
        {unitBadge && (
          <span
            className="rounded-full px-2.5 py-0.5 text-[11px] font-medium"
            style={{ background: SLATE.unitBadgeBg, color: SLATE.unitBadgeText }}
          >
            Unit: {unitBadge}
          </span>
        )}
      </div>
      <div className="overflow-x-auto">
        <table
          className="w-full border-collapse"
          style={{ fontSize: "11px", lineHeight: 1.5, color: SLATE.bodyText, tableLayout: "fixed" }}
        >
          <colgroup>
            <col style={{ width: `${LABEL_COL_PCT}%` }} />
            {periods.map((_, i) => (
              <col key={i} style={{ width: `${(100 - LABEL_COL_PCT - TREND_COL_PCT) / periods.length}%` }} />
            ))}
            <col style={{ width: `${TREND_COL_PCT}%` }} />
          </colgroup>
          <thead>
            <tr>
              <th className="px-3 py-2 pr-2 text-left font-normal" />
              {periods.map((p) => (
                <th
                  key={p}
                  className="px-1 py-2 text-right text-[10.5px] font-medium"
                  style={{ color: SLATE.headerDate, borderBottom: `1px solid ${SLATE.headerDivider}`, ...TABULAR }}
                >
                  {p}
                </th>
              ))}
              <th
                className="px-1 py-2 text-center text-[10px] font-medium"
                style={{ color: SLATE.headerDate, borderBottom: `1px solid ${SLATE.headerDivider}` }}
              >
                Trend
              </th>
            </tr>
          </thead>
          <tbody>
            {panel.rows.map((r, i) => {
              if (r.kind === "spacer") {
                return (
                  <tr key={i} aria-hidden="true">
                    <td colSpan={periods.length + 2} style={{ height: "10px", padding: 0 }} />
                  </tr>
                );
              }
              const rowKey = `${panelKey}:${r.label}`;
              const isOpen = expanded.has(rowKey);
              const isSummary = r.variant === "summary";
              const isPerShare = r.variant === "perShare";
              const firstPerShareRow = isPerShare && panel.rows[i - 1]?.kind === "spacer";
              const rowBg = isOpen ? SLATE.openBg : isSummary ? SLATE.summaryBg : undefined;

              return (
                <Fragment key={i}>
                  <tr
                    onClick={() => onToggle(rowKey)}
                    className="cursor-pointer hover:bg-[#f8fafc]"
                    style={{
                      background: rowBg,
                      borderTop: firstPerShareRow ? `3px double ${SLATE.summaryBorderTop}` : undefined,
                    }}
                  >
                    <td
                      className="px-3 py-1.5 pr-2 text-left align-top"
                      style={{
                        borderBottom: `1px solid ${SLATE.rowDivider}`,
                        fontWeight: isSummary ? 600 : 400,
                        fontStyle: isPerShare ? "italic" : "normal",
                        color: isSummary ? SLATE.titleText : SLATE.bodyText,
                      }}
                    >
                      <span className="inline-flex items-center gap-1">
                        <span
                          aria-hidden
                          className="inline-block text-[10px] text-[var(--muted)] transition-transform"
                          style={{ transform: isOpen ? "rotate(90deg)" : "rotate(0deg)" }}
                        >
                          ▸
                        </span>
                        <span className="truncate">{r.label}</span>
                      </span>
                    </td>
                    {r.values.map((v, j) => (
                      <td
                        key={j}
                        className="px-1 py-1.5 text-right align-top"
                        style={{
                          borderBottom: `1px solid ${SLATE.rowDivider}`,
                          fontWeight: isSummary ? 600 : 400,
                          fontStyle: isPerShare ? "italic" : "normal",
                          color: isSummary ? SLATE.titleText : SLATE.bodyText,
                          ...TABULAR,
                        }}
                      >
                        {formatFinancialValue(v, r.format)}
                      </td>
                    ))}
                    <td
                      className="px-1 py-1.5 align-middle"
                      style={{ borderBottom: `1px solid ${SLATE.rowDivider}` }}
                    >
                      <Sparkline values={r.values} />
                    </td>
                  </tr>
                  {isOpen && (
                    <tr>
                      <td
                        colSpan={periods.length + 2}
                        style={{ padding: 0, background: "#ffffff", borderBottom: `1px solid ${SLATE.rowDivider}` }}
                      >
                        <ExpandedTrend periods={periods} maxPeriods={maxPeriods} values={r.values} format={r.format} />
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const RANGE_OPTIONS: { label: string; years: number | "all" }[] = [
  { label: "1Y", years: 1 },
  { label: "3Y", years: 3 },
  { label: "5Y", years: 5 },
  { label: "All", years: "all" },
];

function panelToSheet(panel: TearSheetPanel, periods: string[], currencyUnit: string): ExportSheet {
  const unitSuffix = panel.unit === "currency" ? ` (${currencyUnit})` : panel.unit === "percent" ? " (%)" : "";
  const rows: (string | number | null)[][] = [[`${panel.title}${unitSuffix}`, ...periods]];
  for (const r of panel.rows) {
    if (r.kind === "spacer") {
      rows.push([]);
      continue;
    }
    rows.push([r.label, ...r.values.map((v) => formatFinancialValue(v, r.format))]);
  }
  return { name: panel.title, rows };
}

function buildExportSheets(data: TearSheetData): ExportSheet[] {
  return [
    panelToSheet(data.profitModel, data.periods, data.currencyUnit),
    panelToSheet(data.balanceSheet, data.periods, data.currencyUnit),
    panelToSheet(data.growthMargins, data.periods, data.currencyUnit),
    panelToSheet(data.ratios, data.periods, data.currencyUnit),
    panelToSheet(data.cashFlow, data.periods, data.currencyUnit),
    panelToSheet(data.valuation, data.periods, data.currencyUnit),
  ];
}

/** Sell-side "tear sheet" financials grid — six panels (Profit Model /
 * Balance Sheet / Growth & Margins / Ratios / Cash Flow Statement /
 * Valuation) stacked full-width, one per row, built entirely from this
 * company's own real historical data (see tear-sheet-data.ts) — no
 * forecasts, no invented figures. Full width (rather than a 2-column
 * grid) so the period columns have enough room not to crowd the numbers
 * at 5+ years of history. Each panel is its own white card on a
 * neutral slate grid (no zebra striping — just hairline row dividers and
 * a hover highlight), broker-dashboard style. Subtotal rows (EBITDA, Net
 * income, Total assets, ...) are bolded and shaded; per-share figures
 * (EPS, DPS, BVPS) are set off in italic below a double rule since
 * they're a different unit than the $ lines above. A toolbar above the
 * grid offers a US$ mn/bn unit toggle and a 1Y/3Y/5Y/All range filter —
 * both are pure client-side reslices of the same fetched data, not a
 * second request. A rightmost "Trend" column shows an always-visible
 * zero-anchored sparkline per row, no click required. Clicking a row
 * expands a detail view — aligned to the same year columns via a shared
 * colgroup — with a zero-anchored value-bar chart, a YoY growth-%
 * small multiple, and a CAGR/Max/Min stats panel; any number of rows
 * can be open at once. All bar geometry grows away from a correctly
 * positioned zero line (never a min-max stretch of signed values, which
 * would invert an all-negative series). Export CSV/XLSX buttons download
 * exactly what's currently shown (same range/unit selection), one sheet
 * per panel. */
export function TearSheet({ data, ticker }: { data: TearSheetData; ticker?: string }) {
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [unit, setUnit] = useState<"mn" | "bn">("mn");
  const [range, setRange] = useState<number | "all">(5);

  const shown = useMemo(() => {
    const sliced = sliceTearSheet(data, range);
    return unit === "bn" ? rescaleTearSheetToBillions(sliced) : sliced;
  }, [data, range, unit]);

  const exportBaseName = `${ticker ?? "tear-sheet"}-financial-summary`;

  const panels: [string, TearSheetPanel][] = [
    ["profit", shown.profitModel],
    ["balance", shown.balanceSheet],
    ["growth", shown.growthMargins],
    ["ratios", shown.ratios],
    ["cashflow", shown.cashFlow],
    ["valuation", shown.valuation],
  ];

  const allKeys = panels.flatMap(([panelKey, panel]) =>
    panel.rows.filter((r): r is Extract<TearSheetRow, { kind: "data" }> => r.kind === "data").map((r) => `${panelKey}:${r.label}`)
  );

  function toggle(key: string) {
    setExpanded((cur) => {
      const next = new Set(cur);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex overflow-hidden rounded-full" style={{ border: `1px solid ${SLATE.cardBorder}` }}>
            {RANGE_OPTIONS.map((opt) => (
              <button
                key={opt.label}
                type="button"
                onClick={() => setRange(opt.years)}
                className="px-3 py-1 text-xs font-semibold"
                style={{
                  background: range === opt.years ? "var(--accent)" : "#ffffff",
                  color: range === opt.years ? "#ffffff" : SLATE.bodyText,
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <div className="flex overflow-hidden rounded-full" style={{ border: `1px solid ${SLATE.cardBorder}` }}>
            {(["mn", "bn"] as const).map((u) => (
              <button
                key={u}
                type="button"
                onClick={() => setUnit(u)}
                className="px-3 py-1 text-xs font-semibold"
                style={{
                  background: unit === u ? "var(--accent)" : "#ffffff",
                  color: unit === u ? "#ffffff" : SLATE.bodyText,
                }}
              >
                US$ {u}
              </button>
            ))}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={(e) => {
              setExpanded(new Set(allKeys));
              e.currentTarget.blur();
            }}
            className="rounded-full border border-[var(--border-strong)] bg-[var(--panel)] px-3 py-1 text-xs font-semibold text-[var(--ink)] hover:bg-[var(--accent)] hover:text-white"
          >
            Expand all
          </button>
          <button
            type="button"
            onClick={(e) => {
              setExpanded(new Set());
              e.currentTarget.blur();
            }}
            className="rounded-full border border-[var(--border-strong)] bg-[var(--panel)] px-3 py-1 text-xs font-semibold text-[var(--ink)] hover:bg-[var(--accent)] hover:text-white"
          >
            Collapse all
          </button>
          <button
            type="button"
            onClick={(e) => {
              downloadCsv(`${exportBaseName}.csv`, buildExportSheets(shown));
              e.currentTarget.blur();
            }}
            className="rounded-full border border-[var(--border-strong)] bg-[var(--panel)] px-3 py-1 text-xs font-semibold text-[var(--ink)] hover:bg-[var(--accent)] hover:text-white"
          >
            Export CSV
          </button>
          <button
            type="button"
            onClick={(e) => {
              downloadXlsx(`${exportBaseName}.xlsx`, buildExportSheets(shown));
              e.currentTarget.blur();
            }}
            className="rounded-full border border-[var(--border-strong)] bg-[var(--panel)] px-3 py-1 text-xs font-semibold text-[var(--ink)] hover:bg-[var(--accent)] hover:text-white"
          >
            Export XLSX
          </button>
        </div>
      </div>
      <div className="flex flex-col gap-5">
        {panels.map(([key, panel]) => (
          <PanelTable
            key={key}
            panelKey={key}
            panel={panel}
            periods={shown.periods}
            maxPeriods={data.periods.length}
            currencyUnit={shown.currencyUnit}
            expanded={expanded}
            onToggle={toggle}
          />
        ))}
      </div>
    </div>
  );
}

export type { TearSheetRow };
