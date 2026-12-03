"use client";

import { Fragment, useState, type CSSProperties } from "react";
import type { TearSheetData, TearSheetFormat, TearSheetPanel, TearSheetRow } from "./tear-sheet-data";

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
const HEADER_BLUE = "#e7f0fb";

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
            <span className="text-[10px]" style={TABULAR}>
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
  const title = panel.usesCurrency ? `${panel.title} (${currencyUnit})` : panel.title;

  return (
    <div className="card-soft overflow-hidden bg-[var(--panel)]">
      <div className="px-4 py-2.5" style={{ background: HEADER_BLUE }}>
        <span className="text-[12.5px] font-bold text-[var(--accent)]">{title}</span>
      </div>
      <div className="overflow-x-auto">
        <table
          className="w-full border-collapse"
          style={{
            fontFamily: "Arial, Helvetica, -apple-system, sans-serif",
            fontSize: "11.5px",
            lineHeight: 1.55,
            color: "var(--ink)",
            tableLayout: "fixed",
          }}
        >
          <colgroup>
            <col style={{ width: "38%" }} />
            {periods.map((_, i) => (
              <col key={i} style={{ width: `${62 / periods.length}%` }} />
            ))}
          </colgroup>
          <thead>
            <tr style={{ background: "var(--panel-hover)" }}>
              <th className="px-4 py-1.5 pr-2 text-left font-semibold text-[var(--muted)]" />
              {periods.map((p) => (
                <th
                  key={p}
                  className="px-1 py-1.5 text-right font-semibold text-[var(--muted)]"
                  style={{ borderBottom: "1px solid var(--border)", ...TABULAR }}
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
              const zebra = i % 2 === 0 ? "var(--panel)" : "var(--panel-hover)";
              return (
                <Fragment key={i}>
                  <tr
                    onClick={() => onToggle(rowKey)}
                    className="cursor-pointer"
                    style={{ background: isOpen ? HEADER_BLUE : zebra }}
                  >
                    <td
                      className="px-4 py-1.5 pr-2 text-left align-top"
                      style={{ borderBottom: "1px solid var(--border)" }}
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <span
                          aria-hidden
                          className="inline-block text-[11px] text-[var(--muted)] transition-transform"
                          style={{ transform: isOpen ? "rotate(90deg)" : "rotate(0deg)" }}
                        >
                          ▸
                        </span>
                        {r.label}
                      </span>
                    </td>
                    {r.values.map((v, j) => (
                      <td
                        key={j}
                        className="px-1 py-1.5 text-right align-top"
                        style={{ borderBottom: "1px solid var(--border)", ...TABULAR }}
                      >
                        {formatFinancialValue(v, r.format)}
                      </td>
                    ))}
                  </tr>
                  {isOpen && (
                    <tr>
                      <td
                        colSpan={periods.length + 1}
                        style={{ padding: 0, background: "var(--panel)", borderBottom: "1px solid var(--border)" }}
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

/** Sell-side "tear sheet" financials grid — six panels (Profit model /
 * Balance sheet / Growth & margins / Ratios / Cash flow / Valuation) in a
 * 2-column x 3-row grid, built entirely from this company's own real
 * historical data (see tear-sheet-data.ts) — no forecasts, no invented
 * figures. Each panel is its own card-soft card with a light-blue header
 * bar and zebra-striped rows, broker/bank-dashboard style (think IBKR)
 * rather than a flat printed-note table. Click any row to expand an
 * inline bar chart of that line across the shown years — any number of
 * rows can be open at once, with an Expand all / Collapse all shortcut
 * above the grid. DOM order profit/balance/growth/ratios/cashflow/
 * valuation fills the grid row-major, so it degrades to the same reading
 * order on a single mobile column. */
export function TearSheet({ data }: { data: TearSheetData }) {
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  const panels: [string, TearSheetPanel][] = [
    ["profit", data.profitModel],
    ["balance", data.balanceSheet],
    ["growth", data.growthMargins],
    ["ratios", data.ratios],
    ["cashflow", data.cashFlow],
    ["valuation", data.valuation],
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
      <div className="mb-4 flex justify-end gap-2">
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
      </div>
      <div className="grid grid-cols-1 gap-y-5 lg:grid-cols-2 lg:gap-x-8">
        {panels.map(([key, panel]) => (
          <PanelTable
            key={key}
            panelKey={key}
            panel={panel}
            periods={data.periods}
            currencyUnit={data.currencyUnit}
            expanded={expanded}
            onToggle={toggle}
          />
        ))}
      </div>
    </div>
  );
}

export type { TearSheetRow };
