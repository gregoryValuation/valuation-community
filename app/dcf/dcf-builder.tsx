"use client";

import { Fragment, useMemo, useState } from "react";
import {
  buildGrowthPath,
  buildMarginPath,
  projectFCFF,
  projectFCFE,
  valueCompany,
  sensitivityGrid,
  type Method,
} from "@/lib/dcf";

type Series = Record<string, (number | null)[]> & { fiscalYears: string[] };
type Ratios = Record<string, (number | null)[]> & { fiscalYears: string[] };

type ApiResponse = {
  ticker: string;
  companyName: string;
  warnings: string[];
  historical: { series: Series; ratios: Ratios };
  baseRevenue: number;
  baseNwc: number;
  marketData: {
    price: number | null;
    beta: number | null;
    sharesOutstanding: number | null;
    riskFreeRate: number | null;
    trailingEvToEbitda: number | null;
  };
  bridgeItems: {
    netDebt: number;
    minorityInterest: number;
    preferredStock: number;
    dilutedShares: number | null;
  };
  defaultAssumptions: {
    erp: number;
    costOfEquity: number;
    costOfDebtPretax: number;
    taxRate: number;
    wacc: number | null;
    terminalGrowth: number;
    exitMultiple: number;
    recentGrowth: number;
    ebitMargin: number;
    daPct: number;
    capexPct: number;
    nwcPct: number;
    interestExpense: number;
  };
};

const YEAR_CHOICES = [3, 5, 7, 10];

function fmtMoney(v: number | null): string {
  if (v == null) return "—";
  const abs = Math.abs(v);
  const sign = v < 0 ? "-" : "";
  if (abs >= 1e9) return `${sign}$${(abs / 1e9).toFixed(1)}B`;
  if (abs >= 1e6) return `${sign}$${(abs / 1e6).toFixed(1)}M`;
  return `${sign}$${abs.toFixed(0)}`;
}
function fmtPct(v: number | null, digits = 1): string {
  return v == null ? "—" : `${(v * 100).toFixed(digits)}%`;
}
function fmtNum(v: number | null, digits = 1): string {
  return v == null ? "—" : v.toFixed(digits);
}
function resizeArray(arr: (number | null)[], n: number): (number | null)[] {
  const next = arr.slice(0, n);
  while (next.length < n) next.push(null);
  return next;
}

export function DcfExplorer() {
  const [tickerInput, setTickerInput] = useState("");
  const [data, setData] = useState<ApiResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [method, setMethod] = useState<Method>("FCFF");
  const [years, setYears] = useState(5);
  const [growthInputs, setGrowthInputs] = useState<(number | null)[]>(Array(5).fill(null));
  const [ebitInputs, setEbitInputs] = useState<(number | null)[]>(Array(5).fill(null));
  const [daInputs, setDaInputs] = useState<(number | null)[]>(Array(5).fill(null));
  const [capexInputs, setCapexInputs] = useState<(number | null)[]>(Array(5).fill(null));
  const [nwcInputs, setNwcInputs] = useState<(number | null)[]>(Array(5).fill(null));
  const [taxInputs, setTaxInputs] = useState<(number | null)[]>(Array(5).fill(null));

  const [waccPct, setWaccPct] = useState(0);
  const [kePct, setKePct] = useState(0);
  const [gPct, setGPct] = useState(0);
  const [exitMultiple, setExitMultiple] = useState(0);

  async function search() {
    const symbol = tickerInput.trim().toUpperCase();
    if (!symbol) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/dcf/${encodeURIComponent(symbol)}`);
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Something went wrong.");
        setData(null);
        return;
      }
      setData(json);
      setYears(5);
      setGrowthInputs(Array(5).fill(null));
      setEbitInputs(Array(5).fill(null));
      setDaInputs(Array(5).fill(null));
      setCapexInputs(Array(5).fill(null));
      setNwcInputs(Array(5).fill(null));
      setTaxInputs(Array(5).fill(null));
      setWaccPct(Number(((json.defaultAssumptions.wacc ?? 0.09) * 100).toFixed(2)));
      setKePct(Number((json.defaultAssumptions.costOfEquity * 100).toFixed(2)));
      setGPct(Number((json.defaultAssumptions.terminalGrowth * 100).toFixed(2)));
      setExitMultiple(Number(json.defaultAssumptions.exitMultiple.toFixed(1)));
    } catch {
      setError("Network error — please try again.");
      setData(null);
    } finally {
      setLoading(false);
    }
  }

  function changeYears(n: number) {
    setYears(n);
    setGrowthInputs((a) => resizeArray(a, n));
    setEbitInputs((a) => resizeArray(a, n));
    setDaInputs((a) => resizeArray(a, n));
    setCapexInputs((a) => resizeArray(a, n));
    setNwcInputs((a) => resizeArray(a, n));
    setTaxInputs((a) => resizeArray(a, n));
  }

  const growthPath = useMemo(
    () => (data ? buildGrowthPath(growthInputs, data.defaultAssumptions.recentGrowth, gPct / 100) : []),
    [data, growthInputs, gPct]
  );
  const ebitPath = useMemo(
    () => (data ? buildMarginPath(ebitInputs, data.defaultAssumptions.ebitMargin) : []),
    [data, ebitInputs]
  );
  const daPath = useMemo(
    () => (data ? buildMarginPath(daInputs, data.defaultAssumptions.daPct) : []),
    [data, daInputs]
  );
  const capexPath = useMemo(
    () => (data ? buildMarginPath(capexInputs, data.defaultAssumptions.capexPct) : []),
    [data, capexInputs]
  );
  const nwcPath = useMemo(
    () => (data ? buildMarginPath(nwcInputs, data.defaultAssumptions.nwcPct) : []),
    [data, nwcInputs]
  );
  const taxPath = useMemo(
    () => (data ? buildMarginPath(taxInputs, data.defaultAssumptions.taxRate) : []),
    [data, taxInputs]
  );

  const projection = useMemo(() => {
    if (!data) return null;
    const assumptions = {
      revenueGrowthPath: growthPath,
      ebitMarginPath: ebitPath,
      daPctPath: daPath,
      capexPctPath: capexPath,
      nwcPctPath: nwcPath,
      taxRatePath: taxPath,
    };
    if (method === "FCFF") {
      const rows = projectFCFF(data.baseRevenue, data.baseNwc, assumptions);
      return { rows, cashflows: rows.map((y) => y.fcff) };
    }
    const rows = projectFCFE(data.baseRevenue, data.baseNwc, assumptions, data.defaultAssumptions.interestExpense);
    return { rows, cashflows: rows.map((y) => y.fcfe) };
  }, [data, growthPath, ebitPath, daPath, capexPath, nwcPath, taxPath, method]);

  const valuation = useMemo(() => {
    if (!data || !projection) return null;
    const shares = data.bridgeItems.dilutedShares;
    const rate = (method === "FCFF" ? waccPct : kePct) / 100;
    const g = gPct / 100;
    if (!shares || rate <= g) return null;
    const lastYear = projection.rows[projection.rows.length - 1];
    const terminalEbitda = lastYear.ebit + lastYear.da;
    const result = valueCompany(
      projection.cashflows,
      terminalEbitda,
      rate,
      g,
      exitMultiple,
      data.bridgeItems,
      shares,
      method,
      true
    );
    const grid = sensitivityGrid(
      projection.cashflows,
      terminalEbitda,
      rate,
      g,
      data.bridgeItems,
      shares,
      method,
      true
    );
    return { result, grid, rate, terminalEbitda };
  }, [data, projection, waccPct, kePct, gPct, exitMultiple, method]);

  return (
    <div>
      <div className="mb-10 flex gap-2">
        <input
          value={tickerInput}
          onChange={(e) => setTickerInput(e.target.value.toUpperCase())}
          onKeyDown={(e) => e.key === "Enter" && search()}
          placeholder="US ticker, e.g. AAPL"
          className="mono flex-1 rounded border border-[var(--border)] bg-[var(--panel)] px-4 py-2.5 text-sm uppercase text-[var(--ink)] placeholder:normal-case placeholder:text-[var(--muted)]"
        />
        <button
          type="button"
          onClick={search}
          disabled={loading}
          className="rounded bg-[var(--accent)] px-5 py-2.5 text-sm font-semibold text-[var(--background)] hover:opacity-90 disabled:opacity-50"
        >
          {loading ? "Loading…" : "Analyze"}
        </button>
      </div>

      {error && <p className="mb-8 text-sm text-[var(--down)]">{error}</p>}

      {data && (
        <div className="flex flex-col gap-10">
          <div>
            <div className="mb-1 flex items-baseline gap-3">
              <h2 className="text-xl font-bold text-[var(--ink)]">{data.companyName}</h2>
              <span className="mono text-sm text-[var(--muted)]">{data.ticker}</span>
              {data.marketData.price != null && (
                <span className="mono text-sm text-[var(--ink)]">${data.marketData.price.toFixed(2)}</span>
              )}
            </div>
            {data.warnings.map((w, i) => (
              <p key={i} className="text-xs text-[var(--muted)]">
                {w}
              </p>
            ))}
          </div>

          <HistoricalSection series={data.historical.series} ratios={data.historical.ratios} />

          <section>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                {(["FCFF", "FCFE"] as Method[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMethod(m)}
                    className="rounded px-4 py-2 text-sm font-semibold"
                    style={{
                      background: method === m ? "var(--accent)" : "var(--panel)",
                      color: method === m ? "var(--background)" : "var(--muted)",
                      border: method === m ? "none" : "1px solid var(--border-strong)",
                    }}
                  >
                    {m}
                  </button>
                ))}
              </div>
              <label className="flex items-center gap-2 text-sm text-[var(--muted)]">
                Forecast years
                <select
                  value={years}
                  onChange={(e) => changeYears(Number(e.target.value))}
                  className="rounded border border-[var(--border)] bg-[var(--panel)] px-3 py-2 text-sm text-[var(--ink)]"
                >
                  {YEAR_CHOICES.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {method === "FCFE" && (
              <p className="mb-4 text-xs text-[var(--muted)]">
                FCFE = FCFF − after-tax interest (held flat at the latest reported figure) + net
                borrowing. Net borrowing is assumed 0 going forward — a simplifying assumption,
                not a forecast of future financing decisions.
              </p>
            )}

            <AssumptionsGrid
              years={years}
              rows={[
                { label: "Revenue Growth %", explicit: growthInputs, setExplicit: setGrowthInputs, applied: growthPath },
                { label: "EBIT Margin %", explicit: ebitInputs, setExplicit: setEbitInputs, applied: ebitPath },
                { label: "D&A % of Revenue", explicit: daInputs, setExplicit: setDaInputs, applied: daPath },
                { label: "Capex % of Revenue", explicit: capexInputs, setExplicit: setCapexInputs, applied: capexPath },
                { label: "NWC % of Revenue", explicit: nwcInputs, setExplicit: setNwcInputs, applied: nwcPath },
                { label: "Tax Rate %", explicit: taxInputs, setExplicit: setTaxInputs, applied: taxPath },
              ]}
            />
            <p className="mt-2 text-xs text-[var(--muted)]">
              Leave a cell blank to auto-fill it — Revenue Growth decays from your last filled year
              down to the terminal growth rate (g) by the final year; the other rows hold flat at
              the 3-year historical average. The muted row under each shows the value actually used.
            </p>
          </section>

          <DiscountRatePanel
            data={data}
            method={method}
            waccPct={waccPct}
            setWaccPct={setWaccPct}
            kePct={kePct}
            setKePct={setKePct}
            gPct={gPct}
            setGPct={setGPct}
            exitMultiple={exitMultiple}
            setExitMultiple={setExitMultiple}
          />

          {projection && <ProjectionTable method={method} rows={projection.rows} />}

          {valuation ? (
            <ResultsSection
              method={method}
              valuation={valuation}
              price={data.marketData.price}
            />
          ) : (
            <p className="text-sm text-[var(--down)]">
              The discount rate must exceed the terminal growth rate (and diluted shares must be
              known) to compute a value — adjust the inputs above.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function HistoricalSection({ series, ratios }: { series: Series; ratios: Ratios }) {
  const years = series.fiscalYears;
  return (
    <section>
      <div className="mb-3 text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
        Historical Financials
      </div>
      <div className="overflow-x-auto border border-[var(--border)]">
        <HistTable
          years={years}
          rows={[
            { label: "Revenue", values: series.revenue, fmt: fmtMoney },
            { label: "Gross Margin %", values: ratios.grossMarginPct, fmt: fmtPct },
            { label: "EBIT", values: series.ebit, fmt: fmtMoney },
            { label: "EBIT Margin %", values: ratios.ebitMarginPct, fmt: fmtPct },
            { label: "Net Margin %", values: ratios.netMarginPct, fmt: fmtPct },
            { label: "D&A", values: series.da, fmt: fmtMoney },
            { label: "Capex", values: series.capex, fmt: fmtMoney },
            { label: "Revenue YoY %", values: ratios.revenueYoyPct, fmt: fmtPct },
            { label: "Effective Tax Rate %", values: ratios.effectiveTaxRatePct, fmt: fmtPct },
            { label: "NWC % of Revenue", values: ratios.nwcPctRevenue, fmt: fmtPct },
            { label: "Inventory Turnover (x)", values: ratios.inventoryTurnover, fmt: (v) => fmtNum(v, 1) },
            { label: "Days Sales Outstanding", values: ratios.dso, fmt: (v) => fmtNum(v, 0) },
            { label: "Days Payable Outstanding", values: ratios.dpo, fmt: (v) => fmtNum(v, 0) },
            { label: "Current Ratio", values: ratios.currentRatio, fmt: (v) => fmtNum(v, 2) },
          ]}
        />
      </div>
    </section>
  );
}

function HistTable({
  years,
  rows,
}: {
  years: string[];
  rows: { label: string; values: (number | null)[]; fmt: (v: number | null) => string }[];
}) {
  return (
    <table className="w-full min-w-[640px] text-sm">
      <thead>
        <tr className="bg-[var(--panel-hover)]">
          <th className="px-4 py-2 text-left font-semibold text-[var(--muted)]">Fiscal Year</th>
          {years.map((y) => (
            <th key={y} className="mono px-4 py-2 text-right font-semibold text-[var(--muted)]">
              {y.slice(0, 4)}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.label} className="border-t border-[var(--border)]">
            <td className="px-4 py-2 text-[var(--ink)]">{r.label}</td>
            {r.values.map((v, i) => (
              <td key={i} className="mono px-4 py-2 text-right text-[var(--ink)]">
                {r.fmt(v)}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function AssumptionsGrid({
  years,
  rows,
}: {
  years: number;
  rows: {
    label: string;
    explicit: (number | null)[];
    setExplicit: (v: (number | null)[]) => void;
    applied: number[];
  }[];
}) {
  return (
    <div className="overflow-x-auto border border-[var(--border)]">
      <table className="w-full min-w-[480px] text-sm">
        <thead>
          <tr className="bg-[var(--panel-hover)]">
            <th className="px-4 py-2 text-left font-semibold text-[var(--muted)]">Assumption</th>
            {Array.from({ length: years }, (_, i) => (
              <th key={i} className="mono px-3 py-2 text-right font-semibold text-[var(--muted)]">
                Year {i + 1}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <Fragment key={r.label}>
              <tr className="border-t border-[var(--border)]">
                <td className="px-4 py-2 text-[var(--ink)]">{r.label}</td>
                {r.explicit.map((v, i) => (
                  <td key={i} className="px-2 py-1.5">
                    <input
                      type="number"
                      step="0.1"
                      value={v == null ? "" : v * 100}
                      onChange={(e) => {
                        const raw = e.target.value;
                        const next = [...r.explicit];
                        next[i] = raw === "" ? null : Number(raw) / 100;
                        r.setExplicit(next);
                      }}
                      placeholder="auto"
                      className="mono w-20 rounded border border-[var(--border)] bg-[var(--panel)] px-2 py-1 text-right text-[var(--ink)] placeholder:text-[var(--muted)]"
                    />
                  </td>
                ))}
              </tr>
              <tr className="bg-[var(--panel)]">
                <td className="px-4 py-1 text-xs text-[var(--muted)]">→ applied</td>
                {r.applied.map((v, i) => (
                  <td key={i} className="mono px-3 py-1 text-right text-xs text-[var(--muted)]">
                    {fmtPct(v)}
                  </td>
                ))}
              </tr>
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function DiscountRatePanel({
  data,
  method,
  waccPct,
  setWaccPct,
  kePct,
  setKePct,
  gPct,
  setGPct,
  exitMultiple,
  setExitMultiple,
}: {
  data: ApiResponse;
  method: Method;
  waccPct: number;
  setWaccPct: (v: number) => void;
  kePct: number;
  setKePct: (v: number) => void;
  gPct: number;
  setGPct: (v: number) => void;
  exitMultiple: number;
  setExitMultiple: (v: number) => void;
}) {
  const a = data.defaultAssumptions;
  return (
    <section className="border border-[var(--border)] bg-[var(--panel)] p-5">
      <div className="mb-4 text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
        Discount Rate &amp; Terminal Value
      </div>
      <div className="flex flex-wrap gap-6">
        {method === "FCFF" ? (
          <NumberField label="WACC %" value={waccPct} onChange={setWaccPct} />
        ) : (
          <NumberField label="Cost of Equity (Ke) %" value={kePct} onChange={setKePct} />
        )}
        <NumberField label="Terminal Growth (g) %" value={gPct} onChange={setGPct} step={0.1} />
        <NumberField label="Exit Multiple (EV/EBITDA)" value={exitMultiple} onChange={setExitMultiple} step={0.5} />
      </div>
      <p className="mt-4 text-xs text-[var(--muted)]">
        Default build-up (editable above, shown here for reference): Rf {fmtPct(data.marketData.riskFreeRate)}, β{" "}
        {data.marketData.beta?.toFixed(2) ?? "1.00 (assumed)"}, ERP {fmtPct(a.erp)} → Ke {fmtPct(a.costOfEquity)};
        pretax Kd {fmtPct(a.costOfDebtPretax)}, tax {fmtPct(a.taxRate)} → WACC {fmtPct(a.wacc)}.
      </p>
    </section>
  );
}

function NumberField({
  label,
  value,
  onChange,
  step = 0.1,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  step?: number;
}) {
  return (
    <label className="flex items-center gap-2 text-sm text-[var(--muted)]">
      {label}
      <input
        type="number"
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="mono w-20 rounded border border-[var(--border)] bg-[var(--panel-hover)] px-2 py-1 text-right text-[var(--ink)]"
      />
    </label>
  );
}

function ProjectionTable({
  method,
  rows,
}: {
  method: Method;
  rows: ReturnType<typeof projectFCFF> | ReturnType<typeof projectFCFE>;
}) {
  const years = rows.map((r) => `Year ${r.year}`);
  const base: { label: string; values: (number | null)[]; fmt: (v: number | null) => string }[] = [
    { label: "Revenue", values: rows.map((r) => r.revenue), fmt: fmtMoney },
    { label: "Revenue Growth %", values: rows.map((r) => r.revenueGrowthPct), fmt: fmtPct },
    { label: "EBIT", values: rows.map((r) => r.ebit), fmt: fmtMoney },
    { label: "NOPAT", values: rows.map((r) => r.nopat), fmt: fmtMoney },
    { label: "+ D&A", values: rows.map((r) => r.da), fmt: fmtMoney },
    { label: "− Capex", values: rows.map((r) => r.capex), fmt: fmtMoney },
    { label: "− Δ NWC", values: rows.map((r) => r.deltaNwc), fmt: fmtMoney },
    { label: "FCFF", values: rows.map((r) => r.fcff), fmt: fmtMoney },
  ];
  if (method === "FCFE") {
    const fcfeRows = rows as ReturnType<typeof projectFCFE>;
    base.push(
      { label: "− After-tax Interest", values: fcfeRows.map((r) => r.interestAfterTax), fmt: fmtMoney },
      { label: "+ Net Borrowing", values: fcfeRows.map((r) => r.netBorrowing), fmt: fmtMoney },
      { label: "FCFE", values: fcfeRows.map((r) => r.fcfe), fmt: fmtMoney }
    );
  }
  return (
    <section>
      <div className="mb-3 text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
        Projected Cash Flows
      </div>
      <div className="overflow-x-auto border border-[var(--border)]">
        <HistTable years={years} rows={base} />
      </div>
    </section>
  );
}

function ResultsSection({
  method,
  valuation,
  price,
}: {
  method: Method;
  valuation: {
    result: ReturnType<typeof valueCompany>;
    grid: ReturnType<typeof sensitivityGrid>;
  };
  price: number | null;
}) {
  const { result, grid } = valuation;
  const upsideGordon = price ? result.gordon.perShare / price - 1 : null;
  const upsideExit = price ? result.exit.perShare / price - 1 : null;
  const valueLabel = method === "FCFF" ? "Enterprise Value" : "Equity Value";

  return (
    <section className="flex flex-col gap-6">
      <div>
        <div className="mb-3 text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
          Valuation
        </div>
        <div className="grid grid-cols-2 gap-1 border border-[var(--border)] bg-[var(--border)] sm:grid-cols-4">
          <Stat label={`${valueLabel} (Gordon)`} value={fmtMoney(result.gordon.totalValue)} />
          <Stat label="Value / Share (Gordon)" value={`$${result.gordon.perShare.toFixed(2)}`} />
          <Stat label={`${valueLabel} (Exit Mult.)`} value={fmtMoney(result.exit.totalValue)} />
          <Stat label="Value / Share (Exit Mult.)" value={`$${result.exit.perShare.toFixed(2)}`} />
        </div>
        {price != null && (
          <p className="mt-3 text-sm text-[var(--muted)]">
            vs. current price ${price.toFixed(2)} — Gordon Growth{" "}
            <span style={{ color: (upsideGordon ?? 0) >= 0 ? "var(--up)" : "var(--down)" }}>
              {upsideGordon != null ? `${upsideGordon >= 0 ? "+" : ""}${(upsideGordon * 100).toFixed(1)}%` : "—"}
            </span>
            , Exit Multiple{" "}
            <span style={{ color: (upsideExit ?? 0) >= 0 ? "var(--up)" : "var(--down)" }}>
              {upsideExit != null ? `${upsideExit >= 0 ? "+" : ""}${(upsideExit * 100).toFixed(1)}%` : "—"}
            </span>
          </p>
        )}
        {result.terminalValueSharePct > 0.8 && (
          <p className="mt-3 text-sm text-[var(--down)]">
            Terminal value is {fmtPct(result.terminalValueSharePct)} of {valueLabel.toLowerCase()} (Gordon
            Growth) — this valuation is dominated by long-run assumptions, not the explicit forecast.
          </p>
        )}
        <p className="mt-3 text-xs text-[var(--muted)]">
          Cross-check: the Exit Multiple method implies a perpetuity growth rate of{" "}
          {fmtPct(result.exit.impliedGrowth)}; the Gordon Growth method implies an exit multiple of{" "}
          {fmtNum(result.gordon.impliedMultiple, 1)}×. Large gaps between these and your inputs are
          worth a second look.
        </p>
      </div>

      <div>
        <div className="mb-3 text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
          Sensitivity — Value / Share (Gordon Growth): {method === "FCFF" ? "WACC" : "Ke"} (rows) ×
          Terminal Growth (cols)
        </div>
        <div className="overflow-x-auto border border-[var(--border)]">
          <table className="w-full min-w-[420px] text-sm">
            <thead>
              <tr className="bg-[var(--panel-hover)]">
                <th className="mono px-3 py-2 text-right font-semibold text-[var(--muted)]">
                  {method === "FCFF" ? "WACC" : "Ke"} ＼ g
                </th>
                {grid.gs.map((g, i) => (
                  <th key={i} className="mono px-3 py-2 text-right font-semibold text-[var(--muted)]">
                    {fmtPct(g)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {grid.rates.map((rate, i) => (
                <tr key={i} className="border-t border-[var(--border)]">
                  <td className="mono px-3 py-2 text-right font-semibold text-[var(--ink)]">{fmtPct(rate)}</td>
                  {grid.perShareValues[i].map((v, j) => (
                    <td key={j} className="mono px-3 py-2 text-right text-[var(--ink)]">
                      {v == null ? "—" : `$${v.toFixed(2)}`}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-[var(--panel)] px-6 py-5">
      <div className="mono text-xl font-bold text-[var(--ink)]">{value}</div>
      <div className="text-xs uppercase tracking-wider text-[var(--muted)]">{label}</div>
    </div>
  );
}
