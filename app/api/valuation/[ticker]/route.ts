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

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ ticker: string }> }
) {
  const { ticker } = await params;

  let financials;
  try {
    financials = await fetchCompanyFinancials(ticker, 10);
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "SEC EDGAR lookup failed." },
      { status: 400 }
    );
  }

  const { series, companyName, matchedTicker, cik, warnings } = financials;
  if (series.fiscalYears.length === 0) {
    return NextResponse.json({ error: "No usable financial history found." }, { status: 400 });
  }

  const [pricesAtFiscalYearEnd, currentPrice, secProfile, nasdaqProfile, priceHistory, beta] =
    await Promise.all([
      getPriceSeriesForDates(matchedTicker, series.fiscalYears),
      getRegularMarketPrice(matchedTicker),
      fetchCompanyProfile(cik),
      getNasdaqProfile(matchedTicker),
      getDailyAdjustedClose(matchedTicker, twoYearsAgo()),
      getBeta(matchedTicker),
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
  const description = (await getCompanySummary(companyName)) ?? nasdaqProfile.description;
  const sector = nasdaqProfile.sector;
  const industry = nasdaqProfile.industry ?? secProfile.sicDescription;

  const sameIndustryTickers = secProfile.sic
    ? await fetchSameIndustryTickers(secProfile.sic, matchedTicker)
    : [];

  const ratios = computeHistoricalRatios(series);
  const costWaterfall = computeCostWaterfall(series);
  const historicalMultiples = computeHistoricalMultiples(series, pricesAtFiscalYearEnd);
  const returnsAndLeverage = computeReturnsAndLeverage(series);

  return NextResponse.json({
    ticker: matchedTicker,
    companyName,
    description,
    sector,
    industry,
    sameIndustryTickers,
    warnings,
    series,
    ratios,
    costWaterfall,
    historicalMultiples,
    returnsAndLeverage,
    currentPrice,
    beta,
    priceHistory: priceHistory ?? [],
  });
}
