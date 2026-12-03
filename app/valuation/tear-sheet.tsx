import type { CSSProperties } from "react";
import type { TearSheetData, TearSheetFormat, TearSheetPanel } from "./tear-sheet-data";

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

function PanelTable({
  panel,
  periods,
  currencyUnit,
}: {
  panel: TearSheetPanel;
  periods: string[];
  currencyUnit: string;
}) {
  const title = panel.usesCurrency ? `${panel.title} (${currencyUnit})` : panel.title;

  return (
    <div className="overflow-x-auto">
      <table
        className="w-full border-collapse"
        style={{
          fontFamily: "Arial, Helvetica, -apple-system, sans-serif",
          fontSize: "11.5px",
          lineHeight: 1.35,
          color: "#000000",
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
          <tr>
            <th
              className="px-0 py-1 pr-2 text-left font-normal"
              style={{ borderTop: "1.5px solid #000000", borderBottom: "1.5px solid #000000" }}
            >
              {title}
            </th>
            {periods.map((p) => (
              <th
                key={p}
                className="px-1 py-1 text-right font-normal"
                style={{ borderTop: "1.5px solid #000000", borderBottom: "1.5px solid #000000", ...TABULAR }}
              >
                {p}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {panel.rows.map((r, i) =>
            r.kind === "spacer" ? (
              <tr key={i} aria-hidden="true">
                <td colSpan={periods.length + 1} style={{ height: "9px", padding: 0 }} />
              </tr>
            ) : (
              <tr key={i}>
                <td className="px-0 py-[1px] pr-2 text-left align-top">{r.label}</td>
                {r.values.map((v, j) => (
                  <td key={j} className="px-1 py-[1px] text-right align-top" style={TABULAR}>
                    {formatFinancialValue(v, r.format)}
                  </td>
                ))}
              </tr>
            )
          )}
        </tbody>
      </table>
    </div>
  );
}

/** Institutional sell-side research-note style "tear sheet" — six panels
 * (Profit model / Balance sheet / Growth & margins / Ratios / Cash flow /
 * Valuation) in a 2-column x 3-row grid, deliberately flat (no card
 * chrome — sits on the page's own background instead of a white card)
 * rather than matching the rest of the site's navy design system — that's
 * the point of the format. DOM order
 * profit/balance/growth/ratios/cashflow/valuation fills the grid
 * row-major, so it degrades to the same reading order on a single
 * mobile column. */
export function TearSheet({ data }: { data: TearSheetData }) {
  const panels: TearSheetPanel[] = [
    data.profitModel,
    data.balanceSheet,
    data.growthMargins,
    data.ratios,
    data.cashFlow,
    data.valuation,
  ];

  return (
    <div className="p-6" style={{ background: "var(--background)" }}>
      <div className="grid grid-cols-1 gap-y-5 lg:grid-cols-2 lg:gap-x-8">
        {panels.map((panel, i) => (
          <PanelTable key={i} panel={panel} periods={data.periods} currencyUnit={data.currencyUnit} />
        ))}
      </div>
    </div>
  );
}
