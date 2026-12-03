"use client";

import { CostWaterfall } from "./cost-waterfall";
import { RevenueGrowthChart, SingleLineChart, CHART_BLUE, CHART_GREEN, CHART_RED } from "./trend-chart";
import { TearSheet } from "./tear-sheet";
import { DEFAULT_TEAR_SHEET_DATA } from "./tear-sheet-data";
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

function hasAnyData(values: (number | null)[]) {
  return values.some((v) => v != null);
}

function lastValue(values: (number | null)[]): number | null {
  return [...values].reverse().find((v) => v != null) ?? null;
}

function fmtPct1(v: number | null): string {
  return v == null ? "—" : `${(v * 100).toFixed(1)}%`;
}

function RatioChart({
  title,
  years,
  values,
  isPct = true,
  color = CHART_BLUE,
}: {
  title: string;
  years: string[];
  values: (number | null)[];
  isPct?: boolean;
  color?: string;
}) {
  if (!hasAnyData(values)) {
    return (
      <div className="border border-[var(--border)] bg-[var(--panel)] p-4">
        <p className="mb-2 text-sm font-semibold text-[var(--ink)]">{title}</p>
        <p className="text-xs text-[var(--muted)]">Not reported for this company.</p>
      </div>
    );
  }
  const last = [...values].reverse().find((v) => v != null) ?? null;
  return (
    <div className="border border-[var(--border)] bg-[var(--panel)] p-4">
      <div className="mb-2 flex items-baseline justify-between">
        <p className="text-sm font-semibold text-[var(--ink)]">{title}</p>
        <p className="mono text-sm text-[var(--muted)]">
          {last == null ? "—" : isPct ? `${(last * 100).toFixed(1)}%` : last.toFixed(2)}
        </p>
      </div>
      <SingleLineChart data={toLinePoints(years, values)} color={color} height={120} />
    </div>
  );
}

export function AnalysisTab({
  series,
  ratios,
  costWaterfall,
  historicalMultiples,
  returnsAndLeverage,
}: {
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

  return (
    <div className="flex flex-col gap-10">
      <section>
        <div className="mb-3 text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
          Financial Summary Tear Sheet
        </div>
        <p className="mb-3 text-xs text-[var(--muted)]">
          Illustrative template — shown with sample data pending a projection model wired to this
          company&apos;s own figures.
        </p>
        <div className="overflow-x-auto border border-[var(--border)]">
          <TearSheet data={DEFAULT_TEAR_SHEET_DATA} />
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

      <section>
        <div className="mb-3 text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
          Margins
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <RatioChart title="Gross Margin" years={years} values={ratios.grossMarginPct} />
          <RatioChart title="EBIT Margin" years={years} values={ratios.ebitMarginPct} />
          <RatioChart title="Net Margin" years={years} values={ratios.netMarginPct} />
        </div>
      </section>

      <section>
        <div className="mb-3 text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
          Efficiency
        </div>
        <div className="grid gap-3 sm:grid-cols-4">
          <RatioChart title="Inventory Turnover (x)" years={years} values={ratios.inventoryTurnover} isPct={false} />
          <RatioChart title="Days Sales Outstanding" years={years} values={ratios.dso} isPct={false} />
          <RatioChart title="Days Payable Outstanding" years={years} values={ratios.dpo} isPct={false} />
          <RatioChart title="Current Ratio" years={years} values={ratios.currentRatio} isPct={false} />
        </div>
      </section>

      <section>
        <div className="mb-3 text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
          Returns &amp; Leverage
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <RatioChart title="Return on Equity" years={years} values={returnsAndLeverage.roePct} color={CHART_GREEN} />
          <RatioChart title="Return on Assets" years={years} values={returnsAndLeverage.roaPct} color={CHART_GREEN} />
          <RatioChart
            title="Net Debt / EBITDA (x)"
            years={years}
            values={returnsAndLeverage.netDebtToEbitda}
            isPct={false}
            color={CHART_RED}
          />
          <RatioChart
            title="Debt / Equity"
            years={years}
            values={returnsAndLeverage.debtToEquity}
            isPct={false}
            color={CHART_RED}
          />
          <RatioChart
            title="Interest Coverage (x)"
            years={years}
            values={returnsAndLeverage.interestCoverage}
            isPct={false}
          />
        </div>
      </section>

      <section>
        <div className="mb-3 text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
          Valuation Multiples (historical, priced at each fiscal year-end)
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <RatioChart title="P/E" years={years} values={historicalMultiples.pe} isPct={false} />
          <RatioChart title="P/B" years={years} values={historicalMultiples.pb} isPct={false} />
          <RatioChart title="P/S" years={years} values={historicalMultiples.ps} isPct={false} />
          <RatioChart title="EV / EBITDA" years={years} values={historicalMultiples.evToEbitda} isPct={false} />
          <RatioChart title="EV / Sales" years={years} values={historicalMultiples.evToSales} isPct={false} />
        </div>
      </section>
    </div>
  );
}
