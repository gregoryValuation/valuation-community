"use client";

import { useState } from "react";
import type { ValuationPayload } from "./types";
import { FinancialsTab } from "./financials-tab";
import { AnalysisTab } from "./analysis-tab";
import { CompsTab } from "./comps-tab";

type TabKey = "financials" | "analysis" | "comps";

const POPULAR_TICKERS = ["AAPL", "MSFT", "GOOGL", "AMZN", "NVDA", "BRK.B", "JPM", "MCD", "WMT", "COST"];

// Static — confirmed against each company's real SEC SIC classification
// rather than fabricated, and deliberately not claiming a specific fiscal
// quarter (these cards render on every landing-page view, before any
// fetch has happened).
const SAMPLE_REPORTS: { ticker: string; name: string; sector: string; industry: string }[] = [
  { ticker: "AAPL", name: "Apple Inc.", sector: "Manufacturing", industry: "Electronic Computers" },
  { ticker: "MCD", name: "McDonald's Corp.", sector: "Retail Trade", industry: "Retail-Eating Places" },
  { ticker: "JPM", name: "JPMorgan Chase & Co.", sector: "Finance, Insurance & Real Estate", industry: "National Commercial Banks" },
];

const CAPABILITIES = [
  {
    title: "Standardized SEC Financials",
    body: "Multi-year Income Statements, Balance Sheets, and Cash Flow Statements parsed directly from 10-K filings — clean, comparable, and ready for analysis.",
  },
  {
    title: "Comps-Based Valuation",
    body: "Build a peer group from US-listed companies, choose your multiples (P/E, P/B, EV/EBITDA and more), and get an implied share price you control.",
  },
  {
    title: "Key Ratios & Capital Efficiency",
    body: "Track historical margins, turnover, ROE/ROA, and leverage to assess fundamental business quality at a glance.",
  },
];

function logoUrl(ticker: string) {
  return `https://raw.githubusercontent.com/davidepalazzo/ticker-logos/main/ticker_icons/${ticker}.png`;
}

function ArrowLink({ children }: { children: React.ReactNode }) {
  return (
    <span className="group inline-flex items-center gap-1 text-sm font-semibold text-[var(--accent)]">
      {children}
      <span aria-hidden className="inline-block transition-transform group-hover:translate-x-1">
        →
      </span>
    </span>
  );
}

function LogoOrMonogram({ ticker, companyName }: { ticker: string; companyName: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <div className="serif flex h-12 w-12 shrink-0 items-center justify-center rounded border border-[var(--border)] bg-[var(--accent)] text-xl font-semibold text-white">
        {companyName.trim().charAt(0).toUpperCase() || ticker.charAt(0)}
      </div>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={logoUrl(ticker)}
      alt=""
      aria-hidden
      className="h-12 w-12 shrink-0 rounded border border-[var(--border)] bg-white object-contain p-1"
      onError={() => setFailed(true)}
    />
  );
}

export function ValuationExplorer() {
  const [tickerInput, setTickerInput] = useState("");
  const [data, setData] = useState<ValuationPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<TabKey>("financials");

  async function search(symbol?: string) {
    const target = (symbol ?? tickerInput).trim().toUpperCase();
    if (!target) return;
    setTickerInput(target);
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/valuation/${encodeURIComponent(target)}`);
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Something went wrong.");
        setData(null);
        return;
      }
      setData(json);
      setTab("financials");
    } catch {
      setError("Network error — please try again.");
      setData(null);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div>
      <div className="mb-2 flex gap-2">
        <input
          value={tickerInput}
          onChange={(e) => setTickerInput(e.target.value.toUpperCase())}
          onKeyDown={(e) => e.key === "Enter" && search()}
          placeholder="Search by ticker or company name (e.g., AAPL, Microsoft)…"
          className="mono w-full max-w-[420px] rounded border border-[var(--border)] bg-[var(--panel)] px-3 py-1.5 text-sm uppercase text-[var(--ink)] placeholder:normal-case placeholder:text-[var(--muted)]"
        />
        <button
          type="button"
          onClick={() => search()}
          disabled={loading}
          className="rounded bg-[var(--accent)] px-4 py-1.5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
        >
          {loading ? "Loading…" : "Search"}
        </button>
      </div>
      {!data && (
        <p className="mb-6 text-xs text-[var(--muted)]">
          Coverage: US-listed public companies via official SEC EDGAR filings (10-K).
        </p>
      )}

      {!data && !loading && (
        <div className="flex flex-col gap-12">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
              Popular
            </span>
            {POPULAR_TICKERS.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => search(t)}
                className="mono rounded-full border border-[var(--border-strong)] px-3 py-1 text-xs text-[var(--ink)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
              >
                {t}
              </button>
            ))}
          </div>

          <section>
            <div className="grid gap-4 sm:grid-cols-3">
              {CAPABILITIES.map((c) => (
                <div key={c.title} className="card-hover border border-[var(--border)] bg-[var(--panel)] p-5">
                  <h3 className="mb-2 text-sm font-semibold text-[var(--ink)]">{c.title}</h3>
                  <p className="text-sm leading-relaxed text-[var(--muted)]">{c.body}</p>
                </div>
              ))}
            </div>
          </section>

          <section className="border-t border-[var(--border)] pt-10">
            <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-[var(--accent)]">
              Explore Sample Reports
            </p>
            <p className="mb-5 text-sm text-[var(--muted)]">
              Select a benchmark company below to inspect full historical financials and baseline
              valuation data.
            </p>
            <div className="grid gap-4 sm:grid-cols-3">
              {SAMPLE_REPORTS.map((r) => (
                <button
                  key={r.ticker}
                  type="button"
                  onClick={() => search(r.ticker)}
                  className="card-hover flex flex-col items-start gap-2 border border-[var(--border)] bg-[var(--panel)] p-5 text-left"
                >
                  <div className="flex items-baseline gap-2">
                    <span className="mono text-sm font-semibold text-[var(--ink)]">{r.ticker}</span>
                    <span className="text-sm text-[var(--muted)]">{r.name}</span>
                  </div>
                  <span className="rounded-full bg-[var(--panel-hover)] px-2.5 py-0.5 text-xs text-[var(--muted)]">
                    {r.sector}
                  </span>
                  <span className="text-xs text-[var(--muted)]">{r.industry}</span>
                  <span className="text-xs text-[var(--muted)]">SEC 10-K filer</span>
                  <ArrowLink>View Model</ArrowLink>
                </button>
              ))}
            </div>
          </section>

          <section className="border-t border-[var(--border)] pt-10">
            <p className="mb-2 text-sm font-semibold text-[var(--ink)]">Data Coverage &amp; Methodology</p>
            <p className="max-w-3xl text-sm leading-relaxed text-[var(--muted)]">
              All historical financial data is sourced directly from official U.S. Securities and
              Exchange Commission (SEC) XBRL filings (10-K) and reflects whatever a company has
              filed. Comps-based valuation outputs are generated from standardized fundamental
              formulas and are designed for analytical reference, not investment advice.
            </p>
          </section>
        </div>
      )}

      {loading && (
        <div className="flex flex-col gap-4">
          <div className="skeleton h-20 w-full" />
          <div className="skeleton h-10 w-2/3" />
          <div className="skeleton h-64 w-full" />
        </div>
      )}

      {error && <p className="mb-8 text-sm text-[var(--down)]">{error}</p>}

      {data && (
        <div className="fade-in-up">
          <div className="mb-8 flex flex-wrap items-start gap-4 border border-[var(--border)] bg-[var(--panel)] p-6">
            <LogoOrMonogram ticker={data.ticker} companyName={data.companyName} />
            <div className="flex-1">
              <div className="flex items-baseline gap-3">
                <h2 className="serif text-xl font-semibold text-[var(--ink)]">{data.companyName}</h2>
                <span className="mono text-sm text-[var(--muted)]">{data.ticker}</span>
                {data.currentPrice != null && (
                  <span className="mono text-sm text-[var(--ink)]">${data.currentPrice.toFixed(2)}</span>
                )}
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                {data.sector && (
                  <span className="rounded-full bg-[var(--panel-hover)] px-2.5 py-0.5 text-xs text-[var(--muted)]">
                    Sector: {data.sector}
                  </span>
                )}
                {data.industry && (
                  <span className="rounded-full bg-[var(--panel-hover)] px-2.5 py-0.5 text-xs text-[var(--muted)]">
                    Industry: {data.industry}
                  </span>
                )}
              </div>
              {data.description && (
                <p className="mt-3 max-w-3xl text-sm leading-relaxed text-[var(--muted)]">
                  {data.description}
                </p>
              )}
              {data.warnings.map((w, i) => (
                <p key={i} className="mt-1 text-xs text-[var(--muted)]">
                  {w}
                </p>
              ))}
            </div>
          </div>

          <div className="mb-8 flex gap-2 border-b border-[var(--border)]">
            {([
              ["financials", "Financials"],
              ["analysis", "Analysis"],
              ["comps", "Comps"],
            ] as [TabKey, string][]).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className="px-4 py-3 text-sm font-semibold"
                style={{
                  color: tab === key ? "var(--accent)" : "var(--muted)",
                  borderBottom: tab === key ? "2px solid var(--accent)" : "2px solid transparent",
                }}
              >
                {label}
              </button>
            ))}
          </div>

          {tab === "financials" && <FinancialsTab series={data.series} />}
          {tab === "analysis" && (
            <AnalysisTab
              series={data.series}
              ratios={data.ratios}
              costWaterfall={data.costWaterfall}
              historicalMultiples={data.historicalMultiples}
              returnsAndLeverage={data.returnsAndLeverage}
            />
          )}
          {tab === "comps" && (
            <CompsTab targetTicker={data.ticker} suggestedTickers={data.sameIndustryTickers} />
          )}
        </div>
      )}
    </div>
  );
}
