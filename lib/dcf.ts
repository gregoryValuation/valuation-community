// DCF valuation engine — pure functions, no I/O. Ported from the project's
// own `dcf` Claude Skill (dcf_lib.py / auto_dcf.py), same formulas, so the
// math is proven: CAPM, WACC, mid-year discounting, Gordon Growth / Exit
// Multiple terminal value (computed both ways, cross-checked), EV->equity
// bridge, per-share value.

import type { FiscalSeries } from "@/lib/sec-edgar";

// ---------------------------------------------------------------------------
// Core formulas
// ---------------------------------------------------------------------------

export function capm(rf: number, beta: number, erp: number): number {
  return rf + beta * erp;
}

export function wacc(
  ke: number,
  kdPretax: number,
  tax: number,
  equityValue: number,
  debtValue: number
): number {
  const v = equityValue + debtValue;
  if (v <= 0) throw new Error("equity + debt value must be positive");
  return (equityValue / v) * ke + (debtValue / v) * kdPretax * (1 - tax);
}

export function discountFactor(rate: number, t: number, midYear: boolean): number {
  const period = midYear ? t - 0.5 : t;
  return 1 / Math.pow(1 + rate, period);
}

export function gordonTerminalValue(fcfLast: number, rate: number, g: number): number {
  if (rate <= g) throw new Error(`Discount rate (${rate}) must exceed terminal growth g (${g}).`);
  return (fcfLast * (1 + g)) / (rate - g);
}

export function exitMultipleTerminalValue(terminalEbitda: number, multiple: number): number {
  return terminalEbitda * multiple;
}

export function impliedGrowthFromTV(tv: number, fcfNext: number, rate: number): number {
  return rate - fcfNext / tv;
}

export function impliedMultipleFromTV(tv: number, terminalEbitda: number): number {
  return tv / terminalEbitda;
}

export function safeAvg(values: (number | null)[], lastN = 3): number | null {
  const vals = values.filter((v): v is number => v != null).slice(-lastN);
  if (vals.length === 0) return null;
  return vals.reduce((a, b) => a + b, 0) / vals.length;
}

// ---------------------------------------------------------------------------
// Historical ratios — everything feeding the FCFF build-up, shown read-only
// ---------------------------------------------------------------------------

export type HistoricalRatios = {
  fiscalYears: string[];
  revenueYoyPct: (number | null)[];
  netIncomeYoyPct: (number | null)[];
  grossMarginPct: (number | null)[];
  ebitMarginPct: (number | null)[];
  netMarginPct: (number | null)[];
  ebitdaMarginPct: (number | null)[];
  fcffMarginPct: (number | null)[];
  daPctRevenue: (number | null)[];
  capexPctRevenue: (number | null)[];
  effectiveTaxRatePct: (number | null)[];
  nwcPctRevenue: (number | null)[];
  inventoryTurnover: (number | null)[];
  dso: (number | null)[];
  dpo: (number | null)[];
  currentRatio: (number | null)[];
};

function divOrNull(a: number | null, b: number | null): number | null {
  if (a == null || b == null || b === 0) return null;
  return a / b;
}
function avg2(cur: number | null, prev: number | null): number | null {
  if (cur == null) return null;
  if (prev == null) return cur;
  return (cur + prev) / 2;
}

export function computeHistoricalRatios(s: FiscalSeries): HistoricalRatios {
  const revenueYoyPct = s.revenue.map((v, i) =>
    i === 0 || v == null || s.revenue[i - 1] == null || s.revenue[i - 1] === 0
      ? null
      : v / s.revenue[i - 1]! - 1
  );
  const netIncomeYoyPct = s.netIncome.map((v, i) =>
    i === 0 || v == null || s.netIncome[i - 1] == null || s.netIncome[i - 1] === 0
      ? null
      : v / s.netIncome[i - 1]! - 1
  );
  const grossMarginPct = s.revenue.map((rev, i) => {
    const gp = s.grossProfit[i] ?? (s.cogs[i] != null && rev != null ? rev - s.cogs[i]! : null);
    return divOrNull(gp, rev);
  });
  const ebitMarginPct = s.ebit.map((v, i) => divOrNull(v, s.revenue[i]));
  const netMarginPct = s.netIncome.map((v, i) => divOrNull(v, s.revenue[i]));
  const daPctRevenue = s.da.map((v, i) => divOrNull(v, s.revenue[i]));
  const capexPctRevenue = s.capex.map((v, i) =>
    divOrNull(v == null ? null : Math.abs(v), s.revenue[i])
  );
  const effectiveTaxRatePct = s.taxExpense.map((v, i) => {
    const pretax = s.pretaxIncome[i];
    if (v == null || pretax == null || pretax <= 0) return null;
    return v / pretax;
  });
  const nwc = s.accountsReceivable.map((ar, i) => {
    const inv = s.inventory[i];
    const ap = s.accountsPayable[i];
    if (ar == null && inv == null && ap == null) return null;
    return (ar ?? 0) + (inv ?? 0) - (ap ?? 0);
  });
  const nwcPctRevenue = nwc.map((v, i) => divOrNull(v, s.revenue[i]));
  const inventoryTurnover = s.cogs.map((cogs, i) => {
    const avgInv = avg2(s.inventory[i], i > 0 ? s.inventory[i - 1] : null);
    return cogs == null ? null : divOrNull(Math.abs(cogs), avgInv);
  });
  const dso = s.accountsReceivable.map((ar, i) => {
    const avgAr = avg2(ar, i > 0 ? s.accountsReceivable[i - 1] : null);
    const turn = divOrNull(s.revenue[i], avgAr);
    return turn == null || turn === 0 ? null : 365 / turn;
  });
  const dpo = s.accountsPayable.map((ap, i) => {
    const avgAp = avg2(ap, i > 0 ? s.accountsPayable[i - 1] : null);
    const cogs = s.cogs[i] == null ? null : Math.abs(s.cogs[i]!);
    const turn = divOrNull(cogs, avgAp);
    return turn == null || turn === 0 ? null : 365 / turn;
  });
  const currentRatio = s.currentAssets.map((ca, i) => divOrNull(ca, s.currentLiabilities[i]));

  // EBITDA = EBIT + D&A, both already-fetched official figures — real, not
  // estimated.
  const ebitdaMarginPct = s.ebit.map((ebit, i) => {
    if (ebit == null || s.da[i] == null) return null;
    return divOrNull(ebit + s.da[i]!, s.revenue[i]);
  });

  // Unlevered FCFF = NOPAT + D&A - Capex - ΔNWC, built entirely from
  // figures already derived above (EBIT, the effective tax rate, D&A,
  // Capex, ΔNWC) — null (not guessed) for any year missing one of them,
  // e.g. a loss year where the effective tax rate isn't meaningful.
  const fcffMarginPct = s.ebit.map((ebit, i) => {
    const taxRate = effectiveTaxRatePct[i];
    const da = s.da[i];
    const capex = s.capex[i];
    const deltaNwc = i === 0 || nwc[i] == null || nwc[i - 1] == null ? null : nwc[i]! - nwc[i - 1]!;
    if (ebit == null || taxRate == null || da == null || capex == null || deltaNwc == null) {
      return null;
    }
    const nopat = ebit * (1 - taxRate);
    const fcff = nopat + da - Math.abs(capex) - deltaNwc;
    return divOrNull(fcff, s.revenue[i]);
  });

  return {
    fiscalYears: s.fiscalYears,
    revenueYoyPct,
    netIncomeYoyPct,
    grossMarginPct,
    ebitMarginPct,
    netMarginPct,
    ebitdaMarginPct,
    fcffMarginPct,
    daPctRevenue,
    capexPctRevenue,
    effectiveTaxRatePct,
    nwcPctRevenue,
    inventoryTurnover,
    dso,
    dpo,
    currentRatio,
  };
}

// ---------------------------------------------------------------------------
// Per-year assumption paths — the editable-with-auto-fill grid
// ---------------------------------------------------------------------------

/**
 * Revenue growth path: any blank year linearly interpolates between its
 * nearest filled neighbors. `(0, recentGrowthAnchor)` is always the start
 * anchor; if the final projection year wasn't explicitly filled, `(n, g)`
 * is appended as an end anchor. Reduces to "fill nothing -> straight-line
 * fade to g" and "fill years 1..k, leave the rest blank -> decays from
 * year k's value to g by year n" — both requested behaviors — while still
 * handling scattered fills sensibly.
 */
export function buildGrowthPath(
  explicit: (number | null)[],
  recentGrowthAnchor: number,
  terminalG: number
): number[] {
  const n = explicit.length;
  const anchors: { pos: number; val: number }[] = [{ pos: 0, val: recentGrowthAnchor }];
  for (let i = 0; i < n; i++) {
    if (explicit[i] != null) anchors.push({ pos: i + 1, val: explicit[i]! });
  }
  if (anchors[anchors.length - 1].pos < n) anchors.push({ pos: n, val: terminalG });

  const out: number[] = [];
  for (let i = 1; i <= n; i++) {
    let lo = anchors[0];
    let hi = anchors[anchors.length - 1];
    for (let k = 0; k < anchors.length - 1; k++) {
      if (anchors[k].pos <= i && i <= anchors[k + 1].pos) {
        lo = anchors[k];
        hi = anchors[k + 1];
        break;
      }
    }
    out.push(lo.pos === hi.pos ? lo.val : lo.val + ((hi.val - lo.val) * (i - lo.pos)) / (hi.pos - lo.pos));
  }
  return out;
}

/** Margin-type assumptions (EBIT margin, D&A%, Capex%, NWC%, tax rate):
 * blank year = historical average, held flat — no terminal-growth concept
 * applies to a ratio, so no decay. Any year can still be overridden. */
export function buildMarginPath(explicit: (number | null)[], historicalAverage: number): number[] {
  return explicit.map((v) => v ?? historicalAverage);
}

// ---------------------------------------------------------------------------
// Projection
// ---------------------------------------------------------------------------

export type Assumptions = {
  revenueGrowthPath: number[];
  ebitMarginPath: number[];
  daPctPath: number[];
  capexPctPath: number[];
  nwcPctPath: number[];
  taxRatePath: number[];
};

export type ProjectedYear = {
  year: number;
  revenue: number;
  revenueGrowthPct: number;
  ebitMarginPct: number;
  ebit: number;
  nopat: number;
  da: number;
  capex: number;
  nwc: number;
  deltaNwc: number;
  fcff: number;
};

export function projectFCFF(baseRevenue: number, baseNwc: number, a: Assumptions): ProjectedYear[] {
  const n = a.revenueGrowthPath.length;
  let revenue = baseRevenue;
  let nwcPrev = baseNwc;
  const years: ProjectedYear[] = [];
  for (let k = 0; k < n; k++) {
    const g = a.revenueGrowthPath[k];
    revenue = revenue * (1 + g);
    const ebitMarginPct = a.ebitMarginPath[k];
    const ebit = revenue * ebitMarginPct;
    const nopat = ebit * (1 - a.taxRatePath[k]);
    const da = revenue * a.daPctPath[k];
    const capex = revenue * a.capexPctPath[k];
    const nwc = revenue * a.nwcPctPath[k];
    const deltaNwc = nwc - nwcPrev;
    nwcPrev = nwc;
    const fcff = nopat + da - capex - deltaNwc;
    years.push({ year: k + 1, revenue, revenueGrowthPct: g, ebitMarginPct, ebit, nopat, da, capex, nwc, deltaNwc, fcff });
  }
  return years;
}

export type ProjectedYearFcfe = ProjectedYear & {
  interestAfterTax: number;
  netBorrowing: number;
  fcfe: number;
};

/**
 * FCFE = FCFF - after-tax interest + net borrowing. Net borrowing is
 * assumed 0 going forward (debt held flat) — a simplifying assumption
 * stated plainly in the UI rather than modeling future financing decisions.
 * Interest expense is also held flat at the latest historical figure.
 */
export function projectFCFE(
  baseRevenue: number,
  baseNwc: number,
  a: Assumptions,
  interestExpenseBase: number
): ProjectedYearFcfe[] {
  return projectFCFF(baseRevenue, baseNwc, a).map((y, i) => {
    const interestAfterTax = Math.abs(interestExpenseBase) * (1 - a.taxRatePath[i]);
    const netBorrowing = 0;
    return { ...y, interestAfterTax, netBorrowing, fcfe: y.fcff - interestAfterTax + netBorrowing };
  });
}

// ---------------------------------------------------------------------------
// Discounting, terminal value, equity bridge, per-share value
// ---------------------------------------------------------------------------

export type BridgeItems = { netDebt: number; minorityInterest: number; preferredStock: number };
export type Method = "FCFF" | "FCFE";

export type ValuationOutput = {
  sumPvExplicit: number;
  terminalEbitda: number;
  gordon: {
    terminalValue: number;
    pvTerminalValue: number;
    totalValue: number;
    equityValue: number;
    perShare: number;
    impliedMultiple: number;
  };
  exit: {
    terminalValue: number;
    pvTerminalValue: number;
    totalValue: number;
    equityValue: number;
    perShare: number;
    impliedGrowth: number;
  };
  terminalValueSharePct: number;
};

export function valueCompany(
  cashflows: number[],
  terminalEbitdaYearN: number,
  rate: number,
  terminalG: number,
  exitMultiple: number,
  bridge: BridgeItems,
  shares: number,
  method: Method,
  midYear: boolean
): ValuationOutput {
  const n = cashflows.length;
  let sumPv = 0;
  for (let k = 1; k <= n; k++) sumPv += cashflows[k - 1] * discountFactor(rate, k, midYear);
  const lastCf = cashflows[n - 1];
  const dfN = discountFactor(rate, n, midYear);

  const bridgeTotal =
    method === "FCFF"
      ? bridge.netDebt + bridge.minorityInterest + bridge.preferredStock
      : bridge.minorityInterest + bridge.preferredStock;

  const tvGordon = gordonTerminalValue(lastCf, rate, terminalG);
  const pvTvGordon = tvGordon * dfN;
  const gordonTotal = sumPv + pvTvGordon;
  const gordonEquity = gordonTotal - bridgeTotal;

  const tvExit = exitMultipleTerminalValue(terminalEbitdaYearN, exitMultiple);
  const pvTvExit = tvExit * dfN;
  const exitTotal = sumPv + pvTvExit;
  const exitEquity = exitTotal - bridgeTotal;

  return {
    sumPvExplicit: sumPv,
    terminalEbitda: terminalEbitdaYearN,
    gordon: {
      terminalValue: tvGordon,
      pvTerminalValue: pvTvGordon,
      totalValue: gordonTotal,
      equityValue: gordonEquity,
      perShare: gordonEquity / shares,
      impliedMultiple: impliedMultipleFromTV(tvGordon, terminalEbitdaYearN),
    },
    exit: {
      terminalValue: tvExit,
      pvTerminalValue: pvTvExit,
      totalValue: exitTotal,
      equityValue: exitEquity,
      perShare: exitEquity / shares,
      impliedGrowth: impliedGrowthFromTV(tvExit, lastCf * (1 + terminalG), rate),
    },
    terminalValueSharePct: pvTvGordon / gordonTotal,
  };
}

export function sensitivityGrid(
  cashflows: number[],
  terminalEbitdaYearN: number,
  baseRate: number,
  baseG: number,
  bridge: BridgeItems,
  shares: number,
  method: Method,
  midYear: boolean,
  rateOffsets: number[] = [-0.02, -0.01, 0, 0.01, 0.02],
  gOffsets: number[] = [-0.01, -0.005, 0, 0.005, 0.01]
): { rates: number[]; gs: number[]; perShareValues: (number | null)[][] } {
  const rates = rateOffsets.map((o) => baseRate + o);
  const gs = gOffsets.map((o) => baseG + o);
  const perShareValues = rates.map((rate) =>
    gs.map((g) => {
      if (rate <= g) return null;
      return valueCompany(cashflows, terminalEbitdaYearN, rate, g, 1, bridge, shares, method, midYear)
        .gordon.perShare;
    })
  );
  return { rates, gs, perShareValues };
}
