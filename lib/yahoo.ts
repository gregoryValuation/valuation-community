// Same public endpoint yfinance itself calls under the hood — no API key,
// but unofficial, so treat failures as "couldn't verify" / "no data"
// rather than crash. Covers both US (AAPL) and AU (BHP.AX) tickers.

const BASE = "https://query1.finance.yahoo.com/v8/finance/chart";

export async function lookupSymbol(ticker: string): Promise<string | null> {
  try {
    const res = await fetch(`${BASE}/${encodeURIComponent(ticker)}`, {
      headers: { "User-Agent": "Mozilla/5.0" },
      next: { revalidate: 3600 },
    });
    if (!res.ok) return null;
    const data = await res.json();
    const symbol = data?.chart?.result?.[0]?.meta?.symbol;
    return typeof symbol === "string" ? symbol : null;
  } catch {
    return null;
  }
}

/**
 * The exact listing/first-trade date for a symbol, straight from the chart
 * endpoint's `meta` block (no need to fetch the whole price series) — used
 * to tell a user upfront "this ticker wasn't listed yet on your chosen
 * date" instead of silently clipping the backtest's start date.
 */
export async function getFirstTradeDate(symbol: string): Promise<string | null> {
  try {
    const res = await fetch(`${BASE}/${encodeURIComponent(symbol)}?range=1d&interval=1d`, {
      headers: { "User-Agent": "Mozilla/5.0" },
      // A listing date is a fixed historical fact once set — long TTL.
      next: { revalidate: 604800 },
    });
    if (!res.ok) return null;
    const data = await res.json();
    const firstTradeDate = data?.chart?.result?.[0]?.meta?.firstTradeDate;
    return typeof firstTradeDate === "number"
      ? new Date(firstTradeDate * 1000).toISOString().slice(0, 10)
      : null;
  } catch {
    return null;
  }
}

export type ChangePercent = { symbol: string; price: number | null; changePercent: number | null };

/**
 * Last session's price change % via the chart endpoint's `meta` block —
 * `regularMarketChangePercent` reflects the latest completed session even
 * when the market is currently closed (it's "change vs. previous close",
 * not "change since this instant"), so it's correct to show as-is either
 * way. Used for the homepage ticker strip.
 */
export async function getChangePercent(symbol: string): Promise<ChangePercent> {
  const empty: ChangePercent = { symbol, price: null, changePercent: null };
  try {
    const res = await fetch(`${BASE}/${encodeURIComponent(symbol)}?range=1d&interval=1d`, {
      headers: { "User-Agent": "Mozilla/5.0" },
      next: { revalidate: 300 },
    });
    if (!res.ok) return empty;
    const data = await res.json();
    const meta = data?.chart?.result?.[0]?.meta;
    const changePercent = meta?.regularMarketChangePercent;
    const price = meta?.regularMarketPrice;
    return {
      symbol,
      price: typeof price === "number" ? price : null,
      changePercent: typeof changePercent === "number" ? changePercent : null,
    };
  } catch {
    return empty;
  }
}

export type PricePoint = { date: string; close: number };

/**
 * Daily split/dividend-adjusted close from `startDate` (YYYY-MM-DD) to
 * today. Uses `adjclose` (not raw `close`) so a stock split or dividend
 * doesn't look like a price crash/jump in the backtest.
 */
export async function getDailyAdjustedClose(
  symbol: string,
  startDate: string
): Promise<PricePoint[] | null> {
  try {
    const period1 = Math.floor(new Date(startDate + "T00:00:00Z").getTime() / 1000);
    // Rounded to the hour (not `Date.now()` as-is) so repeated calls within
    // the same hour produce the identical URL Next's fetch cache keys on —
    // an exact-timestamp `period2` would make every call a guaranteed miss.
    const period2 = Math.floor(Date.now() / 3_600_000) * 3600;
    const res = await fetch(
      `${BASE}/${encodeURIComponent(symbol)}?period1=${period1}&period2=${period2}&interval=1d&events=div,splits`,
      { headers: { "User-Agent": "Mozilla/5.0" }, next: { revalidate: 3600 } }
    );
    if (!res.ok) return null;
    const data = await res.json();
    const result = data?.chart?.result?.[0];
    const timestamps: number[] | undefined = result?.timestamp;
    const adjclose: (number | null)[] | undefined =
      result?.indicators?.adjclose?.[0]?.adjclose;
    if (!timestamps || !adjclose) return null;

    const points: PricePoint[] = [];
    for (let i = 0; i < timestamps.length; i++) {
      const price = adjclose[i];
      if (price == null) continue;
      points.push({
        date: new Date(timestamps[i] * 1000).toISOString().slice(0, 10),
        close: price,
      });
    }
    return points.length > 0 ? points : null;
  } catch {
    return null;
  }
}

/**
 * Fetches one daily adjusted-close series (from the earliest requested
 * date to today) and resolves the latest close on/before each requested
 * date — one network call instead of one per fiscal year-end. Used to
 * look up the stock price at each historical fiscal year-end for trailing
 * P/E, P/B, EV/EBITDA etc. Returns `null` for a date with no price on/
 * before it (e.g. before the stock was listed).
 */
export async function getPriceSeriesForDates(
  symbol: string,
  dates: string[]
): Promise<(number | null)[]> {
  if (dates.length === 0) return [];
  const earliest = [...dates].sort()[0];
  const points = await getDailyAdjustedClose(symbol, earliest);
  if (!points) return dates.map(() => null);

  const sorted = [...points].sort((a, b) => (a.date < b.date ? -1 : 1));
  let cursor = -1;
  return [...dates]
    .map((date, i) => ({ date, i }))
    .sort((a, b) => (a.date < b.date ? -1 : 1))
    .reduce<(number | null)[]>((acc, { date, i }) => {
      while (cursor + 1 < sorted.length && sorted[cursor + 1].date <= date) cursor++;
      acc[i] = cursor >= 0 ? sorted[cursor].close : null;
      return acc;
    }, new Array(dates.length).fill(null));
}

/**
 * Beta via the textbook definition — covariance of daily returns with the
 * S&P 500's over the trailing ~2 years, divided by the market's variance —
 * computed from the same adjusted-close series already used elsewhere in
 * this file. Real, not fabricated: Yahoo's own beta field now sits behind
 * an auth crumb the chart endpoint doesn't need (see `getQuoteSummary`).
 */
export async function getBeta(symbol: string): Promise<number | null> {
  const start = new Date();
  start.setFullYear(start.getFullYear() - 2);
  const startDate = start.toISOString().slice(0, 10);

  const [stock, market] = await Promise.all([
    getDailyAdjustedClose(symbol, startDate),
    getDailyAdjustedClose("^GSPC", startDate),
  ]);
  if (!stock || !market || stock.length < 30 || market.length < 30) return null;

  const marketByDate = new Map(market.map((p) => [p.date, p.close]));
  const pairs: { s: number; m: number }[] = [];
  for (let i = 1; i < stock.length; i++) {
    const prevM = marketByDate.get(stock[i - 1].date);
    const curM = marketByDate.get(stock[i].date);
    if (prevM == null || curM == null || prevM === 0 || stock[i - 1].close === 0) continue;
    pairs.push({
      s: stock[i].close / stock[i - 1].close - 1,
      m: curM / prevM - 1,
    });
  }
  if (pairs.length < 30) return null;

  const meanS = pairs.reduce((sum, p) => sum + p.s, 0) / pairs.length;
  const meanM = pairs.reduce((sum, p) => sum + p.m, 0) / pairs.length;
  let covariance = 0;
  let varianceM = 0;
  for (const p of pairs) {
    covariance += (p.s - meanS) * (p.m - meanM);
    varianceM += (p.m - meanM) ** 2;
  }
  if (varianceM === 0) return null;
  return covariance / varianceM;
}

/**
 * Current price via the chart endpoint's `meta` block — more reliable than
 * `quoteSummary` (which Yahoo has increasingly gated behind a crumb/cookie),
 * same endpoint `lookupSymbol` already calls successfully.
 */
export async function getRegularMarketPrice(symbol: string): Promise<number | null> {
  try {
    const res = await fetch(`${BASE}/${encodeURIComponent(symbol)}`, {
      headers: { "User-Agent": "Mozilla/5.0" },
      next: { revalidate: 300 },
    });
    if (!res.ok) return null;
    const data = await res.json();
    const price = data?.chart?.result?.[0]?.meta?.regularMarketPrice;
    return typeof price === "number" ? price : null;
  } catch {
    return null;
  }
}

export type QuoteSummary = {
  price: number | null;
  beta: number | null;
  sharesOutstanding: number | null;
  trailingEvToEbitda: number | null;
};

/**
 * Unofficial `quoteSummary` endpoint (what `yfinance`'s `.info` wraps under
 * the hood) — price/beta/shares/trailing EV-EBITDA for the DCF feature's
 * default assumptions. More fragile than the chart endpoint (Yahoo has
 * tightened some of these over time), so every field degrades to `null`
 * independently rather than failing the whole request — callers fall back
 * to a reasonable default and flag it as missing, same as the auto_dcf
 * skill's own resilience pattern.
 */
export async function getQuoteSummary(symbol: string): Promise<QuoteSummary> {
  const empty: QuoteSummary = {
    price: null,
    beta: null,
    sharesOutstanding: null,
    trailingEvToEbitda: null,
  };
  try {
    const res = await fetch(
      `https://query1.finance.yahoo.com/v10/finance/quoteSummary/${encodeURIComponent(symbol)}?modules=price,defaultKeyStatistics`,
      { headers: { "User-Agent": "Mozilla/5.0" }, next: { revalidate: 3600 } }
    );
    if (!res.ok) return empty;
    const data = await res.json();
    const result = data?.quoteSummary?.result?.[0];
    if (!result) return empty;
    const price = result.price;
    const stats = result.defaultKeyStatistics;
    return {
      price: price?.regularMarketPrice?.raw ?? null,
      beta: stats?.beta?.raw ?? null,
      sharesOutstanding: stats?.sharesOutstanding?.raw ?? null,
      trailingEvToEbitda: stats?.enterpriseToEbitda?.raw ?? null,
    };
  } catch {
    return empty;
  }
}

/**
 * Latest 10-Year Treasury yield via the ^TNX index ticker, as a decimal
 * (e.g. 0.042 for 4.2%) — used only to seed a default WACC the user can
 * freely override, so approximate is fine.
 */
export async function getRiskFreeRate(): Promise<number | null> {
  const start = new Date();
  start.setDate(start.getDate() - 14);
  const points = await getDailyAdjustedClose("^TNX", start.toISOString().slice(0, 10));
  if (!points || points.length === 0) return null;
  return points[points.length - 1].close / 100;
}
