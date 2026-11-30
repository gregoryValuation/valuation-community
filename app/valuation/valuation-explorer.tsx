"use client";

import { useState } from "react";
import type { ValuationPayload } from "./types";
import { FinancialsTab } from "./financials-tab";
import { AnalysisTab } from "./analysis-tab";
import { CompsTab } from "./comps-tab";

type TabKey = "financials" | "analysis" | "comps";

export function ValuationExplorer() {
  const [tickerInput, setTickerInput] = useState("");
  const [data, setData] = useState<ValuationPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<TabKey>("financials");

  async function search() {
    const symbol = tickerInput.trim().toUpperCase();
    if (!symbol) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/valuation/${encodeURIComponent(symbol)}`);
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
          className="rounded bg-[var(--accent)] px-5 py-2.5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
        >
          {loading ? "Loading…" : "Search"}
        </button>
      </div>

      {error && <p className="mb-8 text-sm text-[var(--down)]">{error}</p>}

      {data && (
        <div>
          <div className="mb-2 flex items-baseline gap-3">
            <h2 className="serif text-xl font-semibold text-[var(--ink)]">{data.companyName}</h2>
            <span className="mono text-sm text-[var(--muted)]">{data.ticker}</span>
            {data.currentPrice != null && (
              <span className="mono text-sm text-[var(--ink)]">${data.currentPrice.toFixed(2)}</span>
            )}
          </div>
          {data.warnings.map((w, i) => (
            <p key={i} className="mb-1 text-xs text-[var(--muted)]">
              {w}
            </p>
          ))}

          <div className="mb-8 mt-6 flex gap-2 border-b border-[var(--border)]">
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
              costStructure={data.costStructure}
              historicalMultiples={data.historicalMultiples}
              returnsAndLeverage={data.returnsAndLeverage}
            />
          )}
          {tab === "comps" && <CompsTab targetTicker={data.ticker} />}
        </div>
      )}
    </div>
  );
}
