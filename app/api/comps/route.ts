import { NextResponse } from "next/server";
import { fetchCompanyFinancials } from "@/lib/sec-edgar";
import { getRegularMarketPrice } from "@/lib/yahoo";
import { computeCompSnapshot, type CompSnapshot } from "@/lib/valuation-multiples";
import { mapWithConcurrency } from "@/lib/concurrency";

type RequestBody = { targetTicker: string; compTickers: string[] };

// Keyed per-ticker (not per-request) since the same ticker shows up as
// the target in one request and as a peer in many others — this way
// every caller benefits, not just an identical repeat of the same
// target+peer-set combination.
const CACHE_TTL_MS = 10 * 60_000;
const CACHE_MAX_ENTRIES = 500;
const snapshotCache = new Map<string, { at: number; value: CompSnapshot }>();

async function snapshotFor(ticker: string): Promise<CompSnapshot | { error: string; ticker: string }> {
  const key = ticker.trim().toUpperCase();
  const cached = snapshotCache.get(key);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) return cached.value;
  try {
    const [financials, price] = await Promise.all([
      fetchCompanyFinancials(ticker, 1),
      getRegularMarketPrice(ticker),
    ]);
    const snapshot = computeCompSnapshot(financials.matchedTicker, financials.companyName, financials.series, price);
    if (snapshotCache.size >= CACHE_MAX_ENTRIES) {
      const oldestKey = snapshotCache.keys().next().value;
      if (oldestKey != null) snapshotCache.delete(oldestKey);
    }
    snapshotCache.set(key, { at: Date.now(), value: snapshot });
    return snapshot;
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Lookup failed.", ticker };
  }
}

export async function POST(request: Request) {
  let body: RequestBody;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const targetTicker = body.targetTicker?.trim();
  const compTickers = Array.isArray(body.compTickers)
    ? body.compTickers.map((t) => t.trim()).filter(Boolean)
    : [];
  if (!targetTicker) {
    return NextResponse.json({ error: "A target ticker is required." }, { status: 400 });
  }
  if (compTickers.length === 0) {
    return NextResponse.json({ error: "Add at least one comparable company." }, { status: 400 });
  }

  const [targetResult, ...compResults] = await mapWithConcurrency(
    [targetTicker, ...compTickers],
    6,
    snapshotFor
  );

  if ("error" in targetResult) {
    return NextResponse.json(
      { error: `Target ticker "${targetTicker}": ${targetResult.error}` },
      { status: 400 }
    );
  }

  const failedComps = compResults.filter((r): r is { error: string; ticker: string } => "error" in r);
  const comps = compResults.filter((r): r is CompSnapshot => !("error" in r));
  if (comps.length === 0) {
    return NextResponse.json(
      { error: `None of the comparable tickers could be resolved: ${failedComps.map((f) => f.ticker).join(", ")}.` },
      { status: 400 }
    );
  }

  return NextResponse.json({
    target: targetResult,
    comps,
    failedComps: failedComps.map((f) => f.ticker),
  });
}
