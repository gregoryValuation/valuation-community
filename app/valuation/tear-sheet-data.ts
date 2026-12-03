// Data layer for the "Financial Summary Tear Sheet" — a sell-side
// research-note style 6-panel grid (Profit model / Balance sheet /
// Growth & margins / Ratios / Cash flow / Valuation). Kept structurally
// decoupled from the rendering component so it can later be fed by a
// real projection model or an API response instead of this illustrative
// sample set.

export type TearSheetFormat = "money" | "perShare" | "pctGrowth" | "pctRatio" | "multiple" | "days";

export type TearSheetRow =
  | { kind: "data"; label: string; format: TearSheetFormat; values: (number | null)[] }
  | { kind: "spacer" };

export type TearSheetPanel = {
  title: string;
  /** Whether `(${currencyUnit})` is appended to the title — true for the
   * three $-denominated statements, false for the %/ratio/multiple panels. */
  usesCurrency: boolean;
  rows: TearSheetRow[];
};

export type TearSheetData = {
  currencyUnit: string;
  periods: string[];
  profitModel: TearSheetPanel;
  balanceSheet: TearSheetPanel;
  growthMargins: TearSheetPanel;
  ratios: TearSheetPanel;
  cashFlow: TearSheetPanel;
  valuation: TearSheetPanel;
};

function row(label: string, format: TearSheetFormat, values: (number | null)[]): TearSheetRow {
  return { kind: "data", label, format, values };
}
const SPACER: TearSheetRow = { kind: "spacer" };

// A self-contained, fully tied-out illustrative dataset (not any real
// company's reported or forecast figures): revenue/cost build-up reconciles
// to EBITDA/EBIT/net income; the balance sheet balances
// (Total assets = Total liabilities & equity) in every period; cash flow
// sub-totals sum correctly and the Total cash flow row reconciles to the
// period-over-period change in the Cash & equivalents balance.
export const DEFAULT_TEAR_SHEET_DATA: TearSheetData = {
  currencyUnit: "US$ mn",
  periods: ["12/25", "12/26E", "12/27E", "12/28E"],

  profitModel: {
    title: "Profit model",
    usesCurrency: true,
    rows: [
      row("Total revenue", "money", [10000.0, 10800.0, 11600.0, 12500.0]),
      row("Cost of goods sold", "money", [-4000.0, -4320.0, -4640.0, -5000.0]),
      row("SG&A", "money", [-1800.0, -1940.0, -2080.0, -2240.0]),
      row("R&D", "money", [-700.0, -750.0, -800.0, -860.0]),
      row("Other operating profit/(expense)", "money", [-50.0, -50.0, -55.0, -60.0]),
      row("EBITDA", "money", [3450.0, 3740.0, 4025.0, 4340.0]),
      row("Depreciation & amortization", "money", [-600.0, -640.0, -680.0, -720.0]),
      row("EBIT", "money", [2850.0, 3100.0, 3345.0, 3620.0]),
      SPACER,
      row("Interest income", "money", [40.0, 45.0, 50.0, 55.0]),
      row("Interest expense", "money", [-120.0, -115.0, -110.0, -105.0]),
      row("Income/(loss) from uncons. subs.", "money", [null, null, null, null]),
      row("Others", "money", [10.0, 5.0, 5.0, 5.0]),
      row("Pretax profits", "money", [2780.0, 3035.0, 3290.0, 3575.0]),
      row("Income tax", "money", [-556.0, -607.0, -658.0, -715.0]),
      row("Minorities", "money", [-20.0, -22.0, -24.0, -26.0]),
      SPACER,
      row("Net income pre-preferred dividends", "money", [2204.0, 2406.0, 2608.0, 2834.0]),
      row("Preferred dividends", "money", [null, null, null, null]),
      row("Net income (pre-exceptionals)", "money", [2204.0, 2406.0, 2608.0, 2834.0]),
      row("Post-tax exceptionals", "money", [null, null, null, null]),
      row("Net income", "money", [2204.0, 2406.0, 2608.0, 2834.0]),
      SPACER,
      row("EPS (basic, pre-except)", "perShare", [2.2, 2.43, 2.66, 2.92]),
      row("EPS (basic, post-except)", "perShare", [2.2, 2.43, 2.66, 2.92]),
      row("EPS (diluted, post-except)", "perShare", [2.18, 2.41, 2.63, 2.89]),
      row("DPS", "perShare", [0.7, 0.75, 0.8, 0.85]),
      row("Dividend payout ratio (%)", "pctRatio", [32, 31, 30, 29]),
      row("Free cash flow yield (%)", "pctRatio", [9, 10, 11, 12]),
    ],
  },

  balanceSheet: {
    title: "Balance sheet",
    usesCurrency: true,
    rows: [
      row("Cash & equivalents", "money", [3200.0, 3550.0, 3900.0, 4300.0]),
      row("Accounts receivable", "money", [1200.0, 1296.0, 1392.0, 1500.0]),
      row("Inventory", "money", [800.0, 864.0, 928.0, 1000.0]),
      row("Other current assets", "money", [300.0, 300.0, 300.0, 300.0]),
      row("Total current assets", "money", [5500.0, 6010.0, 6520.0, 7100.0]),
      row("Net PP&E", "money", [4000.0, 4200.0, 4400.0, 4600.0]),
      row("Net intangibles", "money", [900.0, 850.0, 800.0, 750.0]),
      row("Total investments", "money", [600.0, 620.0, 640.0, 660.0]),
      row("Other long-term assets", "money", [400.0, 400.0, 400.0, 400.0]),
      row("Total assets", "money", [11400.0, 12080.0, 12760.0, 13510.0]),
      SPACER,
      row("Accounts payable", "money", [900.0, 972.0, 1044.0, 1125.0]),
      row("Short-term debt", "money", [500.0, 500.0, 500.0, 500.0]),
      row("Other current liabilities", "money", [600.0, 600.0, 600.0, 600.0]),
      row("Total current liabilities", "money", [2000.0, 2072.0, 2144.0, 2225.0]),
      row("Long-term debt", "money", [2000.0, 1900.0, 1800.0, 1700.0]),
      row("Other long-term liabilities", "money", [500.0, 500.0, 500.0, 500.0]),
      row("Total long-term liabilities", "money", [2500.0, 2400.0, 2300.0, 2200.0]),
      row("Total liabilities", "money", [4500.0, 4472.0, 4444.0, 4425.0]),
      SPACER,
      row("Preferred shares", "money", [null, null, null, null]),
      row("Total common equity", "money", [6600.0, 7278.0, 7956.0, 8695.0]),
      row("Minority interest", "money", [300.0, 330.0, 360.0, 390.0]),
      row("Total liabilities & equity", "money", [11400.0, 12080.0, 12760.0, 13510.0]),
      SPACER,
      row("BVPS", "perShare", [6.6, 7.35, 8.12, 8.96]),
    ],
  },

  growthMargins: {
    title: "Growth & margins (%)",
    usesCurrency: false,
    rows: [
      row("Sales growth", "pctGrowth", [null, 8, 7, 8]),
      row("EBITDA growth", "pctGrowth", [null, 8, 8, 8]),
      row("EBIT growth", "pctGrowth", [null, 9, 8, 8]),
      row("Net income growth", "pctGrowth", [null, 9, 8, 9]),
      row("EPS growth", "pctGrowth", [null, 10, 9, 10]),
      row("Gross margin", "pctRatio", [60, 60, 60, 60]),
      row("EBITDA margin", "pctRatio", [null, 35, 35, 35]),
      row("EBIT margin", "pctRatio", [29, 29, 29, 29]),
    ],
  },

  ratios: {
    title: "Ratios",
    usesCurrency: false,
    rows: [
      row("CROCI (%)", "pctRatio", [22, 23, 23, 24]),
      row("ROE (%)", "pctRatio", [33, 33, 33, 33]),
      row("ROA (%)", "pctRatio", [19, 20, 20, 21]),
      row("ROACE (%)", "pctRatio", [24, 25, 25, 26]),
      row("Inventory days", "days", [null, null, 73.0, 73.0]),
      row("Receivables days", "days", [null, null, 43.8, 43.8]),
      row("Payable days", "days", [null, null, 82.1, 82.1]),
      row("Net debt/equity (%)", "pctRatio", [-11, -16, -20, -24]),
      row("Interest cover - EBIT (X)", "multiple", [23.8, 27.0, 30.4, 34.5]),
    ],
  },

  cashFlow: {
    title: "Cash flow statement",
    usesCurrency: true,
    rows: [
      row("Net income pre-preferred dividends", "money", [2204.0, 2406.0, 2608.0, 2834.0]),
      row("D&A add-back", "money", [600.0, 640.0, 680.0, 720.0]),
      row("Minorities interests add-back", "money", [20.0, 22.0, 24.0, 26.0]),
      row("Net (inc)/dec working capital", "money", [-120.0, -150.0, -130.0, -140.0]),
      row("Other operating cash flow", "money", [30.0, 20.0, 15.0, 10.0]),
      row("Cash flow from operations", "money", [2734.0, 2938.0, 3197.0, 3450.0]),
      SPACER,
      row("Capital expenditures", "money", [-650.0, -700.0, -750.0, -800.0]),
      row("Acquisitions", "money", [null, null, -50.0, null]),
      row("Divestitures", "money", [null, 20.0, null, null]),
      row("Others", "money", [-10.0, null, null, -5.0]),
      row("Cash flow from investments", "money", [-660.0, -680.0, -800.0, -805.0]),
      SPACER,
      row("Dividends paid (common & pref)", "money", [-700.0, -743.0, -784.0, -825.0]),
      row("Inc/(dec) in debt", "money", [-100.0, -100.0, -100.0, -100.0]),
      row("Common stock issuance (repurchase)", "money", [-200.0, -210.0, -220.0, -230.0]),
      row("Other financing cash flows", "money", [-774.0, -855.0, -943.0, -1090.0]),
      row("Cash flow from financing", "money", [-1774.0, -1908.0, -2047.0, -2245.0]),
      row("Total cash flow", "money", [300.0, 350.0, 350.0, 400.0]),
    ],
  },

  valuation: {
    title: "Valuation",
    usesCurrency: false,
    rows: [
      row("P/E (analyst) (X)", "multiple", [10.0, 9.1, 8.3, 7.5]),
      row("P/B (X)", "multiple", [3.3, 3.0, 2.7, 2.5]),
      row("EV/EBITDA (X)", "multiple", [6.3, 5.6, 5.0, 4.5]),
      row("EV/GCI (X)", "multiple", [1.9, 1.7, 1.6, 1.5]),
      row("Dividend yield (%)", "pctRatio", [3, 3, 4, 4]),
    ],
  },
};
