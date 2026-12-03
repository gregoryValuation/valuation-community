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

// Scoped "modern financial dashboard" slate palette for this component —
// deliberately its own system (not the site's navy tokens), matching a
// Bloomberg/IBKR-style neutral grid rather than the site's editorial look.
const SLATE = {
  cardBorder: "#E2E8F0",
  cardShadow: "0 1px 3px rgba(15, 23, 42, 0.04)",
  titleText: "#0F172A",
  headerDate: "#64748B",
  bodyText: "#334155",
  summaryBg: "#F8FAFC",
  summaryBorderTop: "#CBD5E1",
  rowDivider: "#F1F5F9",
  headerDivider: "#E2E8F0",
  unitBadgeBg: "#F1F5F9",
  unitBadgeText: "#64748B",
  openBg: "#F1F5F9",
};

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

/** Compact moomoo/IBKR-style bar chart shown inline when a row is
 * clicked — plain CSS bars, not another lightweight-charts instance,
 * since this is a small per-row detail view, not a pannable chart. */
function MiniBarChart({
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
    return <p className="px-2 py-3 text-xs text-[var(--muted)]">No data available.</p>;
  }
  const max = Math.max(...nums, 0);
  const min = Math.min(...nums, 0);
  const range = max - min || 1;

  return (
    <div className="flex items-end gap-3 px-2 py-3" style={{ height: 120 }}>
      {periods.map((p, i) => {
        const v = values[i];
        const barHeightPct = v == null ? 0 : Math.max(((v - min) / range) * 100, 2);
        const isNeg = v != null && v < 0;
        return (
          <div key={p} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
            <span className="text-[10px]" style={{ color: SLATE.bodyText, ...TABULAR }}>
              {v == null ? "" : formatFinancialValue(v, format)}
            </span>
            <div className="flex w-full flex-1 items-end">
              <div
                className="w-full rounded-t"
                style={{
                  height: `${barHeightPct}%`,
                  background: isNeg ? "var(--down)" : "var(--accent)",
                }}
              />
            </div>
            <span className="mono text-[10px] text-[var(--muted)]">{p}</span>
          </div>
        );
      })}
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
            <col style={{ width: "26%" }} />
            {periods.map((_, i) => (
              <col key={i} style={{ width: `${74 / periods.length}%` }} />
            ))}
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
            </tr>
          </thead>
          <tbody>
            {panel.rows.map((r, i) => {
              if (r.kind === "spacer") {
                return (
                  <tr key={i} aria-hidden="true">
                    <td colSpan={periods.length + 1} style={{ height: "10px", padding: 0 }} />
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
                  </tr>
                  {isOpen && (
                    <tr>
                      <td
                        colSpan={periods.length + 1}
                        style={{ padding: 0, background: "#ffffff", borderBottom: `1px solid ${SLATE.rowDivider}` }}
                      >
                        <MiniBarChart periods={periods} values={r.values} format={r.format} />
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
 * second request. Click any row to expand an inline bar chart of that
 * line across the shown years; any number of rows can be open at once.
 * Export CSV/XLSX buttons download exactly what's currently shown
 * (same range/unit selection), one sheet per panel. */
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
            onClick={() => setExpanded(new Set(allKeys))}
            className="rounded-full border border-[var(--border-strong)] bg-[var(--panel)] px-3 py-1 text-xs font-semibold text-[var(--ink)] hover:bg-[var(--accent)] hover:text-white"
          >
            Expand all
          </button>
          <button
            type="button"
            onClick={() => setExpanded(new Set())}
            className="rounded-full border border-[var(--border-strong)] bg-[var(--panel)] px-3 py-1 text-xs font-semibold text-[var(--ink)] hover:bg-[var(--accent)] hover:text-white"
          >
            Collapse all
          </button>
          <button
            type="button"
            onClick={() => downloadCsv(`${exportBaseName}.csv`, buildExportSheets(shown))}
            className="rounded-full border border-[var(--border-strong)] bg-[var(--panel)] px-3 py-1 text-xs font-semibold text-[var(--ink)] hover:bg-[var(--accent)] hover:text-white"
          >
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => downloadXlsx(`${exportBaseName}.xlsx`, buildExportSheets(shown))}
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
