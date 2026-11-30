import { NextResponse } from "next/server";
import { getDailyAdjustedClose } from "@/lib/yahoo";

// Major-index tickers on Yahoo's chart endpoint — same provider already
// used for every other price series on the site, just four lightweight
// calls instead of the full SEC EDGAR + NASDAQ + beta pipeline a company
// lookup needs, so this loads fast for a landing-page widget.
const INDICES = [
  { key: "sp500", symbol: "^GSPC", label: "S&P 500" },
  { key: "nasdaq", symbol: "^IXIC", label: "Nasdaq Composite" },
  { key: "dowjones", symbol: "^DJI", label: "Dow Jones" },
  { key: "asx200", symbol: "^AXJO", label: "ASX 200" },
];

function oneYearAgo(): string {
  const d = new Date();
  d.setFullYear(d.getFullYear() - 1);
  return d.toISOString().slice(0, 10);
}

export async function GET() {
  const start = oneYearAgo();
  const results = await Promise.all(INDICES.map((i) => getDailyAdjustedClose(i.symbol, start)));
  return NextResponse.json(
    INDICES.map((i, idx) => ({ key: i.key, label: i.label, points: results[idx] ?? [] }))
  );
}
