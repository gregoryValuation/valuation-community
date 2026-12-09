import { NextResponse } from "next/server";
import { resolveCik, fetchCompanyProfile, fetchSameIndustryTickers, fetchCompanyFinancials } from "@/lib/sec-edgar";
import { getRegularMarketPrice } from "@/lib/yahoo";
import { getNasdaqProfile } from "@/lib/nasdaq";
import { megaCapCandidatesForSector } from "@/lib/mega-cap-pool";
import { mapWithConcurrency } from "@/lib/concurrency";

// Candidate pool size kept modest — each candidate costs a parallel SEC
// EDGAR + NASDAQ + Yahoo round trip, and this is a lazy-loaded suggestion
// list (not blocking the main page), not worth widening further.
// SEC's same-SIC listing sorts alphabetically by company name, so a
// shallow pool skews toward whatever sorts early and misses well-known
// names that sort later (see fetchSameIndustryTickers) — 40 gives the
// market-cap filter below a realistic shot at finding true size-peers
// without fetching the entire SIC code.
const CANDIDATE_POOL = 40;
const SUGGESTION_LIMIT = 8;
const MIN_BEFORE_FALLBACK = 3;

type Candidate = { ticker: string; companyName: string; marketCap: number | null; industryMatch: boolean };

async function enrichCandidate(
  candidateTicker: string,
  targetIndustry: string | null
): Promise<Candidate | null> {
  try {
    const [nasdaqProfile, price, financials] = await Promise.all([
      getNasdaqProfile(candidateTicker),
      getRegularMarketPrice(candidateTicker),
      fetchCompanyFinancials(candidateTicker, 1).catch(() => null),
    ]);
    // A candidate we can't resolve real financials/shares for (e.g. a
    // foreign private issuer filing 20-F, no US-GAAP XBRL) can't be sized
    // at all — drop it rather than let a null market cap silently skip
    // the size filter below.
    if (!financials) return null;
    const i = financials.series.fiscalYears.length - 1;
    const shares = i >= 0 ? financials.series.dilutedShares[i] : null;
    const marketCap = price != null && shares != null ? price * shares : null;
    if (marketCap == null) return null;
    const industryMatch =
      !!targetIndustry && !!nasdaqProfile.industry && nasdaqProfile.industry.toLowerCase() === targetIndustry.toLowerCase();
    return { ticker: candidateTicker, companyName: financials.companyName, marketCap, industryMatch };
  } catch {
    return null;
  }
}

// Up to ~40 candidates x 3 real API calls each makes this the heaviest
// per-tab fetch on the page — a short cache keyed on the full query
// means re-opening Comps for the same company (the common case: a
// visitor flips between tabs, or revisits) is instant instead of
// re-running that whole candidate search.
const CACHE_TTL_MS = 10 * 60_000;
const CACHE_MAX_ENTRIES = 300;
const cache = new Map<string, { at: number; body: unknown }>();

export async function GET(request: Request) {
  const url = new URL(request.url);
  const ticker = url.searchParams.get("ticker")?.trim();
  const targetIndustry = url.searchParams.get("industry")?.trim() || null;
  const targetSector = url.searchParams.get("sector")?.trim() || null;
  const targetMarketCapRaw = url.searchParams.get("marketCap");
  const targetMarketCap = targetMarketCapRaw ? Number(targetMarketCapRaw) : null;

  if (!ticker) {
    return NextResponse.json({ error: "A ticker is required." }, { status: 400 });
  }

  const cacheKey = `${ticker.toUpperCase()}|${targetIndustry ?? ""}|${targetSector ?? ""}|${targetMarketCapRaw ?? ""}`;
  const cached = cache.get(cacheKey);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
    return NextResponse.json(cached.body);
  }

  const resolved = await resolveCik(ticker);
  if (!resolved) return NextResponse.json({ suggestions: [] });

  const profile = await fetchCompanyProfile(resolved.cik);

  const pool = profile.sic ? await fetchSameIndustryTickers(profile.sic, resolved.matchedTicker, CANDIDATE_POOL) : [];

  const inRange = (cand: Candidate) => {
    if (targetMarketCap == null || cand.marketCap == null) return true;
    const ratio = cand.marketCap / targetMarketCap;
    return ratio >= 0.2 && ratio <= 5;
  };

  const results = await mapWithConcurrency(pool, 6, (t) => enrichCandidate(t, targetIndustry));
  let filtered = results.filter((r): r is Candidate => r != null && inRange(r));

  // SIC-only matching can't find a mega-cap's real cross-industry peers
  // (Apple's true comps — Microsoft, Google — sit under a different SIC
  // code entirely from "Electronic Computers"). When the primary search
  // comes up short, widen into a hand-picked pool of well-known real
  // large/mega-cap tickers, narrowed to the target's own NASDAQ sector —
  // every number shown is still fetched live through the same pipeline,
  // only the candidate *list* is pre-curated rather than SIC-derived.
  if (filtered.length < MIN_BEFORE_FALLBACK) {
    const already = new Set(filtered.map((c) => c.ticker));
    const fallbackTickers = megaCapCandidatesForSector(targetSector, resolved.matchedTicker).filter(
      (t) => !already.has(t) && !pool.includes(t)
    );
    const fallbackResults = await mapWithConcurrency(fallbackTickers, 6, (t) => enrichCandidate(t, targetIndustry));
    const fallbackFiltered = fallbackResults.filter((r): r is Candidate => r != null && inRange(r));
    filtered = [...filtered, ...fallbackFiltered];
  }

  // Prefer an exact NASDAQ-industry match over a same-SIC-only match,
  // then rank by how close in size the peer is to the target.
  filtered.sort((a, b) => {
    if (a.industryMatch !== b.industryMatch) return a.industryMatch ? -1 : 1;
    if (targetMarketCap == null || a.marketCap == null || b.marketCap == null) return 0;
    const da = Math.abs(Math.log(a.marketCap / targetMarketCap));
    const db = Math.abs(Math.log(b.marketCap / targetMarketCap));
    return da - db;
  });

  const body = {
    suggestions: filtered.slice(0, SUGGESTION_LIMIT).map((c) => ({
      ticker: c.ticker,
      companyName: c.companyName,
      marketCap: c.marketCap,
    })),
  };
  if (cache.size >= CACHE_MAX_ENTRIES) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey != null) cache.delete(oldestKey);
  }
  cache.set(cacheKey, { at: Date.now(), body });
  return NextResponse.json(body);
}
