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

/** Click-to-expand detail view, shown aligned exactly under the table's
 * year columns (same colgroup percentages as the parent table) so bars
 * never drift out from under their header. Shows information NOT already
 * visible in the collapsed row: a correctly zero-anchored value-bar chart
 * (no repeated value labels — those are in the row above), a YoY growth-%
 * small multiple (kept as its own pane rather than a dual-axis overlay),
 * and a compact CAGR/Max/Min stats panel tucked into the label column's
 * own width. */
function ExpandedTrend({
  periods,
  values,
  format,
}: {
  periods: string[];
  values: (number | null)[];
  format: TearSheetFormat;
}) {
  const nums = values.filter((v): v is number => v != null);
  if (nums.length === 0) {
    return <p className="px-3 py-3 text-xs" style={{ color: SLATE.headerDate }}>No data available.</p>;
  }
  const geom = computeZeroGeometry(nums);

  const growth: (number | null)[] = values.map((v, i) => {
    if (i === 0) return null;
    const prev = values[i - 1];
    if (v == null || prev == null || prev === 0) return null;
    return ((v - prev) / Math.abs(prev)) * 100;
  });
  const growthNums = growth.filter((g): g is number => g != null);
  const growthGeom = growthNums.length > 0 ? computeZeroGeometry(growthNums) : null;

  const firstIdx = values.findIndex((v) => v != null);
  const lastIdx = values.length - 1 - [...values].reverse().findIndex((v) => v != null);
  const first = firstIdx >= 0 ? values[firstIdx] : null;
  const last = lastIdx >= 0 ? values[lastIdx] : null;
  const span = lastIdx - firstIdx;
  const cagr = first != null && last != null && first > 0 && last > 0 && span > 0 ? Math.pow(last / first, 1 / span) - 1 : null;
  const max = Math.max(...nums);
  const min = Math.min(...nums);

  return (
    <div className="px-2 py-3">
      <table className="w-full border-collapse" style={{ tableLayout: "fixed" }}>
        <colgroup>
          <col style={{ width: `${LABEL_COL_PCT}%` }} />
          {periods.map((_, i) => (
            <col key={i} style={{ width: `${(100 - LABEL_COL_PCT - TREND_COL_PCT) / periods.length}%` }} />
          ))}
          <col style={{ width: `${TREND_COL_PCT}%` }} />
        </colgroup>
        <tbody>
          <tr>
            <td className="px-3 align-middle">
              <div className="flex flex-col gap-1">
                <StatLine label={span > 0 ? `${span}Y CAGR` : "CAGR"} value={cagr == null ? "n/a" : `${(cagr * 100).toFixed(1)}%`} />
                <StatLine label="Max" value={formatFinancialValue(max, format)} />
                <StatLine label="Min" value={formatFinancialValue(min, format)} />
              </div>
            </td>
            {periods.map((p, i) => (
              <td key={p} className="px-1 align-bottom">
                <ZeroAnchoredBar v={values[i]} geom={geom} height={64} />
              </td>
            ))}
            <td />
          </tr>
          <tr>
            <td className="px-3 pt-1 text-[10px]" style={{ color: SLATE.headerDate }}>
              Value
            </td>
            {periods.map((p) => (
              <td key={p} className="mono px-1 pt-1 text-center text-[10px]" style={{ color: SLATE.headerDate }}>
                {p}
              </td>
            ))}
            <td />
          </tr>
          {growthGeom && (
            <>
              <tr aria-hidden="true">
                <td colSpan={periods.length + 2} style={{ height: 10, padding: 0 }} />
              </tr>
              <tr>
                <td className="px-3 text-[10px]" style={{ color: SLATE.headerDate }}>
                  YoY &Delta;%
                </td>
                {periods.map((p, i) => (
                  <td key={p} className="px-1 align-middle">
                    <ZeroAnchoredBar v={growth[i]} geom={growthGeom} height={28} />
                  </td>
                ))}
                <td />
              </tr>
              <tr>
                <td />
                {periods.map((p, i) => (
                  <td key={p} className="mono px-1 pb-1 text-center text-[9px]" style={{ color: SLATE.headerDate }}>
                    {growth[i] == null ? "" : `${growth[i]! >= 0 ? "+" : ""}${Math.round(growth[i]!)}%`}
                  </td>
                ))}
                <td />
              </tr>
            </>
          )}
        </tbody>
      </table>
    </div>
  );
}

function PanelTable({
  panelKey,
  panel,
  periods,
  currencyUnit,
  expanded,
  onToggle,
}: {
  panelKey: string;
  panel: TearSheetPanel;
  periods: string[];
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
                        <ExpandedTrend periods={periods} values={r.values} format={r.format} />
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
