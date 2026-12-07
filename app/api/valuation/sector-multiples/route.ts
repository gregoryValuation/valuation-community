import { NextResponse } from "next/server";
import { fetchCompanyFinancials } from "@/lib/sec-edgar";
import { getRegularMarketPrice } from "@/lib/yahoo";
import { computeCompSnapshot, type CompSnapshot } from "@/lib/valuation-multiples";
import { MEGA_CAP_POOL } from "@/lib/mega-cap-pool";

const BUCKET_LABELS: Record<string, string> = {
  technology: "Technology",
  consumer: "Consumer",
  financials: "Financials",
  healthcare: "Health Care",
  energy: "Energy",
  industrials: "Industrials",
  materials: "Materials",
  utilities: "Utilities",
  telecom: "Telecom",
  realestate: "Real Estate",
};

function median(values: (number | null)[]): number | null {
  const v = values.filter((x): x is number => x != null).sort((a, b) => a - b);
  if (v.length === 0) return null;
  const mid = Math.floor(v.length / 2);
  return v.length % 2 === 0 ? (v[mid - 1] + v[mid]) / 2 : v[mid];
}

async function snapshotFor(ticker: string): Promise<CompSnapshot | null> {
  try {
    const [financials, price] = await Promise.all([fetchCompanyFinancials(ticker, 1), getRegularMarketPrice(ticker)]);
    return computeCompSnapshot(financials.matchedTicker, financials.companyName, financials.series, price);
  } catch {
    return null;
  }
}

/** Every bucket's full real company list (not a 5-name sample) feeds the
 * sector medians below — but ~145 tickers across 10 buckets fired as one
 * giant Promise.all risks tripping SEC EDGAR's fair-use rate limit. This
 * runs a bounded number of lookups at a time instead. */
async function mapWithConcurrency<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

// Cached for 6 hours — this computes real financials for every company in
// every sector bucket (~145 tickers), which is too heavy to redo per
// visitor; sector medians don't need to be more current than that anyway.
//
// `export const revalidate` alone doesn't help here: every underlying
// fetch (Yahoo price, SEC EDGAR) is hardcoded `cache: "no-store"" so the
// route never qualifies for Next's static/ISR caching in the first place.
// A plain module-level cache is the pragmatic fix — it won't survive a
// serverless cold start on Vercel, but it does make every request after
// the first (in a warm instance) instant instead of a ~10s recompute.
const CACHE_TTL_MS = 21600_000; // 6 hours
let cache: { at: number; body: unknown } | null = null;

async function computeSectorMultiples() {
  const buckets = [...new Set(MEGA_CAP_POOL.map((e) => e.bucket))];
  const rows = await Promise.all(
    buckets.map(async (bucket) => {
      const tickers = MEGA_CAP_POOL.filter((e) => e.bucket === bucket).map((e) => e.ticker);
      const snapshots = await mapWithConcurrency(tickers, 12, snapshotFor);
      const valid = snapshots.filter((s): s is CompSnapshot => s != null);
      return {
        bucket,
        label: BUCKET_LABELS[bucket] ?? bucket,
        sampleSize: valid.length,
        pe: median(valid.map((s) => s.pe)),
        evToEbitda: median(valid.map((s) => s.evToEbitda)),
        evToSales: median(valid.map((s) => s.evToSales)),
        companies: valid.map((s) => ({
          ticker: s.ticker,
          companyName: s.companyName,
          price: s.price,
          marketCap: s.marketCap,
          pe: s.pe,
          ps: s.ps,
          pb: s.pb,
          evToEbitda: s.evToEbitda,
          evToSales: s.evToSales,
        })),
      };
    })
  );
  return { rows };
}

export async function GET() {
  if (cache && Date.now() - cache.at < CACHE_TTL_MS) {
    return NextResponse.json(cache.body);
  }
  const body = await computeSectorMultiples();
  cache = { at: Date.now(), body };
  return NextResponse.json(body);
}
