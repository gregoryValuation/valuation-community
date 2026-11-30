import { NextResponse } from "next/server";
import { fetchCompanyFinancials, fetchCompanyProfile, fetchSameIndustryTickers } from "@/lib/sec-edgar";
import { getPriceSeriesForDates, getRegularMarketPrice } from "@/lib/yahoo";
import { getCompanySummary } from "@/lib/wikipedia";
import { getSicDivision } from "@/lib/sic-sector";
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

  const [pricesAtFiscalYearEnd, currentPrice, profile, description] = await Promise.all([
    getPriceSeriesForDates(matchedTicker, series.fiscalYears),
    getRegularMarketPrice(matchedTicker),
    fetchCompanyProfile(cik),
    getCompanySummary(companyName),
  ]);

  const sameIndustryTickers = profile.sic
    ? await fetchSameIndustryTickers(profile.sic, matchedTicker)
    : [];

  const ratios = computeHistoricalRatios(series);
  const costWaterfall = computeCostWaterfall(series);
  const historicalMultiples = computeHistoricalMultiples(series, pricesAtFiscalYearEnd);
  const returnsAndLeverage = computeReturnsAndLeverage(series);

  return NextResponse.json({
    ticker: matchedTicker,
    companyName,
    description,
    sector: getSicDivision(profile.sic),
    industry: profile.sicDescription,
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
