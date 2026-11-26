import { NextResponse } from "next/server";
import { lookupSymbol, getDailyAdjustedClose } from "@/lib/yahoo";
import { simulate, type Leg } from "@/lib/backtest";

// ETFs rather than raw indices — the chart endpoint's adjclose accounts
// for dividends on these, which a price-only index ticker wouldn't.
const BENCHMARKS = {
  SPY: "SPY", // S&P 500
  ASX200: "STW.AX", // SPDR S&P/ASX 200
} as const;
type BenchmarkKey = keyof typeof BENCHMARKS;

type RequestBody = {
  legs: Leg[];
  benchmark?: BenchmarkKey | null;
};

export async function POST(request: Request) {
  let body: RequestBody;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const legs = body.legs;
  if (!Array.isArray(legs) || legs.length === 0) {
    return NextResponse.json({ error: "At least one leg is required." }, { status: 400 });
  }
  for (const leg of legs) {
    if (!leg.startDate || !Array.isArray(leg.holdings) || leg.holdings.length === 0) {
      return NextResponse.json(
        { error: "Each leg needs a start date and at least one holding." },
        { status: 400 }
      );
    }
  }

  const sortedLegs = [...legs].sort((a, b) => (a.startDate < b.startDate ? -1 : 1));
  const firstStartDate = sortedLegs[0].startDate;
  const rawSymbols = Array.from(
    new Set(legs.flatMap((l) => l.holdings.map((h) => h.symbol.trim().toUpperCase())))
  );

  const resolved = await Promise.all(
    rawSymbols.map(async (raw) => {
      const symbol = await lookupSymbol(raw);
      return { raw, symbol };
    })
  );
  const unresolved = resolved.filter((r) => !r.symbol);
  if (unresolved.length > 0) {
    return NextResponse.json(
      {
        error: `These tickers don't match a Yahoo Finance symbol: ${unresolved
          .map((r) => r.raw)
          .join(", ")}.`,
      },
      { status: 400 }
    );
  }
  const symbolByRaw = new Map(resolved.map((r) => [r.raw, r.symbol as string]));

  // Re-key every leg's holdings onto the canonical symbol Yahoo returned,
  // so a user typing a lowercase/loosely-cased ticker still matches the
  // price series fetched below.
  const canonicalLegs: Leg[] = sortedLegs.map((leg) => ({
    startDate: leg.startDate,
    holdings: leg.holdings.map((h) => ({
      ...h,
      symbol: symbolByRaw.get(h.symbol.trim().toUpperCase())!,
    })),
  }));
  const canonicalSymbols = Array.from(new Set(canonicalLegs.flatMap((l) => l.holdings.map((h) => h.symbol))));

  const priceEntries = await Promise.all(
    canonicalSymbols.map(async (symbol) => {
      const points = await getDailyAdjustedClose(symbol, firstStartDate);
      return { symbol, points };
    })
  );
  const missingData = priceEntries.filter((p) => !p.points);
  if (missingData.length > 0) {
    return NextResponse.json(
      {
        error: `No historical price data for: ${missingData.map((m) => m.symbol).join(", ")}.`,
      },
      { status: 400 }
    );
  }
  const pricesBySymbol = Object.fromEntries(
    priceEntries.map((p) => [p.symbol, p.points!])
  );

  let benchmarkSeries = null;
  if (body.benchmark && BENCHMARKS[body.benchmark]) {
    benchmarkSeries = await getDailyAdjustedClose(BENCHMARKS[body.benchmark], firstStartDate);
  }

  const result = simulate(canonicalLegs, pricesBySymbol, benchmarkSeries);
  return NextResponse.json(result);
}
