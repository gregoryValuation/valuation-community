"use client";

import { useEffect, useRef, useState } from "react";
import type { ValuationPayload } from "./types";
import { FinancialsTab } from "./financials-tab";
import { AnalysisTab } from "./analysis-tab";
import { CompsTab } from "./comps-tab";
import { SingleLineChart, CHART_BLUE } from "./trend-chart";

type TabKey = "financials" | "analysis" | "comps";
type Suggestion = { ticker: string; name: string };

const POPULAR_TICKERS = ["AAPL", "MSFT", "GOOGL", "AMZN", "NVDA", "BRK.B", "JPM", "MCD", "WMT", "COST"];

// Static — confirmed against each company's real NASDAQ company-profile
// classification rather than fabricated. Rendered on every landing-page
// view (no live fetch just for 3 marketing cards).
const SAMPLE_REPORTS: { ticker: string; name: string; sector: string; industry: string }[] = [
  { ticker: "AAPL", name: "Apple Inc.", sector: "Technology", industry: "Computer Manufacturing" },
  { ticker: "MCD", name: "McDonald's Corp.", sector: "Consumer Discretionary", industry: "Restaurants" },
  { ticker: "JPM", name: "JPMorgan Chase & Co.", sector: "Finance", industry: "Major Banks" },
];

const CAPABILITIES = [
  {
    title: "Standardized SEC Financials",
    body: "Multi-year Income Statements, Balance Sheets, and Cash Flow Statements parsed directly from 10-K filings — clean, comparable, and ready for analysis.",
    icon: "document" as const,
  },
  {
    title: "Comps-Based Valuation",
    body: "Build a peer group from US-listed companies, choose your multiples (P/E, P/B, EV/EBITDA and more), and get an implied share price you control.",
    icon: "scale" as const,
  },
  {
    title: "Key Ratios & Capital Efficiency",
    body: "Track historical margins, turnover, ROE/ROA, and leverage to assess fundamental business quality at a glance.",
    icon: "trending" as const,
  },
];

function logoUrl(ticker: string) {
  return `https://raw.githubusercontent.com/davidepalazzo/ticker-logos/main/ticker_icons/${ticker}.png`;
}

function lastValue(values: (number | null)[]): number | null {
  return [...values].reverse().find((v) => v != null) ?? null;
}

function fmtMultiple(v: number | null): string {
  return v == null ? "—" : `${v.toFixed(1)}x`;
}

function fmtMarketCap(v: number | null): string {
  if (v == null) return "—";
  if (v >= 1e12) return `$${(v / 1e12).toFixed(2)}T`;
  if (v >= 1e9) return `$${(v / 1e9).toFixed(1)}B`;
  if (v >= 1e6) return `$${(v / 1e6).toFixed(1)}M`;
  return `$${v.toFixed(0)}`;
}

function KpiTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-[var(--panel-hover)] px-3 py-2 text-center">
      <p className="mono text-sm font-semibold text-[var(--ink)]">{value}</p>
      <p className="text-[10.5px] text-[var(--muted)]">{label}</p>
    </div>
  );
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

function CapabilityIcon({ kind }: { kind: "document" | "scale" | "trending" }) {
  const common = { width: 20, height: 20, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  return (
    <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#eff6ff] text-[var(--accent)]">
      {kind === "document" && (
        <svg {...common}>
          <path d="M7 3h7l4 4v13a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Z" />
          <path d="M14 3v4h4" />
          <path d="M9 13h6M9 16.5h6" />
        </svg>
      )}
      {kind === "scale" && (
        <svg {...common}>
          <path d="M5 20h14M8 20V11M12 20V6M16 20v8" />
        </svg>
      )}
      {kind === "trending" && (
        <svg {...common}>
          <path d="M4 16l5-5 4 4 7-8" />
          <path d="M16 7h4v4" />
        </svg>
      )}
    </div>
  );
}

const PREVIEW_TICKER = "MSFT";

/** Live snapshot for the "Model Output Preview" card — fetched once on
 * mount (one extra load per landing-page view, not per keystroke), so the
 * preview card shows real numbers rather than invented placeholders. Uses
 * a different ticker than the Sample Reports section below (AAPL) so the
 * landing page isn't repeating the same company twice. The range gauge
 * uses the company's own trailing EV/EBITDA range, not a peer-comps
 * range — labeled accordingly rather than overclaiming. */
function ModelOutputPreview({ onOpen }: { onOpen: () => void }) {
  const [preview, setPreview] = useState<ValuationPayload | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/valuation/${PREVIEW_TICKER}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!cancelled) setPreview(json);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  if (!preview) {
    return <div className="skeleton h-[340px] w-full" />;
  }

  const evEbitdaSeries = preview.historicalMultiples.evToEbitda.filter((v): v is number => v != null);
  const low = evEbitdaSeries.length ? Math.min(...evEbitdaSeries) : null;
  const high = evEbitdaSeries.length ? Math.max(...evEbitdaSeries) : null;
  const target = lastValue(preview.historicalMultiples.evToEbitda);
  const pe = lastValue(preview.historicalMultiples.pe);
  const netMargin = lastValue(preview.ratios.netMarginPct);
  const markerPct = low != null && high != null && target != null && high > low
    ? ((target - low) / (high - low)) * 100
    : null;

  return (
    <div className="card-soft bg-[var(--panel)] p-6 shadow-[0_8px_24px_-4px_rgba(10,37,64,0.06)]">
      <div className="mb-4 flex items-center justify-between">
        <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--accent)]">
          Model Output Preview
        </span>
        <span className="rounded bg-[var(--panel-hover)] px-2 py-0.5 text-[11px] font-semibold text-[var(--muted)]">
          SEC 10-K
        </span>
      </div>

      <h3 className="mb-2 text-xl font-bold text-[var(--ink)]">{preview.companyName} ({preview.ticker})</h3>
      <div className="mb-4 flex flex-wrap gap-2">
        {preview.sector && (
          <span className="rounded-full bg-[var(--panel-hover)] px-2.5 py-0.5 text-xs text-[var(--muted)]">
            Sector: {preview.sector}
          </span>
        )}
        {preview.industry && (
          <span className="rounded-full bg-[var(--panel-hover)] px-2.5 py-0.5 text-xs text-[var(--muted)]">
            Industry: {preview.industry}
          </span>
        )}
      </div>

      <div className="mb-5 grid grid-cols-3 gap-2">
        <div className="rounded-lg bg-[var(--background)] p-3 text-center">
          <p className="mono text-base font-bold text-[var(--ink)]">{target != null ? `${target.toFixed(1)}x` : "—"}</p>
          <p className="text-[11px] text-[var(--muted)]">EV / EBITDA</p>
        </div>
        <div className="rounded-lg bg-[var(--background)] p-3 text-center">
          <p className="mono text-base font-bold text-[var(--ink)]">{pe != null ? `${pe.toFixed(1)}x` : "—"}</p>
          <p className="text-[11px] text-[var(--muted)]">P / E (latest)</p>
        </div>
        <div className="rounded-lg bg-[var(--background)] p-3 text-center">
          <p className="mono text-base font-bold text-[var(--ink)]">{netMargin != null ? `${(netMargin * 100).toFixed(1)}%` : "—"}</p>
          <p className="text-[11px] text-[var(--muted)]">Net Margin</p>
        </div>
      </div>

      {low != null && high != null && target != null && (
        <div className="mb-5">
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]">
            10-Yr EV/EBITDA Range
          </p>
          <div className="relative h-1.5 rounded-full bg-[var(--border)]">
            {markerPct != null && (
              <div
                aria-hidden
                className="absolute top-1/2 h-3 w-3 -translate-y-1/2 rounded-full border-2 border-white bg-[var(--accent)]"
                style={{ left: `calc(${Math.min(Math.max(markerPct, 0), 100)}% - 6px)` }}
              />
            )}
          </div>
          <div className="mt-1 flex justify-between text-[11px] text-[var(--muted)]">
            <span>Low {low.toFixed(1)}x</span>
            <span>Current {target.toFixed(1)}x</span>
            <span>High {high.toFixed(1)}x</span>
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={onOpen}
        className="h-[42px] w-full rounded-lg bg-[var(--accent)] text-sm font-semibold text-white hover:opacity-90"
      >
        Open {PREVIEW_TICKER} Model →
      </button>
    </div>
  );
}

export function ValuationExplorer() {
  const [tickerInput, setTickerInput] = useState("");
  const [data, setData] = useState<ValuationPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<TabKey>("financials");

  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [inputFocused, setInputFocused] = useState(false);
  const debounceRef = useRef<number | null>(null);
  const searchBoxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (debounceRef.current) window.clearTimeout(debounceRef.current);
    debounceRef.current = window.setTimeout(async () => {
      if (!tickerInput.trim()) {
        setSuggestions([]);
        return;
      }
      try {
        const res = await fetch(`/api/ticker-search?q=${encodeURIComponent(tickerInput)}`);
        const json = await res.json();
        setSuggestions(json.results ?? []);
      } catch {
        setSuggestions([]);
      }
    }, 250);
    return () => {
      if (debounceRef.current) window.clearTimeout(debounceRef.current);
    };
  }, [tickerInput]);

  // Click-outside-to-close instead of an onBlur timer — more robust, and
  // doesn't race against a suggestion's own click handler.
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setInputFocused(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const dropdownVisible = inputFocused && suggestions.length > 0;

  async function search(symbol?: string) {
    const target = (symbol ?? tickerInput).trim().toUpperCase();
    if (!target) return;
    setTickerInput(target);
    setInputFocused(false);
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
      {!data && (
        <div className="grid gap-10 py-10 sm:grid-cols-[1.35fr_1fr] sm:items-center">
          <div>
            <p className="mb-3 text-xs font-semibold uppercase tracking-[0.1em] text-[var(--muted)]">
              Institutional Fundamentals &amp; Comps
            </p>
            <h1 className="serif mb-3 text-[40px] font-bold leading-tight text-[var(--ink)]">Valuation</h1>
            <p className="mb-7 max-w-[540px] text-[15.5px] leading-[1.6] text-[var(--muted)]">
              Direct SEC filing data, standardized financials, and comps-based valuation models
              for US-listed equities.
            </p>

            <div ref={searchBoxRef} className="relative w-full max-w-[600px]">
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <svg
                    aria-hidden
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted)]"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={2}
                  >
                    <circle cx="11" cy="11" r="7" />
                    <path d="m20 20-3.5-3.5" />
                  </svg>
                  <input
                    value={tickerInput}
                    onChange={(e) => setTickerInput(e.target.value.toUpperCase())}
                    onFocus={() => setInputFocused(true)}
                    onKeyDown={(e) => e.key === "Enter" && search()}
                    placeholder="Search by US ticker or company name (e.g., AAPL, Microsoft)…"
                    className="mono h-12 w-full rounded-[10px] border border-[var(--border)] bg-[var(--panel)] pl-10 pr-3 text-sm uppercase text-[var(--ink)] placeholder:normal-case placeholder:text-[var(--muted)]"
                  />
                  {dropdownVisible && (
                    <div className="card-soft absolute left-0 right-0 top-full z-10 mt-1 overflow-hidden bg-[var(--panel)] text-left shadow-[0_10px_25px_rgba(15,23,42,0.1)]">
                      {suggestions.map((s) => (
                        <button
                          key={s.ticker}
                          type="button"
                          onMouseDown={(e) => {
                            // fires before the input's blur, so the click
                            // reliably registers instead of racing a
                            // close-on-blur handler
                            e.preventDefault();
                            search(s.ticker);
                          }}
                          className="flex w-full items-center gap-2 px-4 py-2.5 text-left hover:bg-[var(--panel-hover)]"
                        >
                          <span className="mono rounded bg-[var(--panel-hover)] px-1.5 py-0.5 text-xs font-semibold text-[var(--accent)]">
                            {s.ticker}
                          </span>
                          <span className="truncate text-sm text-[var(--ink)]">{s.name}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => search()}
                  disabled={loading}
                  className="h-12 rounded-[10px] bg-[var(--accent)] px-5 text-sm font-semibold text-white shadow-sm hover:opacity-90 disabled:opacity-50"
                >
                  {loading ? "Loading…" : "Search"}
                </button>
              </div>
            </div>
            <p className="mt-3 max-w-md text-[12.5px] text-[var(--muted)]">
              Coverage: US-listed public companies via official SEC EDGAR filings (10-K).
              Standardized &amp; unadjusted as-reported data.
            </p>
            {error && <p className="mt-2 text-sm text-[var(--down)]">{error}</p>}

            <div className="mt-7 flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
                Popular
              </span>
              {POPULAR_TICKERS.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => search(t)}
                  className="mono rounded-full border border-[var(--border-strong)] bg-[var(--panel)] px-3 py-1 text-xs text-[var(--ink)] hover:bg-[var(--accent)] hover:text-white"
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          <ModelOutputPreview onOpen={() => search(PREVIEW_TICKER)} />
        </div>
      )}

      {!data && !loading && (
        <div className="flex flex-col gap-12 pt-4">
          <section>
            <div className="grid gap-4 sm:grid-cols-3">
              {CAPABILITIES.map((c) => (
                <div key={c.title} className="card-soft card-hover bg-[var(--panel)] p-6 leading-[1.6]">
                  <CapabilityIcon kind={c.icon} />
                  <h3 className="mb-2 mt-3 text-sm font-semibold text-[var(--ink)]">{c.title}</h3>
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
                  className="card-soft card-hover flex flex-col items-start gap-2 bg-[var(--panel)] p-6 text-left leading-[1.6]"
                >
                  <div className="flex items-baseline gap-2">
                    <span className="mono text-sm font-semibold text-[var(--ink)]">{r.ticker}</span>
                    <span className="text-sm text-[var(--muted)]">{r.name}</span>
                  </div>
                  <span className="rounded-full bg-[var(--panel-hover)] px-2.5 py-0.5 text-xs text-[var(--muted)]">
                    Sector: {r.sector}
                  </span>
                  <span className="text-xs text-[var(--muted)]">Industry: {r.industry}</span>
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
        <div className="mt-8 flex flex-col gap-4">
          <div className="skeleton h-20 w-full" />
          <div className="skeleton h-10 w-2/3" />
          <div className="skeleton h-64 w-full" />
        </div>
      )}

      {data && (
        <div className="fade-in-up">
          <div className="card-soft mb-8 grid gap-6 bg-[var(--panel)] p-6 sm:grid-cols-2">
            {/* Left half: identity + business description */}
            <div>
              <div className="mb-3 flex items-start gap-4">
                <LogoOrMonogram ticker={data.ticker} companyName={data.companyName} />
                <div>
                  <div className="flex items-baseline gap-3">
                    <h2 className="serif text-xl font-semibold text-[var(--ink)]">{data.companyName}</h2>
                    <span className="mono text-sm text-[var(--muted)]">{data.ticker}</span>
                  </div>
                  {data.currentPrice != null && (
                    <span className="mono text-sm text-[var(--ink)]">${data.currentPrice.toFixed(2)}</span>
                  )}
                </div>
              </div>
              {data.description && (
                <p className="text-sm leading-relaxed text-[var(--muted)]">{data.description}</p>
              )}
              {data.warnings.map((w, i) => (
                <p key={i} className="mt-2 text-xs text-[var(--muted)]">
                  {w}
                </p>
              ))}
            </div>

            {/* Right half: classification + KPIs on top, price trend below */}
            <div className="flex flex-col gap-4">
              <div>
                <div className="mb-3 flex flex-wrap gap-2">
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
                <div className="grid grid-cols-4 gap-2">
                  <KpiTile label="P / E" value={fmtMultiple(lastValue(data.historicalMultiples.pe))} />
                  <KpiTile label="P / S" value={fmtMultiple(lastValue(data.historicalMultiples.ps))} />
                  <KpiTile
                    label="Market Cap"
                    value={fmtMarketCap(
                      data.currentPrice != null
                        ? data.currentPrice * (lastValue(data.series.dilutedShares) ?? 0) || null
                        : null
                    )}
                  />
                  <KpiTile label="Beta (2Y)" value={data.beta != null ? data.beta.toFixed(2) : "—"} />
                </div>
              </div>
              <div className="flex-1 border border-[var(--border)] bg-[var(--background)] p-2">
                {data.priceHistory.length > 0 ? (
                  <SingleLineChart
                    data={data.priceHistory.map((p) => ({ time: p.date, value: p.close }))}
                    color={CHART_BLUE}
                    height={140}
                  />
                ) : (
                  <div className="flex h-[140px] items-center justify-center text-xs text-[var(--muted)]">
                    Price history unavailable
                  </div>
                )}
              </div>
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
