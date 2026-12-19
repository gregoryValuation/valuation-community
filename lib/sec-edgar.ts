// SEC EDGAR data access: free, official US-GAAP financial statement history
// via the XBRL "company facts" API. Only covers US domestic filers that
// submit XBRL-tagged 10-Ks — foreign private issuers (20-F/40-F, e.g. ASX
// listings) aren't covered, which is why the /dcf feature is US-only.
//
// Ported from the project's own `dcf` Claude Skill (auto_dcf.py/sec_edgar.py)
// and the standalone ClaudeDCF project's data/sec_edgar_client.py — same tag
// dictionary, same annual-point dedupe rule, same gap-filling merge strategy.

const TICKER_MAP_URL = "https://www.sec.gov/files/company_tickers.json";
const COMPANY_FACTS_URL = "https://data.sec.gov/api/xbrl/companyfacts/CIK";

// Full fiscal year duration window (days) for flow items — filters out
// quarterly/YTD facts that share the same XBRL tag as the annual one.
const MIN_ANNUAL_DAYS = 330;
const MAX_ANNUAL_DAYS = 400;

// Prioritized US-GAAP tag candidates per line item. Different filers (and
// the same filer across years) use different tags for the same concept;
// each list is tried in order and merged period-by-period — an earlier
// candidate wins for any period it covers, later candidates only fill gaps.
const CONCEPT_TAGS: Record<string, string[]> = {
  revenue: [
    "Revenues",
    "RevenueFromContractWithCustomerExcludingAssessedTax",
    "RevenueFromContractWithCustomerIncludingAssessedTax",
    "SalesRevenueNet",
    "SalesRevenueGoodsNet",
    "SalesRevenueServicesNet",
    // Banks/brokers (e.g. Goldman Sachs) don't report a standard "Revenues"
    // tag at all — this is their closest equivalent. Last in the list so
    // it only fills the gap for filers with nothing else, never overrides
    // a normal company's standard revenue tag.
    "RevenuesNetOfInterestExpense",
  ],
  cogs: ["CostOfGoodsAndServicesSold", "CostOfRevenue", "CostOfGoodsSold", "CostOfServices"],
  grossProfit: ["GrossProfit"],
  researchDevelopment: [
    "ResearchAndDevelopmentExpense",
    "ResearchAndDevelopmentExpenseExcludingAcquiredInProcessCost",
  ],
  sga: ["SellingGeneralAndAdministrativeExpense"],
  ebit: ["OperatingIncomeLoss"],
  pretaxIncome: [
    "IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest",
    "IncomeLossFromContinuingOperationsBeforeIncomeTaxesMinorityInterestAndIncomeLossFromEquityMethodInvestments",
    "IncomeLossFromContinuingOperationsBeforeIncomeTaxesDomestic",
  ],
  netIncome: ["NetIncomeLoss", "ProfitLoss"],
  taxExpense: ["IncomeTaxExpenseBenefit"],
  capex: [
    "PaymentsToAcquirePropertyPlantAndEquipment",
    "PaymentsForCapitalImprovements",
    "PaymentsToAcquireProductiveAssets",
  ],
  operatingCashFlow: [
    "NetCashProvidedByUsedInOperatingActivities",
    "NetCashProvidedByUsedInOperatingActivitiesContinuingOperations",
  ],
  investingCashFlow: [
    "NetCashProvidedByUsedInInvestingActivities",
    "NetCashProvidedByUsedInInvestingActivitiesContinuingOperations",
  ],
  financingCashFlow: [
    "NetCashProvidedByUsedInFinancingActivities",
    "NetCashProvidedByUsedInFinancingActivitiesContinuingOperations",
  ],
  shareBasedCompensation: ["ShareBasedCompensation"],
  dividendsPaid: ["PaymentsOfDividends", "PaymentsOfDividendsCommonStock"],
  shareRepurchases: ["PaymentsForRepurchaseOfCommonStock"],
  netChangeInCash: [
    "CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalentsPeriodIncreaseDecreaseIncludingExchangeRateEffect",
    "CashAndCashEquivalentsPeriodIncreaseDecrease",
  ],
  da: [
    "DepreciationDepletionAndAmortization",
    "DepreciationAmortizationAndAccretionNet",
    "DepreciationAndAmortization",
  ],
  cashAndStInvestments: [
    "CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents",
    "CashAndCashEquivalentsAtCarryingValue",
  ],
  totalAssets: ["Assets"],
  totalLiabilities: ["Liabilities"],
  currentAssets: ["AssetsCurrent"],
  currentLiabilities: ["LiabilitiesCurrent"],
  totalEquity: ["StockholdersEquity"],
  totalEquityGmi: ["StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest"],
  ltDebtNoncurrent: ["LongTermDebtNoncurrent", "LongTermDebt"],
  ltDebtCurrent: ["LongTermDebtCurrent", "DebtCurrent", "ShortTermBorrowings"],
  interestExpense: ["InterestPaidNet", "InterestExpense"],
  preferredStock: ["PreferredStockValue"],
  inventory: ["InventoryNet"],
  accountsReceivable: ["AccountsReceivableNetCurrent", "ReceivablesNetCurrent"],
  accountsPayable: ["AccountsPayableCurrent", "AccountsPayableTradeCurrent"],
};
const SHARE_TAGS = ["WeightedAverageNumberOfDilutedSharesOutstanding"];

type XbrlFact = { form?: string; start?: string; end?: string; val?: number; filed?: string };

function userAgent(): string {
  const contact = process.env.SEC_EDGAR_CONTACT;
  if (!contact) {
    throw new Error(
      "SEC_EDGAR_CONTACT is not set — SEC requires every request to identify the requester " +
        "(e.g. \"Your Name you@example.com\"). Add it to .env.local."
    );
  }
  return `ValuationCommunity/1.0 (${contact})`;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** SEC's fair-use rate limit (undocumented exact threshold, roughly
 * 10 req/s) returns a plain 429 with no Retry-After header — a short,
 * usually-transient throttle, not a real outage. A few requests from
 * this app alone stay well under it, but SEC sees traffic from every
 * other tool hitting the same endpoint at the same time, so a 429 can
 * still happen. Retrying after a short, increasing delay (not
 * immediately) resolves almost all of these without surfacing a raw
 * SEC URL/status code to the end user. */
async function fetchWithRetry(url: string, init: RequestInit, maxAttempts = 4): Promise<Response> {
  let lastRes: Response | null = null;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const res = await fetch(url, init);
    if (res.status !== 429) return res;
    lastRes = res;
    if (attempt < maxAttempts - 1) {
      await sleep(600 * 2 ** attempt + Math.random() * 300);
    }
  }
  return lastRes!;
}

async function getJson(url: string): Promise<unknown> {
  const res = await fetchWithRetry(url, {
    headers: { "User-Agent": userAgent(), "Accept-Encoding": "gzip, deflate" },
    // companyfacts/submissions only change on a new filing (quarterly at
    // most) — Next's persistent Data Cache (not just this instance's
    // memory) means a popular ticker doesn't refetch this multi-MB
    // payload from SEC on every cold serverless instance.
    next: { revalidate: 21600 },
  });
  if (res.status === 429) {
    throw new Error("SEC EDGAR is temporarily rate-limiting requests — please try again in a few seconds.");
  }
  if (!res.ok) throw new Error(`SEC EDGAR request failed (${res.status}): ${url}`);
  return res.json();
}

let tickerMapCache: Map<string, { cik: string; title: string }> | null = null;

/** Exported for scripts/ingest-sec-bulk.ts, which needs to cross-reference
 * every CIK in SEC's bulk companyfacts.zip against a live ticker (the zip
 * includes defunct/delisted filers with no real ticker to cache under). */
export async function tickerLookupMap(): Promise<Map<string, { cik: string; title: string }>> {
  if (tickerMapCache) return tickerMapCache;
  // This file rarely changes (SEC updates it incrementally), so — unlike
  // every other SEC call in this module — it uses Next.js's persistent
  // fetch cache instead of `no-store`. On Vercel, a bare module-level
  // variable only survives within one warm serverless instance; without
  // this, every autocomplete keystroke could cold-fetch this multi-MB
  // file from SEC on a fresh instance, making the dropdown feel broken.
  const res = await fetchWithRetry(TICKER_MAP_URL, {
    headers: { "User-Agent": userAgent(), "Accept-Encoding": "gzip, deflate" },
    next: { revalidate: 86400 },
  });
  if (!res.ok) throw new Error(`SEC EDGAR request failed (${res.status}): ${TICKER_MAP_URL}`);
  const data = (await res.json()) as Record<string, { ticker: string; cik_str: number; title?: string }>;
  const map = new Map<string, { cik: string; title: string }>();
  for (const row of Object.values(data)) {
    map.set(row.ticker.toUpperCase(), {
      cik: String(row.cik_str).padStart(10, "0"),
      title: row.title ?? "",
    });
  }
  tickerMapCache = map;
  return map;
}

/**
 * Ticker/company-name autocomplete for the search box — filters the same
 * cached ticker map `resolveCik` uses (SEC's full ~10k-filer list), ticker
 * prefix matches ranked above name substring matches. No per-keystroke
 * network cost beyond the first call (map is cached module-wide).
 */
export async function searchTickers(
  query: string,
  limit = 8
): Promise<{ ticker: string; name: string }[]> {
  const q = query.trim().toUpperCase();
  if (!q) return [];
  const map = await tickerLookupMap();
  const prefixMatches: { ticker: string; name: string }[] = [];
  const nameMatches: { ticker: string; name: string }[] = [];
  for (const [ticker, { title }] of map) {
    if (ticker.startsWith(q)) {
      prefixMatches.push({ ticker, name: title });
    } else if (title.toUpperCase().includes(q)) {
      nameMatches.push({ ticker, name: title });
    }
    if (prefixMatches.length >= limit) break;
  }
  return [...prefixMatches, ...nameMatches].slice(0, limit);
}

export async function resolveCik(
  identifier: string
): Promise<{ cik: string; matchedTicker: string; companyName: string } | null> {
  const mapping = await tickerLookupMap();
  const upper = identifier.toUpperCase();
  const candidates = [upper];
  if (upper.includes(".")) candidates.push(upper.replace(".", "-"));
  if (upper.includes("-")) candidates.push(upper.replace("-", "."));
  for (const candidate of [...new Set(candidates)]) {
    const hit = mapping.get(candidate);
    if (hit) return { cik: hit.cik, matchedTicker: candidate, companyName: hit.title };
  }
  return null;
}

/**
 * Dedupes a raw XBRL fact list down to one value per fiscal-year end,
 * keeping only full-year (10-K) data points and preferring the
 * most-recently-*filed* value when a period appears in multiple filings
 * (later filings reflect any restatement).
 */
function pickAnnualPoints(entries: XbrlFact[]): Map<string, number> {
  const best = new Map<string, { filed: string; val: number }>();
  for (const e of entries) {
    if (e.form !== "10-K" && e.form !== "10-K/A") continue;
    if (!e.end || e.val == null) continue;
    if (e.start) {
      const duration =
        (new Date(e.end).getTime() - new Date(e.start).getTime()) / 86_400_000;
      if (duration < MIN_ANNUAL_DAYS || duration > MAX_ANNUAL_DAYS) continue;
    }
    const filed = e.filed ?? "";
    const existing = best.get(e.end);
    if (!existing || filed > existing.filed) {
      best.set(e.end, { filed, val: e.val });
    }
  }
  const out = new Map<string, number>();
  for (const [end, { val }] of best) out.set(end, val);
  return out;
}

/**
 * Some filers' own XBRL submissions tag a count-type fact (e.g. diluted
 * shares) in millions instead of absolute units for a given fiscal year —
 * a real, confirmed SEC data-quality issue, not a parsing bug here (e.g.
 * McDonald's FY2023/2024 10-Ks tag diluted shares as the literal number
 * "741.3" instead of "741300000" — verified directly against SEC's raw
 * companyfacts JSON). No real public company's weighted-average diluted
 * share count is ever below 100,000, so a value under that threshold is
 * unambiguously a reported-in-millions error, not a real figure.
 */
function fixMillionsTaggingError(series: Map<string, number>): Map<string, number> {
  const fixed = new Map<string, number>();
  for (const [date, value] of series) {
    fixed.set(date, value > 0 && value < 100_000 ? value * 1_000_000 : value);
  }
  return fixed;
}

function pickConcept(
  factsGaap: Record<string, { units?: Record<string, XbrlFact[]> }>,
  tags: string[],
  unit: "USD" | "shares" = "USD"
): Map<string, number> {
  const combined = new Map<string, number>();
  for (const tag of tags) {
    const entry = factsGaap[tag];
    if (!entry) continue;
    const series = pickAnnualPoints(entry.units?.[unit] ?? []);
    for (const [periodEnd, value] of series) {
      if (!combined.has(periodEnd)) combined.set(periodEnd, value);
    }
  }
  return combined;
}

export type FiscalSeries = {
  fiscalYears: string[];
  revenue: (number | null)[];
  cogs: (number | null)[];
  grossProfit: (number | null)[];
  researchDevelopment: (number | null)[];
  sga: (number | null)[];
  ebit: (number | null)[];
  da: (number | null)[];
  capex: (number | null)[];
  operatingCashFlow: (number | null)[];
  investingCashFlow: (number | null)[];
  financingCashFlow: (number | null)[];
  shareBasedCompensation: (number | null)[];
  dividendsPaid: (number | null)[];
  shareRepurchases: (number | null)[];
  netChangeInCash: (number | null)[];
  taxExpense: (number | null)[];
  pretaxIncome: (number | null)[];
  netIncome: (number | null)[];
  interestExpense: (number | null)[];
  totalDebt: (number | null)[];
  ltDebt: (number | null)[];
  stDebt: (number | null)[];
  cash: (number | null)[];
  inventory: (number | null)[];
  accountsReceivable: (number | null)[];
  accountsPayable: (number | null)[];
  totalAssets: (number | null)[];
  totalLiabilities: (number | null)[];
  currentAssets: (number | null)[];
  currentLiabilities: (number | null)[];
  totalEquity: (number | null)[];
  dilutedShares: (number | null)[];
  minorityInterest: (number | null)[];
  preferredStock: (number | null)[];
};

export type CompanyFinancials = {
  companyName: string;
  cik: string;
  matchedTicker: string;
  series: FiscalSeries;
  allFacts: FullStatementRow[];
  warnings: string[];
};

export type FullStatementRow = {
  tag: string;
  label: string;
  kind: "instant" | "duration";
  bucket: "income" | "balance" | "cashflow";
  values: (number | null)[];
};

/** "AccountsPayableCurrent" -> "Accounts Payable Current" — XBRL tags are
 * PascalCase by convention; this is purely cosmetic, every value shown
 * next to it is still the raw, unedited number from that exact tag. */
function humanizeTag(tag: string): string {
  return tag
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .trim();
}

// XBRL's companyfacts API has no presentation/statement grouping — that
// only exists in each filer's own per-filing linkbase. This is a naming
// heuristic, not a lookup against anything authoritative: common cash-flow
// tag prefixes route to Cash Flow Statement, everything else duration-type
// (has a start+end, not just a point-in-time) routes to Income Statement,
// and point-in-time facts route to Balance Sheet. A tag landing in the
// "wrong" bucket doesn't make its number wrong — it's still the literal
// reported value.
const CASH_FLOW_TAG_PREFIXES = [
  "NetCashProvidedByUsedIn",
  "PaymentsOf",
  "PaymentsFor",
  "PaymentsTo",
  "ProceedsFrom",
  "IncreaseDecreaseIn",
  "DepreciationDepletionAndAmortization",
  "DepreciationAmortizationAndAccretion",
  "DepreciationAndAmortization",
  "ShareBasedCompensation",
  "CashCashEquivalentsRestrictedCash",
  "CashAndCashEquivalentsPeriod",
];

function bucketFor(tag: string, isDuration: boolean): "income" | "balance" | "cashflow" {
  if (!isDuration) return "balance";
  return CASH_FLOW_TAG_PREFIXES.some((p) => tag.startsWith(p)) ? "cashflow" : "income";
}

/** Every USD-denominated us-gaap concept this filer has ever tagged with
 * annual (10-K) data — not just the ~30 curated line items in
 * `CONCEPT_TAGS`. `excludeTags` drops anything already shown under a
 * curated label above, so the same number never appears twice under two
 * different names. Share-count/per-share facts are out of scope here
 * (mixing them into a $-denominated table would be actively confusing,
 * not "more complete") — those stay covered by the curated share fields. */
function extractAllAnnualFacts(
  gaap: Record<string, { units?: Record<string, XbrlFact[]> }>,
  fiscalYears: string[],
  excludeTags: Set<string>
): FullStatementRow[] {
  const fySet = new Set(fiscalYears);
  const rows: FullStatementRow[] = [];
  for (const [tag, entry] of Object.entries(gaap)) {
    if (excludeTags.has(tag)) continue;
    const facts = entry.units?.USD;
    if (!facts || facts.length === 0) continue;

    const annual = pickAnnualPoints(facts);
    if (annual.size === 0) continue;

    const values = fiscalYears.map((fy) => annual.get(fy) ?? null);
    if (values.every((v) => v == null)) continue;

    const isDuration = facts.some((f) => f.start != null && f.end != null && fySet.has(f.end));
    rows.push({ tag, label: humanizeTag(tag), kind: isDuration ? "duration" : "instant", bucket: bucketFor(tag, isDuration), values });
  }
  // No presentation-linkbase order to sort by, so: most complete history
  // first, so well-populated line items surface above one-off/sparse tags.
  rows.sort((a, b) => b.values.filter((v) => v != null).length - a.values.filter((v) => v != null).length);
  return rows;
}

export type GaapFacts = Record<string, { units?: Record<string, XbrlFact[]> }>;

/** Pure — no network calls. Shared by the live per-ticker path below and
 * by `scripts/ingest-sec-bulk.ts`, which reads each company's raw
 * companyfacts JSON straight out of SEC's bulk `companyfacts.zip`
 * instead of one live HTTP request per ticker. */
function buildFinancialsFromGaap(
  gaap: GaapFacts,
  companyName: string,
  cik: string,
  matchedTicker: string,
  years: number,
  includeAllFacts: boolean
): CompanyFinancials {
  const concept: Record<string, Map<string, number>> = {};
  for (const [name, tags] of Object.entries(CONCEPT_TAGS)) {
    concept[name] = pickConcept(gaap, tags);
  }
  const dilutedShares = fixMillionsTaggingError(pickConcept(gaap, SHARE_TAGS, "shares"));

  const revenueSeries = concept.revenue;
  if (revenueSeries.size === 0) {
    throw new Error(`SEC EDGAR has no revenue data for "${matchedTicker}".`);
  }
  const fiscalYears = [...revenueSeries.keys()].sort().slice(-years);

  const warnings: string[] = [];
  if (fiscalYears.length < years) {
    warnings.push(
      `Only ${fiscalYears.length} fiscal years of history available (requested ${years}) — ` +
        "likely a recent listing or short XBRL tagging history."
    );
  }

  const allFacts: FullStatementRow[] = includeAllFacts
    ? extractAllAnnualFacts(gaap, fiscalYears, new Set([...Object.values(CONCEPT_TAGS).flat(), ...SHARE_TAGS]))
    : [];

  const get = (map: Map<string, number>, fy: string) => map.get(fy) ?? null;
  const series: FiscalSeries = {
    fiscalYears,
    revenue: fiscalYears.map((fy) => get(concept.revenue, fy)),
    cogs: fiscalYears.map((fy) => get(concept.cogs, fy)),
    grossProfit: fiscalYears.map((fy) => get(concept.grossProfit, fy)),
    researchDevelopment: fiscalYears.map((fy) => get(concept.researchDevelopment, fy)),
    sga: fiscalYears.map((fy) => get(concept.sga, fy)),
    ebit: fiscalYears.map((fy) => get(concept.ebit, fy)),
    da: fiscalYears.map((fy) => get(concept.da, fy)),
    capex: fiscalYears.map((fy) => {
      const v = get(concept.capex, fy);
      return v == null ? null : -Math.abs(v);
    }),
    operatingCashFlow: fiscalYears.map((fy) => get(concept.operatingCashFlow, fy)),
    investingCashFlow: fiscalYears.map((fy) => get(concept.investingCashFlow, fy)),
    financingCashFlow: fiscalYears.map((fy) => get(concept.financingCashFlow, fy)),
    shareBasedCompensation: fiscalYears.map((fy) => get(concept.shareBasedCompensation, fy)),
    dividendsPaid: fiscalYears.map((fy) => {
      const v = get(concept.dividendsPaid, fy);
      return v == null ? null : -Math.abs(v);
    }),
    shareRepurchases: fiscalYears.map((fy) => {
      const v = get(concept.shareRepurchases, fy);
      return v == null ? null : -Math.abs(v);
    }),
    netChangeInCash: fiscalYears.map((fy) => get(concept.netChangeInCash, fy)),
    taxExpense: fiscalYears.map((fy) => get(concept.taxExpense, fy)),
    pretaxIncome: fiscalYears.map((fy) => get(concept.pretaxIncome, fy)),
    netIncome: fiscalYears.map((fy) => get(concept.netIncome, fy)),
    interestExpense: fiscalYears.map((fy) => get(concept.interestExpense, fy)),
    totalDebt: fiscalYears.map((fy) => {
      const lt = get(concept.ltDebtNoncurrent, fy);
      const st = get(concept.ltDebtCurrent, fy);
      return lt == null && st == null ? null : (lt ?? 0) + (st ?? 0);
    }),
    ltDebt: fiscalYears.map((fy) => get(concept.ltDebtNoncurrent, fy)),
    stDebt: fiscalYears.map((fy) => get(concept.ltDebtCurrent, fy)),
    cash: fiscalYears.map((fy) => get(concept.cashAndStInvestments, fy)),
    inventory: fiscalYears.map((fy) => get(concept.inventory, fy)),
    accountsReceivable: fiscalYears.map((fy) => get(concept.accountsReceivable, fy)),
    accountsPayable: fiscalYears.map((fy) => get(concept.accountsPayable, fy)),
    totalAssets: fiscalYears.map((fy) => get(concept.totalAssets, fy)),
    totalLiabilities: fiscalYears.map((fy) => get(concept.totalLiabilities, fy)),
    currentAssets: fiscalYears.map((fy) => get(concept.currentAssets, fy)),
    currentLiabilities: fiscalYears.map((fy) => get(concept.currentLiabilities, fy)),
    totalEquity: fiscalYears.map((fy) => get(concept.totalEquity, fy)),
    dilutedShares: fiscalYears.map((fy) => get(dilutedShares, fy)),
    minorityInterest: fiscalYears.map((fy) => {
      const gmi = get(concept.totalEquityGmi, fy);
      const equity = get(concept.totalEquity, fy);
      return gmi == null || equity == null ? null : gmi - equity;
    }),
    preferredStock: fiscalYears.map((fy) => get(concept.preferredStock, fy)),
  };

  return { companyName: companyName || matchedTicker, cik, matchedTicker, series, allFacts, warnings };
}

// ---------------------------------------------------------------------------
// Pre-ingested financials cache (Vercel Blob)
// ---------------------------------------------------------------------------
//
// Annual (10-K) figures only change when a company files a new 10-K —
// once a year per company, never intraday — so there's no need to hit
// SEC's per-ticker companyfacts endpoint on every request. A manually-run
// script (scripts/ingest-sec-bulk.ts) downloads SEC's own daily bulk
// companyfacts.zip a few times a year and writes one compact, already-
// parsed JSON file per ticker here; normal page traffic just reads that.
// A ticker missing from the cache (newly listed since the last ingest
// run, or the store not yet populated) transparently falls back to the
// live per-ticker fetch below — this is a pure performance layer, never
// a correctness requirement.
//
// Public Blob access (not private): the cached content is exactly SEC's
// own public-record company filings, nothing sensitive — and reading a
// private blob by bearer token (outside a live Vercel OIDC context) was
// confirmed to 403 the Blob API regardless of token/storeId combination
// tried, so public access is both the simpler and the correct choice
// here, not a security tradeoff.

const FINANCIALS_BLOB_PREFIX = "financials/";

async function getCachedFinancials(ticker: string): Promise<CompanyFinancials | null> {
  if (!process.env.BLOB_READ_WRITE_TOKEN) return null;
  try {
    const { get } = await import("@vercel/blob");
    const result = await get(`${FINANCIALS_BLOB_PREFIX}${ticker}.json`, { access: "public" });
    if (!result || result.statusCode !== 200) return null;
    const text = await new Response(result.stream).text();
    return JSON.parse(text) as CompanyFinancials;
  } catch {
    return null;
  }
}

/** Used only by scripts/ingest-sec-bulk.ts — not called from any request
 * path. Always written with the full fetchable history and every
 * line item (`allFacts`); `sliceCompanyFinancials` below trims that down
 * per-request to whatever the caller actually asked for. */
export async function putCachedFinancials(ticker: string, data: CompanyFinancials): Promise<void> {
  const { put } = await import("@vercel/blob");
  await put(`${FINANCIALS_BLOB_PREFIX}${ticker}.json`, JSON.stringify(data), {
    access: "public",
    contentType: "application/json",
    addRandomSuffix: false,
    allowOverwrite: true,
  });
}

function sliceCompanyFinancials(data: CompanyFinancials, years: number, includeAllFacts: boolean): CompanyFinancials {
  const fullYears = data.series.fiscalYears;
  const fiscalYears = fullYears.slice(-years);
  const dropped = fullYears.length - fiscalYears.length;
  const sliceAligned = <T,>(arr: T[]): T[] => (dropped > 0 ? arr.slice(dropped) : arr);

  const series = Object.fromEntries(
    Object.entries(data.series).map(([key, values]) => [key, key === "fiscalYears" ? fiscalYears : sliceAligned(values as unknown[])])
  ) as unknown as FiscalSeries;

  const allFacts = includeAllFacts
    ? data.allFacts.map((f) => ({ ...f, values: sliceAligned(f.values) }))
    : [];

  const warnings =
    fullYears.length < years
      ? [`Only ${fullYears.length} fiscal years of history available (requested ${years}) — likely a recent listing or short XBRL tagging history.`]
      : [];

  return { ...data, series, allFacts, warnings };
}

export async function fetchCompanyFinancials(
  identifier: string,
  years = 10,
  // Scanning every us-gaap tag for a full statement dump is only needed
  // by the main per-company page — the comps/sector-multiples/benchmark
  // routes fan out to dozens of tickers just for a couple of curated
  // multiples and never read `allFacts`, so they skip this entirely.
  includeAllFacts = false
): Promise<CompanyFinancials> {
  const resolved = await resolveCik(identifier.trim());
  if (!resolved) throw new Error(`SEC EDGAR has no CIK mapping for ticker "${identifier}".`);
  const { cik, matchedTicker, companyName } = resolved;

  const cached = await getCachedFinancials(matchedTicker);
  if (cached) return sliceCompanyFinancials(cached, years, includeAllFacts);

  const facts = (await getJson(`${COMPANY_FACTS_URL}${cik}.json`)) as {
    facts?: { "us-gaap"?: GaapFacts };
  };
  const gaap = facts.facts?.["us-gaap"];
  if (!gaap) {
    throw new Error(
      `SEC EDGAR returned no us-gaap XBRL data for "${identifier}" — likely a foreign private ` +
        "issuer (20-F/40-F) rather than a US domestic filer, which this tool doesn't support."
    );
  }
  return buildFinancialsFromGaap(gaap, companyName, cik, matchedTicker, years, includeAllFacts);
}

/** Entry point for scripts/ingest-sec-bulk.ts — builds the same
 * `CompanyFinancials` shape as the live path, from a raw companyfacts
 * JSON object already in memory (one entry out of SEC's bulk zip),
 * no HTTP request. Always computes `allFacts` (the bulk job isn't
 * latency-sensitive) and the full available history — callers of the
 * cache slice it down per-request via `sliceCompanyFinancials` above. */
export function buildFinancialsFromRawCompanyFacts(
  raw: unknown,
  companyName: string,
  cik: string,
  matchedTicker: string
): CompanyFinancials | null {
  const gaap = (raw as { facts?: { "us-gaap"?: GaapFacts } } | null)?.facts?.["us-gaap"];
  if (!gaap) return null;
  try {
    return buildFinancialsFromGaap(gaap, companyName, cik, matchedTicker, 10, true);
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Industry classification (SIC) + same-industry ticker suggestions
// ---------------------------------------------------------------------------

const SUBMISSIONS_URL = "https://data.sec.gov/submissions/CIK";
const BROWSE_EDGAR_URL = "https://www.sec.gov/cgi-bin/browse-edgar";

export type CompanyProfile = { sic: string | null; sicDescription: string | null };

/** SIC code + description come from SEC's own `submissions` API — the same
 * classification EDGAR itself files companies under, so "same industry"
 * suggestions elsewhere reuse this rather than a third-party taxonomy. */
export async function fetchCompanyProfile(cik: string): Promise<CompanyProfile> {
  try {
    const data = (await getJson(`${SUBMISSIONS_URL}${cik}.json`)) as {
      sic?: string;
      sicDescription?: string;
    };
    return { sic: data.sic ?? null, sicDescription: data.sicDescription ?? null };
  } catch {
    return { sic: null, sicDescription: null };
  }
}

let reverseTickerMapCache: Map<string, string> | null = null;

async function reverseTickerMap(): Promise<Map<string, string>> {
  if (reverseTickerMapCache) return reverseTickerMapCache;
  const forward = await tickerLookupMap();
  const reverse = new Map<string, string>();
  for (const [ticker, { cik }] of forward) {
    if (!reverse.has(cik)) reverse.set(cik, ticker); // first (shortest-sorted) ticker wins
  }
  reverseTickerMapCache = reverse;
  return reverse;
}

/**
 * Other currently-tradable tickers SEC files under the same SIC code —
 * for the Comps tab's "suggested comparables" list. SEC's browse-edgar
 * listing includes many defunct/delisted filers with no live ticker;
 * those are silently dropped by the CIK->ticker cross-reference rather
 * than shown as broken suggestions.
 *
 * SEC returns this list **alphabetically by company name**, one page of
 * `count` at a time — not by size or relevance. A SIC code with more than
 * one page of filers (most real ones do) means page 1 alone skews toward
 * whatever happens to sort early ("2DOTRADE INC", "800 Degrees Go, ..."),
 * systematically missing well-known names that sort later (e.g. "YUM
 * BRANDS" or "STARBUCKS" under SIC 5812 only show up a few pages in).
 * Fetching several pages in parallel (via `start=`) fixes that bias
 * cheaply — it's a few more lightweight atom-feed requests, not one per
 * candidate company.
 */
export async function fetchSameIndustryTickers(
  sic: string,
  excludeTicker: string,
  limit = 8
): Promise<string[]> {
  const PAGE_SIZE = 100;
  const pageCount = Math.min(6, Math.ceil(limit / PAGE_SIZE) + 2);

  try {
    const pages = await Promise.all(
      Array.from({ length: pageCount }, (_, p) => {
        const url = `${BROWSE_EDGAR_URL}?action=getcompany&SIC=${encodeURIComponent(sic)}&type=10-K&dateb=&owner=include&count=${PAGE_SIZE}&start=${p * PAGE_SIZE}&output=atom`;
        return fetchWithRetry(url, { headers: { "User-Agent": userAgent() }, next: { revalidate: 86400 } })
          .then((res) => (res.ok ? res.text() : ""))
          .catch(() => "");
      })
    );
    const ciks = pages.flatMap((xml) => [...xml.matchAll(/<cik>(\d+)<\/cik>/g)].map((m) => m[1].padStart(10, "0")));

    const reverse = await reverseTickerMap();
    const exclude = excludeTicker.toUpperCase();
    const tickers: string[] = [];
    for (const cik of ciks) {
      const ticker = reverse.get(cik);
      if (ticker && ticker !== exclude && !tickers.includes(ticker)) {
        tickers.push(ticker);
        if (tickers.length >= limit) break;
      }
    }
    return tickers;
  } catch {
    return [];
  }
}
