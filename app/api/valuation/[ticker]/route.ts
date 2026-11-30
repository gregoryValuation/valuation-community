import { NextResponse } from "next/server";
import { fetchCompanyFinancials, fetchCompanyProfile, fetchSameIndustryTickers } from "@/lib/sec-edgar";
import { getPriceSeriesForDates, getRegularMarketPrice } from "@/lib/yahoo";
import { getNasdaqProfile } from "@/lib/nasdaq";
import { getCompanySummary } from "@/lib/wikipedia";
import { computeHistoricalRatios } from "@/lib/dcf";
import {
  computeCostWaterfall,
  computeHistoricalMultiples,
  computeReturnsAndLeverage,
} from "@/lib/valuation-multiples";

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

  const [pricesAtFiscalYearEnd, currentPrice, secProfile, nasdaqProfile] = await Promise.all([
    getPriceSeriesForDates(matchedTicker, series.fiscalYears),
    getRegularMarketPrice(matchedTicker),
    fetchCompanyProfile(cik),
    getNasdaqProfile(matchedTicker),
  ]);

  // NASDAQ gives a GICS-equivalent Sector/Industry pair and a company
  // description — meaningfully finer than SEC's SIC Division grouping, so
  // it's the primary source; SEC's SIC description and a Wikipedia
  // summary are the fallback when NASDAQ doesn't cover a ticker.
  const description = nasdaqProfile.description ?? (await getCompanySummary(companyName));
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
  });
}
