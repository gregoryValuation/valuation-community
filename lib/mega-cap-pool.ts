// Fallback peer pool for the Comps tab's suggestion engine. SEC's SIC
// classification is too narrow to surface cross-industry strategic peers
// for a mega-cap (e.g. Apple's real-world comps — Microsoft, Google — sit
// under entirely different SIC codes from "Electronic Computers"), so when
// the primary same-SIC + market-cap search comes up short, this static
// list of real, currently-trading large/mega-cap US tickers is used as a
// secondary candidate pool instead.
//
// This list only supplies *ticker symbols* to try — every number shown to
// the user (price, market cap, multiples) is still fetched live and real
// at request time through the exact same enrichment pipeline as the
// primary search. The "bucket" here is a deliberately coarse, hand-picked
// grouping (not NASDAQ's own sector taxonomy) used only to narrow which
// ~20-30 of these candidates are worth enriching for a given target,
// cutting an otherwise-120-ticker fan-out down to a manageable size.
export const MEGA_CAP_POOL: { ticker: string; bucket: string }[] = [
  // Technology
  ...[
    "MSFT", "GOOGL", "META", "NVDA", "AVGO", "ORCL", "CRM", "ADBE", "CSCO", "AMD",
    "INTC", "IBM", "QCOM", "TXN", "NOW", "INTU", "AMAT", "MU", "ADI", "LRCX",
    "KLAC", "SNPS", "CDNS", "PANW", "FTNT", "DELL", "HPQ", "NFLX",
  ].map((ticker) => ({ ticker, bucket: "technology" })),

  // Consumer (discretionary + staples together — NASDAQ itself classifies
  // these inconsistently per company, so one combined bucket is safer
  // than guessing which sub-bucket a given peer belongs in)
  ...[
    "AMZN", "HD", "MCD", "NKE", "SBUX", "LOW", "TJX", "BKNG", "CMG", "YUM",
    "DRI", "MAR", "HLT", "PG", "KO", "PEP", "WMT", "COST", "CL", "KMB",
    "MDLZ", "MO", "PM", "STZ", "GIS", "KHC", "HSY", "DIS", "CMCSA",
  ].map((ticker) => ({ ticker, bucket: "consumer" })),

  // Financials
  ...[
    "JPM", "BAC", "WFC", "C", "GS", "MS", "AXP", "BLK", "SCHW", "USB",
    "PNC", "TFC", "COF", "SPGI", "ICE", "CME", "MCO", "V", "MA", "PYPL",
  ].map((ticker) => ({ ticker, bucket: "financials" })),

  // Health Care
  ...[
    "UNH", "JNJ", "LLY", "PFE", "ABBV", "MRK", "TMO", "ABT", "DHR", "BMY",
    "AMGN", "GILD", "CVS", "CI", "ELV", "HUM", "MDT", "ISRG", "VRTX", "REGN",
  ].map((ticker) => ({ ticker, bucket: "healthcare" })),

  // Energy
  ...["XOM", "CVX", "COP", "SLB", "EOG", "MPC", "PSX", "VLO", "OXY", "WMB"].map((ticker) => ({
    ticker,
    bucket: "energy",
  })),

  // Industrials (includes auto manufacturing — NASDAQ classifies TSLA/GM/F
  // here, not under Consumer Discretionary)
  ...[
    "BA", "CAT", "HON", "UPS", "GE", "LMT", "RTX", "DE", "MMM", "UNP",
    "CSX", "NSC", "FDX", "TSLA", "GM", "F",
  ].map((ticker) => ({ ticker, bucket: "industrials" })),

  // Materials
  ...["LIN", "APD", "SHW", "FCX", "NEM", "DOW", "DD"].map((ticker) => ({ ticker, bucket: "materials" })),

  // Utilities
  ...["NEE", "DUK", "SO", "D", "AEP", "EXC"].map((ticker) => ({ ticker, bucket: "utilities" })),

  // Telecommunications
  ...["T", "VZ", "TMUS", "CHTR", "WBD"].map((ticker) => ({ ticker, bucket: "telecom" })),

  // Real Estate
  ...["PLD", "AMT", "EQIX", "PSA", "O"].map((ticker) => ({ ticker, bucket: "realestate" })),
];

/** Maps a real NASDAQ `sector` string (as returned by lib/nasdaq.ts) onto
 * one of this file's coarse buckets. Verified against live NASDAQ data for
 * a representative ticker in each category before being hardcoded here —
 * not a guess at NASDAQ's taxonomy. Returns null for an unmapped/unknown
 * sector string, in which case the fallback pool simply isn't used. */
export function sectorToBucket(sector: string | null): string | null {
  if (!sector) return null;
  const s = sector.trim().toLowerCase();
  const map: Record<string, string> = {
    technology: "technology",
    "consumer discretionary": "consumer",
    "consumer staples": "consumer",
    "consumer durables": "consumer",
    "consumer non-durables": "consumer",
    "consumer services": "consumer",
    finance: "financials",
    financials: "financials",
    "health care": "healthcare",
    healthcare: "healthcare",
    energy: "energy",
    industrials: "industrials",
    "capital goods": "industrials",
    transportation: "industrials",
    "basic materials": "materials",
    "basic industries": "materials",
    utilities: "utilities",
    "public utilities": "utilities",
    telecommunications: "telecom",
    "real estate": "realestate",
  };
  return map[s] ?? null;
}

export function megaCapCandidatesForSector(sector: string | null, exclude: string): string[] {
  const bucket = sectorToBucket(sector);
  if (!bucket) return [];
  const excludeUpper = exclude.toUpperCase();
  return MEGA_CAP_POOL.filter((e) => e.bucket === bucket && e.ticker !== excludeUpper).map((e) => e.ticker);
}
