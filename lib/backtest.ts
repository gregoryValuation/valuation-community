import type { PricePoint } from "@/lib/yahoo";

export type Holding = { symbol: string; weightPct: number };
export type Leg = { startDate: string; holdings: Holding[] };

export type BacktestResult = {
  dates: string[];
  portfolioIndex: number[];
  benchmarkIndex: number[] | null;
  totalReturnPct: number;
  cagrPct: number;
  maxDrawdownPct: number;
  volatilityPct: number;
};

const MS_PER_DAY = 86_400_000;

/**
 * Walks a sorted price series with a forward-only cursor and returns the
 * most recent price at or before `date` (handles exchange-specific
 * holidays — a US ticker and an AU ticker rarely share the same set of
 * trading days).
 */
function makeCursor(points: PricePoint[]) {
  let i = -1;
  return (date: string): number | null => {
    while (i + 1 < points.length && points[i + 1].date <= date) i++;
    return i >= 0 ? points[i].close : null;
  };
}

function rebase(points: PricePoint[], dates: string[]): number[] {
  const cursor = makeCursor(points);
  const base = cursor(dates[0]);
  if (base == null) return dates.map(() => 100);
  return dates.map((d) => {
    const p = cursor(d);
    return p == null ? 100 : (p / base) * 100;
  });
}

/**
 * Simulates a portfolio across one or more "legs" (the first leg's start
 * date is the backtest's start date; each later leg is a rebalance to a
 * new set of weights, applied with no external cash in/out — the existing
 * value is just reallocated). Index-based: the portfolio starts at 100,
 * so the output reads as a rebased performance line.
 */
export function simulate(
  legs: Leg[],
  pricesBySymbol: Record<string, PricePoint[]>,
  benchmark?: PricePoint[] | null
): BacktestResult {
  const sortedLegs = [...legs].sort((a, b) => (a.startDate < b.startDate ? -1 : 1));
  const firstLeg = sortedLegs[0];

  // Master date axis: union of every involved symbol's dates, restricted
  // to on/after the first leg's symbols' earliest common availability so
  // we don't start the sim before all of them actually have a price.
  const firstLegSymbols = firstLeg.holdings.map((h) => h.symbol);
  const effectiveStart = firstLegSymbols.reduce((max, sym) => {
    const first = pricesBySymbol[sym]?.[0]?.date ?? firstLeg.startDate;
    return first > max ? first : max;
  }, firstLeg.startDate);

  const allSymbols = Array.from(
    new Set(sortedLegs.flatMap((l) => l.holdings.map((h) => h.symbol)))
  );
  const dateSet = new Set<string>();
  for (const sym of allSymbols) {
    for (const p of pricesBySymbol[sym] ?? []) {
      if (p.date >= effectiveStart) dateSet.add(p.date);
    }
  }
  const dates = Array.from(dateSet).sort();

  const cursors = new Map(
    allSymbols.map((sym) => [sym, makeCursor(pricesBySymbol[sym] ?? [])])
  );
  const priceAt = (sym: string, date: string) => cursors.get(sym)!(date);

  const units = new Map<string, number>();
  const portfolioIndex: number[] = [];

  let legPointer = 0;
  const applyLeg = (leg: Leg, date: string, currentValue: number) => {
    units.clear();
    const totalWeight = leg.holdings.reduce((s, h) => s + h.weightPct, 0) || 100;
    for (const h of leg.holdings) {
      const price = priceAt(h.symbol, date);
      if (price == null || price <= 0) continue;
      units.set(h.symbol, (currentValue * (h.weightPct / totalWeight)) / price);
    }
  };

  for (let i = 0; i < dates.length; i++) {
    const date = dates[i];
    const legPointerBefore = legPointer;

    while (
      legPointer + 1 < sortedLegs.length &&
      sortedLegs[legPointer + 1].startDate <= date
    ) {
      legPointer++;
    }

    if (i === 0) {
      applyLeg(sortedLegs[0], date, 100);
    } else if (legPointer !== legPointerBefore) {
      // The first trading day on/after a later leg's startDate (which may
      // itself fall on a weekend/holiday) — rebalance into it exactly
      // once, using the value accumulated under the old leg.
      const currentValue = Array.from(units.entries()).reduce(
        (sum, [sym, u]) => sum + u * (priceAt(sym, date) ?? 0),
        0
      );
      applyLeg(sortedLegs[legPointer], date, currentValue);
    }

    const value = Array.from(units.entries()).reduce(
      (sum, [sym, u]) => sum + u * (priceAt(sym, date) ?? 0),
      0
    );
    portfolioIndex.push(value);
  }

  const benchmarkIndex = benchmark ? rebase(benchmark, dates) : null;

  return {
    dates,
    portfolioIndex,
    benchmarkIndex,
    ...computeStats(dates, portfolioIndex),
  };
}

export type Stats = {
  totalReturnPct: number;
  cagrPct: number;
  maxDrawdownPct: number;
  volatilityPct: number;
};

/**
 * Same math the final result uses, but callable on any prefix of a run —
 * lets the UI show "as of today's scrub position" stats live during
 * playback instead of only once the animation finishes.
 */
export function computeStats(dates: string[], portfolioIndex: number[]): Stats {
  const last = portfolioIndex[portfolioIndex.length - 1] ?? 100;
  const totalReturnPct = last - 100;
  const days =
    (new Date(dates[dates.length - 1]).getTime() - new Date(dates[0]).getTime()) /
      MS_PER_DAY || 1;
  const cagrPct = (Math.pow(last / 100, 365.25 / days) - 1) * 100;

  let runningMax = -Infinity;
  let maxDrawdownPct = 0;
  for (const v of portfolioIndex) {
    runningMax = Math.max(runningMax, v);
    const drawdown = (v / runningMax - 1) * 100;
    if (drawdown < maxDrawdownPct) maxDrawdownPct = drawdown;
  }

  const dailyReturns: number[] = [];
  for (let i = 1; i < portfolioIndex.length; i++) {
    if (portfolioIndex[i - 1] > 0) {
      dailyReturns.push(portfolioIndex[i] / portfolioIndex[i - 1] - 1);
    }
  }
  const meanReturn =
    dailyReturns.reduce((s, r) => s + r, 0) / (dailyReturns.length || 1);
  const variance =
    dailyReturns.reduce((s, r) => s + (r - meanReturn) ** 2, 0) /
    (dailyReturns.length || 1);
  const volatilityPct = Math.sqrt(variance) * Math.sqrt(252) * 100;

  return { totalReturnPct, cagrPct, maxDrawdownPct, volatilityPct };
}
