import { NextResponse } from "next/server";
import { fetchCompanyFinancials, fetchCompanyProfile, fetchSameIndustryTickers } from "@/lib/sec-edgar";
import { getPriceSeriesForDates, getRegularMarketPrice, getDailyAdjustedClose, getBeta } from "@/lib/yahoo";
import { getNasdaqProfile } from "@/lib/nasdaq";
import { getCompanySummary } from "@/lib/wikipedia";
import { computeHistoricalRatios } from "@/lib/dcf";
import {
  computeCostWaterfall,
  computeHistoricalMultiples,
  computeReturnsAndLeverage,
} from "@/lib/valuation-multiples";

function twoYearsAgo(): string {
  const d = new Date();
  d.setFullYear(d.getFullYear() - 2);
  return d.toISOString().slice(0, 10);
}

// Every call here is real SEC EDGAR / Yahoo / NASDAQ / Wikipedia data, so
// it's not instant — but repeat lookups of the same ticker (a popular
// stock looked up by several visitors, or one visitor re-opening it) don't
// need to re-fetch and re-parse the same multi-MB SEC filing every time.
// Capped size + a short TTL keeps this a cache, not an unbounded leak.
const CACHE_TTL_MS = 10 * 60_000; // 10 minutes
const CACHE_MAX_ENTRIES = 300;
const cache = new Map<string, { at: number; body: unknown }>();

function cacheGet(key: string): unknown | undefined {
  const hit = cache.get(key);
  if (!hit || Date.now() - hit.at >= CACHE_TTL_MS) return undefined;
  return hit.body;
}

function cacheSet(key: string, body: unknown) {
  if (cache.size >= CACHE_MAX_ENTRIES) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey != null) cache.delete(oldestKey);
  }
  cache.set(key, { at: Date.now(), body });
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ ticker: string }> }
) {
  const { ticker } = await params;
  const cacheKey = ticker.trim().toUpperCase();
  const cached = cacheGet(cacheKey);
  if (cached) return NextResponse.json(cached);

  let financials;
  try {
    financials = await fetchCompanyFinancials(ticker, 10, true);
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "SEC EDGAR lookup failed." },
      { status: 400 }
    );
  }

  const { series, allFacts, companyName, matchedTicker, cik, warnings } = financials;
  if (series.fiscalYears.length === 0) {
    return NextResponse.json({ error: "No usable financial history found." }, { status: 400 });
  }

  // `fetchSameIndustryTickers` only depends on `secProfile.sic`, which is
  // itself one of the branches below — chaining it off that one promise
  // (instead of `await`-ing it afterward, in series) lets it start the
  // moment the SIC code is known instead of waiting for every other
  // branch (Yahoo price history, NASDAQ profile, ...) to settle first.
  const secProfilePromise = fetchCompanyProfile(cik);
  const sameIndustryPromise = secProfilePromise.then((p) =>
    p.sic ? fetchSameIndustryTickers(p.sic, matchedTicker) : []
  );

  const [
    pricesAtFiscalYearEnd,
    currentPrice,
    secProfile,
    nasdaqProfile,
    priceHistory,
    beta,
    wikipediaSummary,
    sameIndustryTickers,
  ] = await Promise.all([
    getPriceSeriesForDates(matchedTicker, series.fiscalYears),
    getRegularMarketPrice(matchedTicker),
    secProfilePromise,
    getNasdaqProfile(matchedTicker),
    getDailyAdjustedClose(matchedTicker, twoYearsAgo()),
    getBeta(matchedTicker),
    getCompanySummary(companyName),
    sameIndustryPromise,
  ]);

  // NASDAQ gives a GICS-equivalent Sector/Industry pair — meaningfully
  // finer than SEC's SIC Division grouping — so it's the primary source
  // for classification; SEC's SIC description is the fallback when NASDAQ
  // doesn't cover a ticker.
  //
  // For the narrative description, Wikipedia goes first instead: its
  // article is resolved by an exact title match against the company's own
  // SEC-registered name, so it's reliably about the parent public company.
  // NASDAQ's free-text `CompanyDescription` field has no such guarantee —
  // confirmed via GS, where it currently describes a subsidiary (Goldman
  // Sachs Asset Management) rather than The Goldman Sachs Group itself.
  // NASDAQ's description is kept only as a fallback for tickers with no
  // Wikipedia page (recent IPOs, smaller companies).
  const description = wikipediaSummary ?? nasdaqProfile.description;
  const sector = nasdaqProfile.sector;
  const industry = nasdaqProfile.industry ?? secProfile.sicDescription;

  const ratios = computeHistoricalRatios(series);
  const costWaterfall = computeCostWaterfall(series);
  const historicalMultiples = computeHistoricalMultiples(series, pricesAtFiscalYearEnd);
  const returnsAndLeverage = computeReturnsAndLeverage(series);

  const body = {
    ticker: matchedTicker,
    companyName,
    description,
    sector,
    industry,
    sameIndustryTickers,
    warnings,
    series,
    allFacts,
    ratios,
    costWaterfall,
    historicalMultiples,
    returnsAndLeverage,
    currentPrice,
    beta,
    priceHistory: priceHistory ?? [],
  };
  cacheSet(cacheKey, body);
  return NextResponse.json(body);
}
