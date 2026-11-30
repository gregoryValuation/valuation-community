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
// Cost structure — Revenue -> COGS / R&D / SG&A / EBIT, latest fiscal year
// ---------------------------------------------------------------------------

export type CostStructureSegment = { label: string; value: number; pctOfRevenue: number };

export function computeCostStructure(s: FiscalSeries): CostStructureSegment[] | null {
  const i = s.fiscalYears.length - 1;
  if (i < 0) return null;
  const revenue = s.revenue[i];
  if (revenue == null || revenue <= 0) return null;

  const candidates: { label: string; value: number | null }[] = [
    { label: "COGS", value: s.cogs[i] != null ? Math.abs(s.cogs[i]!) : null },
    { label: "R&D", value: s.researchDevelopment[i] },
    { label: "SG&A", value: s.sga[i] },
    { label: "Operating Income (EBIT)", value: s.ebit[i] },
  ];
  const segments = candidates
    .filter((c): c is { label: string; value: number } => c.value != null)
    .map((c) => ({ label: c.label, value: c.value, pctOfRevenue: c.value / revenue }));
  return segments.length > 0 ? segments : null;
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
  eps: number | null;
  bvps: number | null;
  salesPerShare: number | null;
  ebitdaPerShare: number | null;
  pe: number | null;
  pb: number | null;
  ps: number | null;
  evToEbitda: number | null;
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
      eps: null,
      bvps: null,
      salesPerShare: null,
      ebitdaPerShare: null,
      pe: null,
      pb: null,
      ps: null,
      evToEbitda: null,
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
    eps,
    bvps,
    salesPerShare,
    ebitdaPerShare,
    bridgePerShare,
    pe: eps != null && eps > 0 ? divOrNull(price, eps) : null,
    pb: divOrNull(price, bvps),
    ps: divOrNull(price, salesPerShare),
    evToEbitda: ebitda != null && ebitda > 0 ? divOrNull(ev, ebitda) : null,
    evToSales: divOrNull(ev, s.revenue[i]),
  };
}
