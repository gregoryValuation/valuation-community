"use client";

import { CostWaterfall } from "./cost-waterfall";
import { RevenueGrowthChart, CHART_BLUE, CHART_GREEN } from "./trend-chart";
import { TearSheet } from "./tear-sheet";
import { buildTearSheetFromCompany } from "./tear-sheet-data";
import type {
  FiscalSeries,
  HistoricalRatios,
  WaterfallStep,
  HistoricalMultiples,
  ReturnsAndLeverage,
} from "./types";

function toLinePoints(years: string[], values: (number | null)[]) {
  return years.map((y, i) => ({ time: y, value: values[i] }));
}

function lastValue(values: (number | null)[]): number | null {
  return [...values].reverse().find((v) => v != null) ?? null;
}

function fmtPct1(v: number | null): string {
  return v == null ? "—" : `${(v * 100).toFixed(1)}%`;
}

export function AnalysisTab({
  ticker,
  series,
  ratios,
  costWaterfall,
  historicalMultiples,
  returnsAndLeverage,
}: {
  ticker: string;
  series: FiscalSeries;
  ratios: HistoricalRatios;
  costWaterfall: WaterfallStep[] | null;
  historicalMultiples: HistoricalMultiples;
  returnsAndLeverage: ReturnsAndLeverage;
}) {
  const years = series.fiscalYears;
  const revenuePoints = toLinePoints(years, series.revenue);
  const netIncomePoints = toLinePoints(years, series.netIncome);
  const revenueGrowthPoints = toLinePoints(years, ratios.revenueYoyPct);
  const netIncomeGrowthPoints = toLinePoints(years, ratios.netIncomeYoyPct);
  // Built with the full available history (up to 10 fiscal years) so the
  // tear sheet's own 1Y/3Y/5Y/All range toolbar can widen client-side
  // without a second fetch; it still *displays* 5Y by default.
  const tearSheetData = buildTearSheetFromCompany(series, ratios, historicalMultiples, returnsAndLeverage, 10);

  return (
    <div className="flex flex-col gap-10">
      <section>
        <div className="mb-3 text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
          Financial Summary Tear Sheet
        </div>
        <div className="overflow-x-auto">
          <TearSheet data={tearSheetData} ticker={ticker} />
        </div>
      </section>

      <section>
        <div className="mb-3 text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
          Cost Walk (latest fiscal year)
        </div>
        {costWaterfall ? (
          <div className="grid gap-4 sm:grid-cols-[68%_1fr]">
            <div className="border border-[var(--border)] bg-[var(--panel)] p-3">
              <CostWaterfall steps={costWaterfall} height={240} />
            </div>
            <div className="flex flex-col gap-1 border border-[var(--border)] bg-[var(--panel)] p-4">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
                Profitability Summary
              </p>
              {[
                { label: "Gross Margin", value: ratios.grossMarginPct },
                { label: "Operating Margin (EBIT)", value: ratios.ebitMarginPct },
                { label: "EBITDA Margin", value: ratios.ebitdaMarginPct },
                { label: "Net Profit Margin", value: ratios.netMarginPct },
                { label: "FCFF Margin", value: ratios.fcffMarginPct },
              ].map((row) => (
                <div key={row.label} className="flex items-center justify-between border-t border-[var(--border)] py-2.5 first:border-t-0">
                  <span className="text-sm text-[var(--ink)]">{row.label}</span>
                  <span className="mono text-sm font-semibold text-[var(--ink)]">{fmtPct1(lastValue(row.value))}</span>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <p className="text-sm text-[var(--muted)]">
            Not available — this company doesn&apos;t report EBIT or R&amp;D/SG&amp;A under
            standard tags (common for banks, insurers, and brokers).
          </p>
        )}
      </section>

      <section>
        <div className="mb-3 text-xs font-semibold tracking-wider text-[var(--muted)]">
          Revenue &amp; YoY Growth
        </div>
        <div className="mb-2 flex flex-wrap items-center gap-6 text-xs font-semibold tracking-wider text-[var(--muted)]">
          <span className="flex items-center gap-2">
            <span aria-hidden className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: CHART_BLUE }} />
            Revenue
          </span>
          <span className="flex items-center gap-2">
            <span aria-hidden className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: CHART_GREEN }} />
            Net Income
          </span>
          <span className="flex items-center gap-2">
            <span aria-hidden className="inline-block h-[2px] w-4" style={{ background: CHART_BLUE }} />
            Revenue YoY %
          </span>
          <span className="flex items-center gap-2">
            <span aria-hidden className="inline-block h-[2px] w-4" style={{ background: CHART_GREEN }} />
            Net Income YoY %
          </span>
        </div>
        <div className="border border-[var(--border)] bg-[var(--panel)] p-2">
          <RevenueGrowthChart
            revenue={revenuePoints}
            netIncome={netIncomePoints}
            revenueYoyPct={revenueGrowthPoints}
            netIncomeYoyPct={netIncomeGrowthPoints}
          />
        </div>
      </section>
    </div>
  );
}
