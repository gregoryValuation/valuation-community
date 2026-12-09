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

async function getJson(url: string): Promise<unknown> {
  const res = await fetch(url, {
    headers: { "User-Agent": userAgent(), "Accept-Encoding": "gzip, deflate" },
    // companyfacts/submissions only change on a new filing (quarterly at
    // most) — Next's persistent Data Cache (not just this instance's
    // memory) means a popular ticker doesn't refetch this multi-MB
    // payload from SEC on every cold serverless instance.
    next: { revalidate: 21600 },
  });
  if (!res.ok) throw new Error(`SEC EDGAR request failed (${res.status}): ${url}`);
  return res.json();
}

let tickerMapCache: Map<string, { cik: string; title: string }> | null = null;

async function tickerLookupMap(): Promise<Map<string, { cik: string; title: string }>> {
  if (tickerMapCache) return tickerMapCache;
  // This file rarely changes (SEC updates it incrementally), so — unlike
  // every other SEC call in this module — it uses Next.js's persistent
  // fetch cache instead of `no-store`. On Vercel, a bare module-level
  // variable only survives within one warm serverless instance; without
  // this, every autocomplete keystroke could cold-fetch this multi-MB
  // file from SEC on a fresh instance, making the dropdown feel broken.
  const res = await fetch(TICKER_MAP_URL, {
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
  warnings: string[];
};

export async function fetchCompanyFinancials(
  identifier: string,
  years = 10
): Promise<CompanyFinancials> {
  const resolved = await resolveCik(identifier.trim());
  if (!resolved) throw new Error(`SEC EDGAR has no CIK mapping for ticker "${identifier}".`);
  const { cik, matchedTicker, companyName } = resolved;

  const facts = (await getJson(`${COMPANY_FACTS_URL}${cik}.json`)) as {
    facts?: { "us-gaap"?: Record<string, { units?: Record<string, XbrlFact[]> }> };
  };
  const gaap = facts.facts?.["us-gaap"];
  if (!gaap) {
    throw new Error(
      `SEC EDGAR returned no us-gaap XBRL data for "${identifier}" — likely a foreign private ` +
        "issuer (20-F/40-F) rather than a US domestic filer, which this tool doesn't support."
    );
  }

  const concept: Record<string, Map<string, number>> = {};
  for (const [name, tags] of Object.entries(CONCEPT_TAGS)) {
    concept[name] = pickConcept(gaap, tags);
  }
  const dilutedShares = fixMillionsTaggingError(pickConcept(gaap, SHARE_TAGS, "shares"));

  const revenueSeries = concept.revenue;
  if (revenueSeries.size === 0) {
    throw new Error(`SEC EDGAR has no revenue data for "${identifier}".`);
  }
  const fiscalYears = [...revenueSeries.keys()].sort().slice(-years);

  const warnings: string[] = [];
  if (fiscalYears.length < years) {
    warnings.push(
      `Only ${fiscalYears.length} fiscal years of history available (requested ${years}) — ` +
        "likely a recent listing or short XBRL tagging history."
    );
  }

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

  return { companyName: companyName || matchedTicker, cik, matchedTicker, series, warnings };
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
        return fetch(url, { headers: { "User-Agent": userAgent() }, next: { revalidate: 86400 } })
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
