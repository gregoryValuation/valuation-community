"use client";

import { CostStructureDonut } from "./cost-structure-donut";
import { RevenueGrowthChart, SingleLineChart, CHART_BLUE, CHART_GREEN, CHART_RED } from "./trend-chart";
import type {
  FiscalSeries,
  HistoricalRatios,
  CostStructureSegment,
  HistoricalMultiples,
  ReturnsAndLeverage,
} from "./types";

function toLinePoints(years: string[], values: (number | null)[]) {
  return years.map((y, i) => ({ time: y, value: values[i] }));
}

function hasAnyData(values: (number | null)[]) {
  return values.some((v) => v != null);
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
  costStructure,
  historicalMultiples,
  returnsAndLeverage,
}: {
  series: FiscalSeries;
  ratios: HistoricalRatios;
  costStructure: CostStructureSegment[] | null;
  historicalMultiples: HistoricalMultiples;
  returnsAndLeverage: ReturnsAndLeverage;
}) {
  const years = series.fiscalYears;
  const revenuePoints = toLinePoints(years, series.revenue);
  const growthPoints = toLinePoints(years, ratios.revenueYoyPct);

  return (
    <div className="flex flex-col gap-10">
      <section>
        <div className="mb-3 text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
          Cost Structure (latest fiscal year)
        </div>
        {costStructure ? (
          <CostStructureDonut segments={costStructure} />
        ) : (
          <p className="text-sm text-[var(--muted)]">
            Not available — this company doesn&apos;t report EBIT or R&amp;D/SG&amp;A under
            standard tags (common for banks, insurers, and brokers).
          </p>
        )}
      </section>

      <section>
        <div className="mb-3 text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
          Revenue &amp; YoY Growth
        </div>
        <div className="mb-2 flex items-center gap-6 text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
          <span className="flex items-center gap-2">
            <span aria-hidden className="inline-block h-[2px] w-4" style={{ background: CHART_BLUE }} />
            Revenue
          </span>
          <span className="flex items-center gap-2">
            <span aria-hidden className="inline-block h-[2px] w-4" style={{ background: CHART_GREEN }} />
            YoY Growth %
          </span>
        </div>
        <div className="border border-[var(--border)] bg-[var(--panel)] p-2">
          <RevenueGrowthChart revenue={revenuePoints} growthPct={growthPoints} />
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
