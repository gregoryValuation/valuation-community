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

export type FullStatementRow = {
  tag: string;
  label: string;
  kind: "instant" | "duration";
  bucket: "income" | "balance" | "cashflow";
  values: (number | null)[];
};

export type HistoricalRatios = {
  fiscalYears: string[];
  revenueYoyPct: (number | null)[];
  netIncomeYoyPct: (number | null)[];
  grossMarginPct: (number | null)[];
  ebitMarginPct: (number | null)[];
  netMarginPct: (number | null)[];
  ebitdaMarginPct: (number | null)[];
  fcffMarginPct: (number | null)[];
  daPctRevenue: (number | null)[];
  capexPctRevenue: (number | null)[];
  effectiveTaxRatePct: (number | null)[];
  nwcPctRevenue: (number | null)[];
  inventoryTurnover: (number | null)[];
  dso: (number | null)[];
  dpo: (number | null)[];
  currentRatio: (number | null)[];
};

export type WaterfallStep = {
  label: string;
  low: number;
  high: number;
  kind: "total" | "deduction" | "addition";
  delta: number | null;
};

export type HistoricalMultiples = {
  fiscalYears: string[];
  eps: (number | null)[];
  bvps: (number | null)[];
  salesPerShare: (number | null)[];
  ebitda: (number | null)[];
  pe: (number | null)[];
  pb: (number | null)[];
  ps: (number | null)[];
  evToEbitda: (number | null)[];
  evToSales: (number | null)[];
};

export type ReturnsAndLeverage = {
  fiscalYears: string[];
  roePct: (number | null)[];
  roaPct: (number | null)[];
  netDebtToEbitda: (number | null)[];
  debtToEquity: (number | null)[];
  interestCoverage: (number | null)[];
};

export type ValuationPayload = {
  ticker: string;
  companyName: string;
  description: string | null;
  sector: string | null;
  industry: string | null;
  sameIndustryTickers: string[];
  warnings: string[];
  series: FiscalSeries;
  allFacts: FullStatementRow[];
  ratios: HistoricalRatios;
  costWaterfall: WaterfallStep[] | null;
  historicalMultiples: HistoricalMultiples;
  returnsAndLeverage: ReturnsAndLeverage;
  currentPrice: number | null;
  beta: number | null;
  priceHistory: { date: string; close: number }[];
};

export type CompSnapshot = {
  ticker: string;
  companyName: string;
  price: number | null;
  marketCap: number | null;
  eps: number | null;
  bvps: number | null;
  salesPerShare: number | null;
  ebitdaPerShare: number | null;
  ebitPerShare: number | null;
  fcfPerShare: number | null;
  pe: number | null;
  pb: number | null;
  ps: number | null;
  pFcf: number | null;
  evToEbitda: number | null;
  evToEbit: number | null;
  evToSales: number | null;
  bridgePerShare: number | null;
};
