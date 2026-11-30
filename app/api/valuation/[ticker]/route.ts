import { NextResponse } from "next/server";
import { fetchCompanyFinancials } from "@/lib/sec-edgar";
import { getPriceSeriesForDates, getRegularMarketPrice } from "@/lib/yahoo";
import { computeHistoricalRatios } from "@/lib/dcf";
import {
  computeCostStructure,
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

  const { series, companyName, matchedTicker, warnings } = financials;
  if (series.fiscalYears.length === 0) {
    return NextResponse.json({ error: "No usable financial history found." }, { status: 400 });
  }

  const [pricesAtFiscalYearEnd, currentPrice] = await Promise.all([
    getPriceSeriesForDates(matchedTicker, series.fiscalYears),
    getRegularMarketPrice(matchedTicker),
  ]);

  const ratios = computeHistoricalRatios(series);
  const costStructure = computeCostStructure(series);
  const historicalMultiples = computeHistoricalMultiples(series, pricesAtFiscalYearEnd);
  const returnsAndLeverage = computeReturnsAndLeverage(series);

  return NextResponse.json({
    ticker: matchedTicker,
    companyName,
    warnings,
    series,
    ratios,
    costStructure,
    historicalMultiples,
    returnsAndLeverage,
    currentPrice,
  });
}
