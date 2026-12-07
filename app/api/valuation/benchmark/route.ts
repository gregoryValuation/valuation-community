import { NextResponse } from "next/server";
import { fetchCompanyFinancials } from "@/lib/sec-edgar";
import { getRegularMarketPrice } from "@/lib/yahoo";
import { getNasdaqProfile } from "@/lib/nasdaq";
import { computeHistoricalRatios } from "@/lib/dcf";
import { computeCompSnapshot } from "@/lib/valuation-multiples";

// A fixed, deliberately cross-sector set — one real benchmark name per
// major industry group — for the homepage's "what this tool actually
// shows" preview, instead of three content-free marketing cards.
const BENCHMARK_TICKERS = ["AAPL", "MSFT", "MCD", "JPM", "GS", "COST", "LLY"];

function lastValue(values: (number | null)[]): number | null {
  return [...values].reverse().find((v) => v != null) ?? null;
}

async function benchmarkRow(ticker: string) {
  try {
    const [financials, price, nasdaqProfile] = await Promise.all([
      fetchCompanyFinancials(ticker, 2),
      getRegularMarketPrice(ticker),
      getNasdaqProfile(ticker),
    ]);
    const ratios = computeHistoricalRatios(financials.series);
    const snapshot = computeCompSnapshot(financials.matchedTicker, financials.companyName, financials.series, price);
    return {
      ticker: financials.matchedTicker,
      companyName: financials.companyName,
      sector: nasdaqProfile.sector,
      price,
      marketCap: snapshot.marketCap,
      revenueGrowthYoy: lastValue(ratios.revenueYoyPct),
      opMargin: lastValue(ratios.ebitMarginPct),
      pe: snapshot.pe,
      evToEbitda: snapshot.evToEbitda,
      latestFiscalYear: financials.series.fiscalYears[financials.series.fiscalYears.length - 1] ?? null,
    };
  } catch {
    return null;
  }
}

// `export const revalidate` doesn't apply here — every underlying fetch
// (Yahoo price, SEC EDGAR, NASDAQ) is hardcoded `cache: "no-store"`, which
// opts the whole route out of Next's static/ISR caching. A plain
// module-level cache is the pragmatic fix for a warm instance (won't
// survive a serverless cold start, but that's an acceptable occasional
// miss for a landing-page preview table).
const CACHE_TTL_MS = 3600_000; // 1 hour
let cache: { at: number; body: unknown } | null = null;

export async function GET() {
  if (cache && Date.now() - cache.at < CACHE_TTL_MS) {
    return NextResponse.json(cache.body);
  }
  const rows = await Promise.all(BENCHMARK_TICKERS.map(benchmarkRow));
  const body = { rows: rows.filter((r) => r != null) };
  cache = { at: Date.now(), body };
  return NextResponse.json(body);
}
