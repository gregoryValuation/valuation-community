// Analysis-tab math: cost structure, historical valuation multiples,
// returns & leverage ratios. Pure functions, no I/O. Every ratio is `null`
// whenever an input is `null` for that fiscal year (e.g. a bank has no
// EBIT/inventory under standard GAAP tags) — the UI renders "—" per-row
// instead of the whole page failing, unlike the old all-or-nothing DCF.

import type { FiscalSeries } from "@/lib/sec-edgar";

function divOrNull(a: number | null, b: number | null): number | null {
  if (a == null || b == null || b === 0) return null;
  return a / b;
}

// ---------------------------------------------------------------------------
// Cost waterfall — Revenue -> -COGS -> -R&D -> -SG&A -> EBIT -> +/- Other
// Income/Interest -> -Tax -> Net Income, latest fiscal year, in the
// bridge-chart form sell-side earnings calls use. Every step past Revenue
// is derived from figures already fetched from SEC (no new data, no
// invented numbers) — e.g. "Other Income/Net Interest" is simply
// `pretaxIncome - ebit`, whatever that real identity implies.
// ---------------------------------------------------------------------------

export type WaterfallStep = {
  label: string;
  // Bar spans [low, high] on the value axis; `total` bars (Revenue, EBIT,
  // Net Income) run from 0, `deduction`/`addition` bars float between the
  // running subtotals.
  low: number;
  high: number;
  kind: "total" | "deduction" | "addition";
  delta: number | null; // null for total bars (no +/- to show)
};

export function computeCostWaterfall(s: FiscalSeries): WaterfallStep[] | null {
  const i = s.fiscalYears.length - 1;
  if (i < 0) return null;
  const revenue = s.revenue[i];
  if (revenue == null || revenue <= 0) return null;

  const deductions: { label: string; value: number | null }[] = [
    { label: "COGS", value: s.cogs[i] != null ? Math.abs(s.cogs[i]!) : null },
    { label: "R&D", value: s.researchDevelopment[i] },
    { label: "SG&A", value: s.sga[i] },
  ];

  const steps: WaterfallStep[] = [{ label: "Revenue", low: 0, high: revenue, kind: "total", delta: null }];
  let running = revenue;
  let hadDeduction = false;
  for (const d of deductions) {
    if (d.value == null) continue;
    hadDeduction = true;
    const next = running - d.value;
    steps.push({
      label: d.label,
      low: Math.min(next, running),
      high: Math.max(next, running),
      kind: "deduction",
      delta: -d.value,
    });
    running = next;
  }

  const ebit = s.ebit[i] ?? (hadDeduction ? running : null);
  if (ebit == null) return null;
  steps.push({ label: "Operating Income (EBIT)", low: 0, high: ebit, kind: "total", delta: null });
  running = ebit;

  const pretax = s.pretaxIncome[i];
  if (pretax != null) {
    const otherDelta = pretax - ebit;
    if (otherDelta !== 0) {
      const next = ebit + otherDelta;
      steps.push({
        label: "Other Income / Net Interest",
        low: Math.min(running, next),
        high: Math.max(running, next),
        kind: otherDelta >= 0 ? "addition" : "deduction",
        delta: otherDelta,
      });
      running = next;
    }

    const tax = s.taxExpense[i];
    if (tax != null) {
      const next = running - tax;
      steps.push({
        label: "Income Tax",
        low: Math.min(running, next),
        high: Math.max(running, next),
        kind: "deduction",
        delta: -tax,
      });
      running = next;
    }
  }

  const netIncome = s.netIncome[i] ?? running;
  steps.push({ label: "Net Income (Profit)", low: 0, high: netIncome, kind: "total", delta: null });

  // Need at least one non-total step to be a meaningful bridge, not just
  // totals floating with nothing explaining the gaps between them.
  return steps.some((st) => st.kind !== "total") ? steps : null;
}

// ---------------------------------------------------------------------------
// Historical valuation multiples — one row per fiscal year
// ---------------------------------------------------------------------------

export type HistoricalMultiples = {
  fiscalYears: string[];
  eps: (number | null)[];
  bvps: (number | null)[];
  salesPerShare: (number | null)[];
  ebitda: (number | null)[];
  pe: (number | null)[];
  pb: (number | null)[];
  ps: (number | null)[];
  evToEbitda: (number | null)[];
  evToSales: (number | null)[];
};

export function computeHistoricalMultiples(
  s: FiscalSeries,
  pricesAtFiscalYearEnd: (number | null)[]
): HistoricalMultiples {
  const n = s.fiscalYears.length;
  const eps: (number | null)[] = [];
  const bvps: (number | null)[] = [];
  const salesPerShare: (number | null)[] = [];
  const ebitda: (number | null)[] = [];
  const pe: (number | null)[] = [];
  const pb: (number | null)[] = [];
  const ps: (number | null)[] = [];
  const evToEbitda: (number | null)[] = [];
  const evToSales: (number | null)[] = [];

  for (let i = 0; i < n; i++) {
    const shares = s.dilutedShares[i];
    const price = pricesAtFiscalYearEnd[i];

    const e = divOrNull(s.netIncome[i], shares);
    const b = divOrNull(s.totalEquity[i], shares);
    const sps = divOrNull(s.revenue[i], shares);
    const ebd = s.ebit[i] != null && s.da[i] != null ? s.ebit[i]! + s.da[i]! : null;

    eps.push(e);
    bvps.push(b);
    salesPerShare.push(sps);
    ebitda.push(ebd);

    pe.push(e != null && e > 0 ? divOrNull(price, e) : null);
    pb.push(divOrNull(price, b));
    ps.push(divOrNull(price, sps));

    const marketCap = price != null && shares != null ? price * shares : null;
    const ev =
      marketCap != null
        ? marketCap +
          (s.totalDebt[i] ?? 0) -
          (s.cash[i] ?? 0) +
          (s.minorityInterest[i] ?? 0) +
          (s.preferredStock[i] ?? 0)
        : null;
    evToEbitda.push(ebd != null && ebd > 0 ? divOrNull(ev, ebd) : null);
    evToSales.push(divOrNull(ev, s.revenue[i]));
  }

  return {
    fiscalYears: s.fiscalYears,
    eps,
    bvps,
    salesPerShare,
    ebitda,
    pe,
    pb,
    ps,
    evToEbitda,
    evToSales,
  };
}

// ---------------------------------------------------------------------------
// Returns & leverage
// ---------------------------------------------------------------------------

export type ReturnsAndLeverage = {
  fiscalYears: string[];
  roePct: (number | null)[];
  roaPct: (number | null)[];
  netDebtToEbitda: (number | null)[];
  debtToEquity: (number | null)[];
  interestCoverage: (number | null)[];
};

export function computeReturnsAndLeverage(s: FiscalSeries): ReturnsAndLeverage {
  const n = s.fiscalYears.length;
  const roePct: (number | null)[] = [];
  const roaPct: (number | null)[] = [];
  const netDebtToEbitda: (number | null)[] = [];
  const debtToEquity: (number | null)[] = [];
  const interestCoverage: (number | null)[] = [];

  for (let i = 0; i < n; i++) {
    roePct.push(divOrNull(s.netIncome[i], s.totalEquity[i]));
    roaPct.push(divOrNull(s.netIncome[i], s.totalAssets[i]));

    const ebitda = s.ebit[i] != null && s.da[i] != null ? s.ebit[i]! + s.da[i]! : null;
    const netDebt =
      s.totalDebt[i] != null && s.cash[i] != null ? s.totalDebt[i]! - s.cash[i]! : null;
    netDebtToEbitda.push(ebitda != null && ebitda > 0 ? divOrNull(netDebt, ebitda) : null);

    debtToEquity.push(divOrNull(s.totalDebt[i], s.totalEquity[i]));
    interestCoverage.push(
      s.interestExpense[i] != null && s.interestExpense[i] !== 0
        ? divOrNull(s.ebit[i], Math.abs(s.interestExpense[i]!))
        : null
    );
  }

  return { fiscalYears: s.fiscalYears, roePct, roaPct, netDebtToEbitda, debtToEquity, interestCoverage };
}

// ---------------------------------------------------------------------------
// Comps tool — current-snapshot per-share drivers & multiples for one ticker
// ---------------------------------------------------------------------------

export type CompSnapshot = {
  ticker: string;
  companyName: string;
  price: number | null;
  marketCap: number | null;
  eps: number | null;
  bvps: number | null;
  salesPerShare: number | null;
  ebitdaPerShare: number | null;
  ebitPerShare: number | null;
  fcfPerShare: number | null;
  pe: number | null;
  pb: number | null;
  ps: number | null;
  pFcf: number | null;
  evToEbitda: number | null;
  evToEbit: number | null;
  evToSales: number | null;
  // (net debt + minority interest + preferred stock) / diluted shares —
  // lets an EV-based implied value (multiple x per-share driver) bridge
  // down to an implied *price per share* rather than an enterprise value.
  bridgePerShare: number | null;
};

export function computeCompSnapshot(
  ticker: string,
  companyName: string,
  s: FiscalSeries,
  price: number | null
): CompSnapshot {
  const i = s.fiscalYears.length - 1;
  if (i < 0) {
    return {
      ticker,
      companyName,
      price,
      marketCap: null,
      eps: null,
      bvps: null,
      salesPerShare: null,
      ebitdaPerShare: null,
      ebitPerShare: null,
      fcfPerShare: null,
      pe: null,
      pb: null,
      ps: null,
      pFcf: null,
      evToEbitda: null,
      evToEbit: null,
      evToSales: null,
      bridgePerShare: null,
    };
  }
  const shares = s.dilutedShares[i];
  const eps = divOrNull(s.netIncome[i], shares);
  const bvps = divOrNull(s.totalEquity[i], shares);
  const salesPerShare = divOrNull(s.revenue[i], shares);
  const ebitda = s.ebit[i] != null && s.da[i] != null ? s.ebit[i]! + s.da[i]! : null;
  const ebitdaPerShare = divOrNull(ebitda, shares);
  const ebitPerShare = divOrNull(s.ebit[i], shares);
  const fcf =
    s.operatingCashFlow[i] != null && s.capex[i] != null
      ? s.operatingCashFlow[i]! - Math.abs(s.capex[i]!)
      : null;
  const fcfPerShare = divOrNull(fcf, shares);

  const marketCap = price != null && shares != null ? price * shares : null;
  const ev =
    marketCap != null
      ? marketCap +
        (s.totalDebt[i] ?? 0) -
        (s.cash[i] ?? 0) +
        (s.minorityInterest[i] ?? 0) +
        (s.preferredStock[i] ?? 0)
      : null;
  const netDebt = s.totalDebt[i] != null && s.cash[i] != null ? s.totalDebt[i]! - s.cash[i]! : null;
  const bridgeTotal =
    netDebt != null ? netDebt + (s.minorityInterest[i] ?? 0) + (s.preferredStock[i] ?? 0) : null;
  const bridgePerShare = divOrNull(bridgeTotal, shares);

  return {
    ticker,
    companyName,
    price,
    marketCap,
    eps,
    bvps,
    salesPerShare,
    ebitdaPerShare,
    ebitPerShare,
    fcfPerShare,
    bridgePerShare,
    pe: eps != null && eps > 0 ? divOrNull(price, eps) : null,
    pb: divOrNull(price, bvps),
    ps: divOrNull(price, salesPerShare),
    pFcf: fcfPerShare != null && fcfPerShare > 0 ? divOrNull(price, fcfPerShare) : null,
    evToEbitda: ebitda != null && ebitda > 0 ? divOrNull(ev, ebitda) : null,
    evToEbit: s.ebit[i] != null && s.ebit[i]! > 0 ? divOrNull(ev, s.ebit[i]) : null,
    evToSales: divOrNull(ev, s.revenue[i]),
  };
}
