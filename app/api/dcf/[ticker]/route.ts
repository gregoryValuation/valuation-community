import { NextResponse } from "next/server";
import { fetchCompanyFinancials } from "@/lib/sec-edgar";
import { getQuoteSummary, getRiskFreeRate, getRegularMarketPrice } from "@/lib/yahoo";
import { capm, wacc, computeHistoricalRatios, safeAvg } from "@/lib/dcf";

const DEFAULT_ERP = 0.045;
const DEFAULT_TAX_RATE = 0.24;
const DEFAULT_TERMINAL_GROWTH = 0.025;
const DEFAULT_EXIT_MULTIPLE = 12.0;

function clamp(v: number, min: number, max: number) {
  return Math.min(Math.max(v, min), max);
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

  const { series, companyName, matchedTicker, warnings } = financials;
  const historicalRatios = computeHistoricalRatios(series);
  const lastIdx = series.fiscalYears.length - 1;
  if (lastIdx < 0) {
    return NextResponse.json({ error: "No usable financial history found." }, { status: 400 });
  }

  const [quote, riskFreeRateFetched, priceFetched] = await Promise.all([
    getQuoteSummary(matchedTicker),
    getRiskFreeRate(),
    getRegularMarketPrice(matchedTicker),
  ]);

  const price = priceFetched ?? quote.price;
  const beta = quote.beta ?? 1.0;
  const rf = riskFreeRateFetched ?? 0.04;
  const erp = DEFAULT_ERP;
  const ke = capm(rf, beta, erp);

  const totalDebt = series.totalDebt[lastIdx] ?? 0;
  const interestExpense = series.interestExpense[lastIdx] ?? null;
  let kdPretax =
    interestExpense && totalDebt ? Math.abs(interestExpense) / totalDebt : 0.05;
  kdPretax = clamp(kdPretax, 0.02, 0.15);

  let taxRate = safeAvg(historicalRatios.effectiveTaxRatePct, 3);
  if (taxRate == null || taxRate < 0.05 || taxRate > 0.4) taxRate = DEFAULT_TAX_RATE;

  const dilutedSharesFromSec = series.dilutedShares[lastIdx];
  const sharesOutstanding = quote.sharesOutstanding ?? dilutedSharesFromSec ?? null;
  const marketCap = price != null && sharesOutstanding != null ? price * sharesOutstanding : null;

  let waccVal: number | null = null;
  if (marketCap != null) {
    waccVal = clamp(wacc(ke, kdPretax, taxRate, marketCap, totalDebt), 0.04, 0.25);
  }

  let terminalGrowth = DEFAULT_TERMINAL_GROWTH;
  if (waccVal != null && waccVal <= terminalGrowth + 0.005) terminalGrowth = waccVal - 0.01;

  let exitMultiple = quote.trailingEvToEbitda ?? null;
  if (!exitMultiple || exitMultiple <= 3 || exitMultiple >= 50) exitMultiple = DEFAULT_EXIT_MULTIPLE;

  let recentGrowth = safeAvg(historicalRatios.revenueYoyPct, 3);
  recentGrowth = recentGrowth == null ? 0.05 : clamp(recentGrowth, -0.15, 0.35);

  const ebitMarginDefault = safeAvg(historicalRatios.ebitMarginPct, 3) ?? 0.15;
  const daPctDefault = safeAvg(historicalRatios.daPctRevenue, 3) ?? 0.05;
  const capexPctDefault = safeAvg(historicalRatios.capexPctRevenue, 3) ?? 0.05;
  const nwcPctDefault = safeAvg(historicalRatios.nwcPctRevenue, 3) ?? 0.1;

  const baseRevenue = series.revenue[lastIdx];
  if (baseRevenue == null) {
    return NextResponse.json({ error: "Missing latest-year revenue — can't project." }, { status: 400 });
  }
  const ar = series.accountsReceivable[lastIdx] ?? 0;
  const inv = series.inventory[lastIdx] ?? 0;
  const ap = series.accountsPayable[lastIdx] ?? 0;
  const baseNwc = ar + inv - ap;

  const cash = series.cash[lastIdx] ?? 0;
  const netDebt = totalDebt - cash;
  const minorityInterest = series.minorityInterest[lastIdx] ?? 0;
  const preferredStock = series.preferredStock[lastIdx] ?? 0;

  return NextResponse.json({
    ticker: matchedTicker,
    companyName,
    warnings,
    historical: {
      series,
      ratios: historicalRatios,
    },
    baseRevenue,
    baseNwc,
    marketData: {
      price,
      beta: quote.beta,
      sharesOutstanding,
      riskFreeRate: rf,
      trailingEvToEbitda: quote.trailingEvToEbitda,
    },
    bridgeItems: { netDebt, minorityInterest, preferredStock, dilutedShares: sharesOutstanding },
    defaultAssumptions: {
      erp,
      costOfEquity: ke,
      costOfDebtPretax: kdPretax,
      taxRate,
      wacc: waccVal,
      terminalGrowth,
      exitMultiple,
      recentGrowth,
      ebitMargin: ebitMarginDefault,
      daPct: daPctDefault,
      capexPct: capexPctDefault,
      nwcPct: nwcPctDefault,
      interestExpense: interestExpense ?? 0,
    },
  });
}
