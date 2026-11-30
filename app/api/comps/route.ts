import { NextResponse } from "next/server";
import { fetchCompanyFinancials } from "@/lib/sec-edgar";
import { getRegularMarketPrice } from "@/lib/yahoo";
import { computeCompSnapshot, type CompSnapshot } from "@/lib/valuation-multiples";

type RequestBody = { targetTicker: string; compTickers: string[] };

async function snapshotFor(ticker: string): Promise<CompSnapshot | { error: string; ticker: string }> {
  try {
    const [financials, price] = await Promise.all([
      fetchCompanyFinancials(ticker, 1),
      getRegularMarketPrice(ticker),
    ]);
    return computeCompSnapshot(financials.matchedTicker, financials.companyName, financials.series, price);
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

  const [targetResult, ...compResults] = await Promise.all(
    [targetTicker, ...compTickers].map(snapshotFor)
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
