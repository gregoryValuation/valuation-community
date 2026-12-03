// Data layer for the "Financial Summary Tear Sheet" — a sell-side
// research-note style 6-panel grid (Profit model / Balance sheet /
// Growth & margins / Ratios / Cash flow / Valuation), built entirely from
// the company's own already-fetched real SEC/market data — no forecasts,
// no invented line items. Any account the underlying data doesn't support
// for a given company is simply left out of the panel rather than shown
// with fabricated numbers.

import type { FiscalSeries, HistoricalRatios, HistoricalMultiples, ReturnsAndLeverage } from "./types";

export type TearSheetFormat = "money" | "perShare" | "pctGrowth" | "pctRatio" | "multiple" | "days";

export type TearSheetRow =
  | {
      kind: "data";
      label: string;
      format: TearSheetFormat;
      values: (number | null)[];
      /** "summary" = a subtotal/bottom-line account (EBITDA, Net income,
       * Total assets, ...) — bolded and shaded to read as a checkpoint.
       * "perShare" = a per-share/ratio figure in a different unit than the
       * dollar lines above it (EPS, DPS, BVPS) — set off in italic. */
      variant?: "summary" | "perShare";
    }
  | { kind: "spacer" };

export type TearSheetPanel = {
  title: string;
  /** Drives the small unit badge next to the title — "currency" shows the
   * live currencyUnit (US$ mn/bn), "percent" shows "%". Omitted for panels
   * that mix units (Ratios, Valuation) since one badge couldn't describe
   * the whole table. */
  unit?: "currency" | "percent";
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

function row(
  label: string,
  format: TearSheetFormat,
  values: (number | null)[],
  variant?: "summary" | "perShare"
): TearSheetRow {
  return { kind: "data", label, format, values, variant };
}
const SPACER: TearSheetRow = { kind: "spacer" };

/** Keeps a row out of the panel entirely when every period is null — a
 * company with no reported figure for that account (e.g. no minority
 * interest) shouldn't render a permanently-blank line. */
function dataRows(...candidates: (TearSheetRow | null)[]): TearSheetRow[] {
  const rows: TearSheetRow[] = [];
  for (const c of candidates) {
    if (c == null) continue;
    if (c.kind === "data" && !c.values.some((v) => v != null)) continue;
    rows.push(c);
  }
  return rows;
}

function last<T>(arr: T[], n: number): T[] {
  return arr.slice(Math.max(0, arr.length - n));
}

function scale(values: (number | null)[], factor: number): (number | null)[] {
  return values.map((v) => (v == null ? null : v / factor));
}

function negate(values: (number | null)[]): (number | null)[] {
  return values.map((v) => (v == null ? null : -v));
}

function negateAbs(values: (number | null)[]): (number | null)[] {
  return values.map((v) => (v == null ? null : -Math.abs(v)));
}

function absValues(values: (number | null)[]): (number | null)[] {
  return values.map((v) => (v == null ? null : Math.abs(v)));
}

function divide(a: (number | null)[], b: (number | null)[]): (number | null)[] {
  return a.map((v, i) => (v == null || b[i] == null || b[i] === 0 ? null : v / b[i]!));
}

function yoyPct(values: (number | null)[]): (number | null)[] {
  return values.map((v, i) => {
    const prev = i === 0 ? null : values[i - 1];
    if (v == null || prev == null || prev === 0) return null;
    return (v / prev - 1) * 100;
  });
}

function toPct(values: (number | null)[]): (number | null)[] {
  return values.map((v) => (v == null ? null : v * 100));
}

/** Builds the tear sheet entirely from data the Analysis tab already has
 * — the last `yearsToShow` reported fiscal years, no projected columns.
 * Every row is a direct read or a simple real-to-real transform (a growth
 * rate, a ratio, a unit conversion) of a figure already fetched from SEC
 * EDGAR / Yahoo for this exact company. */
export function buildTearSheetFromCompany(
  series: FiscalSeries,
  ratios: HistoricalRatios,
  historicalMultiples: HistoricalMultiples,
  returnsAndLeverage: ReturnsAndLeverage,
  yearsToShow = 5
): TearSheetData {
  const n = series.fiscalYears.length;
  const take = <T,>(arr: T[]) => last(arr, Math.min(yearsToShow, n));

  // Column headers are just the fiscal year (e.g. "2024") instead of the
  // full ISO date — the full date was wrapping inside the narrow period
  // columns and eating into the room available for the actual numbers.
  const periods = take(series.fiscalYears).map((y) => y.slice(0, 4));
  const M = 1e6; // display in $ millions, institutional-note convention

  // ---- Profit model --------------------------------------------------
  const revenue = take(scale(series.revenue, M));
  const cogs = take(scale(negateAbs(series.cogs), M));
  const sga = take(scale(negate(series.sga), M));
  const rd = take(scale(negate(series.researchDevelopment), M));
  const ebitda = take(scale(historicalMultiples.ebitda, M));
  const da = take(scale(negate(series.da), M));
  const ebit = take(scale(series.ebit, M));
  const interestExpense = take(scale(negateAbs(series.interestExpense), M));
  const pretax = take(scale(series.pretaxIncome, M));
  const incomeTax = take(scale(negate(series.taxExpense), M));
  const netIncome = take(scale(series.netIncome, M));
  const eps = take(historicalMultiples.eps);
  // dividendsPaid/capex/shareRepurchases come back already negative from
  // SEC's own "Payments..." tags (confirmed on real filings) — abs() here
  // so DPS/payout ratio read as the positive distribution amounts they
  // conventionally are, regardless of a filer tagging the sign either way.
  const dps = take(divide(absValues(series.dividendsPaid), series.dilutedShares));
  const payoutRatio = take(toPct(divide(absValues(series.dividendsPaid), series.netIncome)));

  // ---- Balance sheet ---------------------------------------------------
  const cash = take(scale(series.cash, M));
  const ar = take(scale(series.accountsReceivable, M));
  const inventory = take(scale(series.inventory, M));
  const totalCurrentAssets = take(scale(series.currentAssets, M));
  const totalAssets = take(scale(series.totalAssets, M));
  const ap = take(scale(series.accountsPayable, M));
  const stDebt = take(scale(series.stDebt, M));
  const ltDebt = take(scale(series.ltDebt, M));
  const totalCurrentLiabilities = take(scale(series.currentLiabilities, M));
  const totalLiabilities = take(scale(series.totalLiabilities, M));
  const preferred = take(scale(series.preferredStock, M));
  const commonEquity = take(scale(series.totalEquity, M));
  const minorityInterest = take(scale(series.minorityInterest, M));
  const bvps = take(historicalMultiples.bvps);

  // ---- Growth & margins (%) -------------------------------------------
  const salesGrowth = take(toPct(ratios.revenueYoyPct));
  const ebitdaGrowth = take(yoyPct(historicalMultiples.ebitda));
  const ebitGrowth = take(yoyPct(series.ebit));
  const netIncomeGrowth = take(toPct(ratios.netIncomeYoyPct));
  const epsGrowth = take(yoyPct(historicalMultiples.eps));
  const grossMargin = take(toPct(ratios.grossMarginPct));
  const ebitdaMargin = take(toPct(ratios.ebitdaMarginPct));
  const ebitMargin = take(toPct(ratios.ebitMarginPct));
  const netMargin = take(toPct(ratios.netMarginPct));

  // ---- Ratios -----------------------------------------------------------
  const roe = take(toPct(returnsAndLeverage.roePct));
  const roa = take(toPct(returnsAndLeverage.roaPct));
  const inventoryDays = take(ratios.inventoryTurnover.map((t) => (t == null || t === 0 ? null : 365 / t)));
  const receivablesDays = take(ratios.dso);
  const payableDays = take(ratios.dpo);
  const netDebtToEquity = take(
    toPct(divide(series.totalDebt.map((d, i) => (d == null ? null : d - (series.cash[i] ?? 0))), series.totalEquity))
  );
  const interestCover = take(returnsAndLeverage.interestCoverage);
  const currentRatio = take(ratios.currentRatio);

  // ---- Cash flow statement ----------------------------------------------
  const cfNetIncome = take(scale(series.netIncome, M));
  const daAddback = take(scale(series.da, M));
  const sbcAddback = take(scale(series.shareBasedCompensation, M));
  const cfo = take(scale(series.operatingCashFlow, M));
  // negateAbs (not negate) — these three already come back negative from
  // SEC's tags on most filers, so a plain negate would flip them positive;
  // forcing abs-then-negate guarantees the outflow sign regardless.
  const capex = take(scale(negateAbs(series.capex), M));
  const cfi = take(scale(series.investingCashFlow, M));
  const dividendsPaid = take(scale(negateAbs(series.dividendsPaid), M));
  const shareRepurchases = take(scale(negateAbs(series.shareRepurchases), M));
  const cff = take(scale(series.financingCashFlow, M));
  const netChangeInCash = take(scale(series.netChangeInCash, M));

  // ---- Valuation -----------------------------------------------------------
  const pe = take(historicalMultiples.pe);
  const pb = take(historicalMultiples.pb);
  const ps = take(historicalMultiples.ps);
  const evToEbitda = take(historicalMultiples.evToEbitda);
  const evToSales = take(historicalMultiples.evToSales);

  return {
    currencyUnit: "US$ mn",
    periods,
    profitModel: {
      title: "Profit Model",
      unit: "currency",
      rows: [
        ...dataRows(
          row("Total revenue", "money", revenue),
          row("Cost of goods sold", "money", cogs),
          row("SG&A", "money", sga),
          row("R&D", "money", rd),
          row("EBITDA", "money", ebitda, "summary"),
          row("Depreciation & amortization", "money", da),
          row("EBIT", "money", ebit, "summary")
        ),
        SPACER,
        ...dataRows(
          row("Interest expense", "money", interestExpense),
          row("Pretax profits", "money", pretax, "summary"),
          row("Income tax", "money", incomeTax)
        ),
        SPACER,
        ...dataRows(row("Net income", "money", netIncome, "summary")),
        SPACER,
        ...dataRows(
          row("EPS (diluted)", "perShare", eps, "perShare"),
          row("DPS", "perShare", dps, "perShare"),
          row("Dividend payout ratio (%)", "pctRatio", payoutRatio, "perShare")
        ),
      ],
    },
    balanceSheet: {
      title: "Balance Sheet",
      unit: "currency",
      rows: [
        ...dataRows(
          row("Cash & equivalents", "money", cash),
          row("Accounts receivable", "money", ar),
          row("Inventory", "money", inventory),
          row("Total current assets", "money", totalCurrentAssets, "summary"),
          row("Total assets", "money", totalAssets, "summary")
        ),
        SPACER,
        ...dataRows(
          row("Accounts payable", "money", ap),
          row("Short-term debt", "money", stDebt),
          row("Total current liabilities", "money", totalCurrentLiabilities, "summary"),
          row("Long-term debt", "money", ltDebt),
          row("Total liabilities", "money", totalLiabilities, "summary")
        ),
        SPACER,
        ...dataRows(
          row("Preferred shares", "money", preferred),
          row("Total common equity", "money", commonEquity, "summary"),
          row("Minority interest", "money", minorityInterest)
        ),
        SPACER,
        ...dataRows(row("BVPS", "perShare", bvps, "perShare")),
      ],
    },
    growthMargins: {
      title: "Growth & Margins",
      unit: "percent",
      rows: dataRows(
        row("Sales growth", "pctGrowth", salesGrowth),
        row("EBITDA growth", "pctGrowth", ebitdaGrowth),
        row("EBIT growth", "pctGrowth", ebitGrowth),
        row("Net income growth", "pctGrowth", netIncomeGrowth),
        row("EPS growth", "pctGrowth", epsGrowth),
        row("Gross margin", "pctRatio", grossMargin),
        row("EBITDA margin", "pctRatio", ebitdaMargin),
        row("EBIT margin", "pctRatio", ebitMargin),
        row("Net margin", "pctRatio", netMargin)
      ),
    },
    ratios: {
      title: "Ratios",
      rows: dataRows(
        row("ROE (%)", "pctRatio", roe),
        row("ROA (%)", "pctRatio", roa),
        row("Inventory days", "days", inventoryDays),
        row("Receivables days", "days", receivablesDays),
        row("Payable days", "days", payableDays),
        row("Net debt/equity (%)", "pctRatio", netDebtToEquity),
        row("Interest cover - EBIT (X)", "multiple", interestCover),
        row("Current ratio (X)", "multiple", currentRatio)
      ),
    },
    cashFlow: {
      title: "Cash Flow Statement",
      unit: "currency",
      rows: [
        ...dataRows(
          row("Net income", "money", cfNetIncome, "summary"),
          row("D&A add-back", "money", daAddback),
          row("Stock-based comp add-back", "money", sbcAddback),
          row("Cash flow from operations", "money", cfo, "summary")
        ),
        SPACER,
        ...dataRows(
          row("Capital expenditures", "money", capex),
          row("Cash flow from investments", "money", cfi, "summary")
        ),
        SPACER,
        ...dataRows(
          row("Dividends paid", "money", dividendsPaid),
          row("Share repurchases", "money", shareRepurchases),
          row("Cash flow from financing", "money", cff, "summary")
        ),
        SPACER,
        ...dataRows(row("Net change in cash", "money", netChangeInCash, "summary")),
      ],
    },
    valuation: {
      title: "Valuation",
      rows: dataRows(
        row("P/E (X)", "multiple", pe),
        row("P/B (X)", "multiple", pb),
        row("P/S (X)", "multiple", ps),
        row("EV/EBITDA (X)", "multiple", evToEbitda),
        row("EV/Sales (X)", "multiple", evToSales)
      ),
    },
  };
}

/** Client-side time-range slice for the toolbar's 1Y/3Y/5Y/All control —
 * cheap re-slice of an already-built TearSheetData rather than a second
 * server round-trip. Growth/YoY rows stay correct regardless of the slice
 * width since they were computed against the full history before the
 * tear sheet was ever windowed down to `periods`. */
export function sliceTearSheet(data: TearSheetData, years: number | "all"): TearSheetData {
  const total = data.periods.length;
  const n = years === "all" ? total : Math.min(years, total);
  const sliceRows = (rows: TearSheetRow[]): TearSheetRow[] =>
    rows.map((r) => (r.kind === "spacer" ? r : { ...r, values: last(r.values, n) }));
  const slicePanel = (p: TearSheetPanel): TearSheetPanel => ({ ...p, rows: sliceRows(p.rows) });

  return {
    ...data,
    periods: last(data.periods, n),
    profitModel: slicePanel(data.profitModel),
    balanceSheet: slicePanel(data.balanceSheet),
    growthMargins: slicePanel(data.growthMargins),
    ratios: slicePanel(data.ratios),
    cashFlow: slicePanel(data.cashFlow),
    valuation: slicePanel(data.valuation),
  };
}

/** Client-side unit toggle for the toolbar's US$ mn / US$ bn control —
 * only "money"-formatted rows rescale; per-share, %, multiple, and days
 * rows are already in the right unit regardless of the $ scale. */
export function rescaleTearSheetToBillions(data: TearSheetData): TearSheetData {
  const rescaleRows = (rows: TearSheetRow[]): TearSheetRow[] =>
    rows.map((r) =>
      r.kind === "spacer" || r.format !== "money"
        ? r
        : { ...r, values: r.values.map((v) => (v == null ? null : v / 1000)) }
    );
  const rescalePanel = (p: TearSheetPanel): TearSheetPanel => ({ ...p, rows: rescaleRows(p.rows) });

  return {
    ...data,
    currencyUnit: "US$ bn",
    profitModel: rescalePanel(data.profitModel),
    balanceSheet: rescalePanel(data.balanceSheet),
    growthMargins: rescalePanel(data.growthMargins),
    ratios: rescalePanel(data.ratios),
    cashFlow: rescalePanel(data.cashFlow),
    valuation: rescalePanel(data.valuation),
  };
}
