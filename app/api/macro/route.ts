import { NextResponse } from "next/server";
import { getDailyAdjustedClose } from "@/lib/yahoo";

// Real valuation-relevant market anchors — not an arbitrary index grab
// bag. US 10Y is the standard DCF/ERP risk-free-rate reference; VIX is
// the standard market-sentiment/vol reference. No forward P/E here: this
// site has no consensus-estimates data source, so an index-level forward
// multiple would have to be invented rather than fetched.
const METRICS: { key: string; symbol: string; label: string; kind: "index" | "yield" }[] = [
  { key: "sp500", symbol: "^GSPC", label: "S&P 500", kind: "index" },
  { key: "nasdaq100", symbol: "^NDX", label: "Nasdaq 100", kind: "index" },
  { key: "us10y", symbol: "^TNX", label: "US 10Y Treasury Yield", kind: "yield" },
  { key: "vix", symbol: "^VIX", label: "VIX", kind: "index" },
  // Added for the homepage cover's telemetry strip (components/cover.tsx).
  { key: "dowjones", symbol: "^DJI", label: "Dow Jones", kind: "index" },
  { key: "nasdaq", symbol: "^IXIC", label: "Nasdaq Composite", kind: "index" },
  { key: "dxy", symbol: "DX-Y.NYB", label: "US Dollar Index", kind: "index" },
];

function oneYearAgo(): string {
  const d = new Date();
  d.setFullYear(d.getFullYear() - 1);
  return d.toISOString().slice(0, 10);
}

export async function GET() {
  const start = oneYearAgo();
  const results = await Promise.all(METRICS.map((m) => getDailyAdjustedClose(m.symbol, start)));

  return NextResponse.json(
    METRICS.map((m, i) => {
      const points = results[i] ?? [];
      const last = points.length ? points[points.length - 1].close : null;
      const prev = points.length > 1 ? points[points.length - 2].close : null;
      // Yield changes are quoted in percentage points (e.g. "+0.05pp"),
      // not a relative % of an already-tiny percentage figure.
      const change =
        last != null && prev != null
          ? m.kind === "yield"
            ? last - prev
            : (last / prev - 1) * 100
          : null;
      return { key: m.key, label: m.label, kind: m.kind, level: last, change, points };
    })
  );
}
