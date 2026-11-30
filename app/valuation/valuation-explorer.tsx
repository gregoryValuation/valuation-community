"use client";

import { useState } from "react";
import type { ValuationPayload } from "./types";
import { FinancialsTab } from "./financials-tab";
import { AnalysisTab } from "./analysis-tab";
import { CompsTab } from "./comps-tab";

type TabKey = "financials" | "analysis" | "comps";

const POPULAR_TICKERS = ["AAPL", "MSFT", "GOOGL", "AMZN", "NVDA", "JPM", "MCD", "WMT"];

function logoUrl(ticker: string) {
  return `https://raw.githubusercontent.com/davidepalazzo/ticker-logos/main/ticker_icons/${ticker}.png`;
}

export function ValuationExplorer() {
  const [tickerInput, setTickerInput] = useState("");
  const [data, setData] = useState<ValuationPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<TabKey>("financials");
  const [logoFailed, setLogoFailed] = useState(false);

  async function search(symbol?: string) {
    const target = (symbol ?? tickerInput).trim().toUpperCase();
    if (!target) return;
    setTickerInput(target);
    setLogoFailed(false);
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
      <div className="mb-4 flex gap-2">
        <input
          value={tickerInput}
          onChange={(e) => setTickerInput(e.target.value.toUpperCase())}
          onKeyDown={(e) => e.key === "Enter" && search()}
          placeholder="US ticker, e.g. AAPL"
          className="mono w-56 rounded border border-[var(--border)] bg-[var(--panel)] px-3 py-1.5 text-sm uppercase text-[var(--ink)] placeholder:normal-case placeholder:text-[var(--muted)]"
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

      {!data && !loading && (
        <div className="mb-10 flex flex-wrap items-center gap-2">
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
      )}

      {error && <p className="mb-8 text-sm text-[var(--down)]">{error}</p>}

      {data && (
        <div>
          <div className="mb-8 flex flex-wrap items-start gap-4">
            {!logoFailed && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={logoUrl(data.ticker)}
                alt=""
                aria-hidden
                className="h-12 w-12 shrink-0 rounded border border-[var(--border)] bg-white object-contain p-1"
                onError={() => setLogoFailed(true)}
              />
            )}
            <div className="flex-1">
              <div className="flex items-baseline gap-3">
                <h2 className="serif text-xl font-semibold text-[var(--ink)]">{data.companyName}</h2>
                <span className="mono text-sm text-[var(--muted)]">{data.ticker}</span>
                {data.currentPrice != null && (
                  <span className="mono text-sm text-[var(--ink)]">${data.currentPrice.toFixed(2)}</span>
                )}
              </div>
              {data.industry && (
                <span className="mt-1 inline-block rounded-full bg-[var(--panel-hover)] px-2.5 py-0.5 text-xs text-[var(--muted)]">
                  {data.industry}
                </span>
              )}
              {data.description && (
                <p className="mt-2 max-w-3xl text-sm leading-relaxed text-[var(--muted)]">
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
