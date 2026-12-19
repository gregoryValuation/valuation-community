"use client";

import { useEffect, useRef, useState } from "react";
import type { ValuationPayload } from "./types";
import { FinancialsTab } from "./financials-tab";
import { AnalysisTab } from "./analysis-tab";
import { CompsTab } from "./comps-tab";
import { SingleLineChart, CHART_BLUE } from "./trend-chart";
import { MacroPanel } from "./macro-panel";
import { BenchmarkTable } from "./benchmark-table";
import { SectorMultiplesTable } from "./sector-multiples-table";
import { SLATE } from "./slate-theme";
import { scrollToValuationWorkspace } from "@/components/cover";

type TabKey = "financials" | "analysis" | "comps";
type Suggestion = { ticker: string; name: string };

const RECENT_STORAGE_KEY = "valuation_recent_tickers";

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

  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [expandBucket, setExpandBucket] = useState<string | null>(null);
  const [expandSignal, setExpandSignal] = useState(0);
  // Lazy initializer (not an effect) — only needs to run once, reading
  // localStorage synchronously during the initial client render.
  const [recentTickers, setRecentTickers] = useState<string[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      const stored = window.localStorage.getItem(RECENT_STORAGE_KEY);
      return stored ? JSON.parse(stored) : [];
    } catch {
      return [];
    }
  });
  const debounceRef = useRef<number | null>(null);
  const searchBoxRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  function recordRecent(t: string) {
    setRecentTickers((cur) => {
      const next = [t, ...cur.filter((x) => x !== t)].slice(0, 6);
      try {
        window.localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore quota/availability issues — recents are a nicety, not critical
      }
      return next;
    });
  }

  function selectSectorChip(bucket: string) {
    setExpandBucket(bucket);
    setExpandSignal((n) => n + 1);
    document.getElementById("sectors")?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  function removeRecent(t: string) {
    setRecentTickers((cur) => {
      const next = cur.filter((x) => x !== t);
      try {
        window.localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore quota/availability issues — recents are a nicety, not critical
      }
      return next;
    });
  }

  // "/" or Cmd+K/Ctrl+K focuses the search box from anywhere on the page,
  // matching the convention most research tools (and this site's own
  // feel) use for a quick-jump search.
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      const typing = target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable);
      if ((e.key === "/" && !typing) || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k")) {
        e.preventDefault();
        // The input sits below the homepage's full-viewport cover until
        // you scroll past it — focusing it alone was a silent no-op from
        // the user's perspective since nothing visibly happened.
        scrollToValuationWorkspace();
        window.setTimeout(() => searchInputRef.current?.focus(), 520);
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, []);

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
  // doesn't race against a suggestion's own click handler. Closes by
  // clearing `suggestions` (not a separate focus flag) so re-typing in an
  // already-focused box (e.g. right after picking a result) reliably
  // reopens the dropdown instead of needing a re-click to "reactivate" it.
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setSuggestions([]);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const dropdownVisible = suggestions.length > 0;

  async function search(symbol?: string) {
    const target = (symbol ?? tickerInput).trim().toUpperCase();
    if (!target) return;
    // Re-"searching" the company already on screen (e.g. an accidental
    // double-submit, or a suggestions-dropdown click landing on the same
    // ticker) would otherwise re-fetch and reset `tab` back to
    // Financials — a jarring reset with no actual change to show for it.
    if (data && target === data.ticker) {
      setTickerInput(target);
      setSuggestions([]);
      return;
    }
    setTickerInput(target);
    setSuggestions([]);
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
      recordRecent(target);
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
        <div className="grid gap-8 py-8 sm:grid-cols-[1.35fr_1fr] sm:items-start">
          <div>
            <div className="mb-3 flex items-center gap-2.5">
              <span aria-hidden className="inline-block h-1.5 w-1.5 rounded-full bg-[var(--up)]" />
              <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[var(--muted)]">
                US Market Valuation Workspace
              </span>
            </div>
            <h1 className="serif mb-2 text-[32px] sm:text-[38px] font-semibold leading-[1.12] tracking-tight text-[var(--ink)]">
              Search any company.
              <br />
              Or start from a sector.
            </h1>
            <p className="mb-5 max-w-xl text-sm leading-relaxed text-[var(--muted)]">
              Standardized 10-year SEC 10-K financials, automated tear sheets, and live comps — individual companies
              open only when you search or drill into a sector.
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
                    id="ticker-input"
                    ref={searchInputRef}
                    value={tickerInput}
                    onChange={(e) => setTickerInput(e.target.value.toUpperCase())}
                    onKeyDown={(e) => e.key === "Enter" && search()}
                    placeholder="Search by US ticker or company name…"
                    className="mono h-11 w-full rounded-md border border-[var(--border)] bg-[var(--panel)] pl-10 pr-16 text-sm uppercase text-[var(--ink)] placeholder:normal-case placeholder:text-[var(--muted)]"
                  />
                  <span
                    aria-hidden
                    className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 rounded border px-1.5 py-0.5 text-[10px] font-semibold normal-case"
                    style={{ borderColor: SLATE.cardBorder, color: SLATE.headerDate }}
                  >
                    /
                  </span>
                  {dropdownVisible && (
                    <div className="card-soft absolute left-0 right-0 top-full z-10 mt-1 max-h-72 overflow-y-auto bg-[var(--panel)] text-left shadow-[0_10px_25px_rgba(15,23,42,0.1)]">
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
                  className="h-11 rounded-md bg-[var(--accent)] px-5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
                >
                  {loading ? "Loading…" : "Search"}
                </button>
              </div>
            </div>
            {error && <p className="mt-3 text-sm text-[var(--down)]">{error}</p>}

            {recentTickers.length > 0 && (
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                  Recent
                </span>
                {recentTickers.map((t) => (
                  <span
                    key={t}
                    className="mono flex items-center gap-1.5 rounded-full border border-[var(--border-strong)] bg-[var(--panel)] pl-3 pr-2 py-1 text-xs text-[var(--ink)]"
                  >
                    <button type="button" onClick={() => search(t)} className="hover:text-[var(--accent)]">
                      {t}
                    </button>
                    <button
                      type="button"
                      onClick={() => removeRecent(t)}
                      className="text-[var(--muted)] hover:text-[var(--down)]"
                      aria-label={`Remove ${t} from recent`}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}

            <div className="mt-4 flex flex-wrap items-center gap-2 text-xs">
              <span className="text-[var(--muted)]">Explore sector:</span>
              {[
                ["Technology", "technology"],
                ["Financials", "financials"],
                ["Health Care", "healthcare"],
                ["Consumer", "consumer"],
                ["Industrials", "industrials"],
                ["Energy", "energy"],
              ].map(([label, bucket]) => (
                <button
                  key={bucket}
                  type="button"
                  onClick={() => selectSectorChip(bucket)}
                  className="rounded-lg border border-[var(--border)] bg-[var(--panel)] px-2.5 py-1 text-[var(--ink)] hover:border-[var(--accent)] hover:bg-[var(--panel-hover)]"
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <MacroPanel />
        </div>
      )}

      {!data && !loading && (
        <div className="flex flex-col gap-8 pt-2">
          <section>
            <div className="mb-3 flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider" style={{ color: SLATE.headerDate }}>
                Sector Bellwethers
              </span>
              <span className="text-[11px]" style={{ color: SLATE.headerDate }}>
                Click a row to open its full model
              </span>
            </div>
            <BenchmarkTable onSelect={(t) => search(t)} />
          </section>

          <section id="sectors">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider" style={{ color: SLATE.headerDate }}>
                Sector Valuation Multiples
              </span>
            </div>
            <SectorMultiplesTable onSelect={(t) => search(t)} expandBucket={expandBucket} expandSignal={expandSignal} />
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
          <div ref={searchBoxRef} className="relative mb-4 w-full max-w-sm">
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
              onKeyDown={(e) => e.key === "Enter" && search()}
              placeholder="Search another company…"
              className="mono h-10 w-full rounded-lg border border-[var(--border)] bg-[var(--panel)] pl-9 pr-3 text-sm uppercase text-[var(--ink)] placeholder:normal-case placeholder:text-[var(--muted)]"
            />
            {dropdownVisible && (
              <div className="card-soft absolute left-0 right-0 top-full z-10 mt-1 max-h-72 overflow-y-auto bg-[var(--panel)] text-left shadow-[0_10px_25px_rgba(15,23,42,0.1)]">
                {suggestions.map((s) => (
                  <button
                    key={s.ticker}
                    type="button"
                    onMouseDown={(e) => {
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
              <div className="flex min-h-[140px] flex-1 flex-col border border-[var(--border)] bg-[var(--background)] p-2">
                {data.priceHistory.length > 0 ? (
                  <SingleLineChart
                    data={data.priceHistory.map((p) => ({ time: p.date, value: p.close }))}
                    color={CHART_BLUE}
                    autoSize
                  />
                ) : (
                  <div className="flex flex-1 items-center justify-center text-xs text-[var(--muted)]">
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

          {tab === "financials" && <FinancialsTab ticker={data.ticker} series={data.series} allFacts={data.allFacts} />}
          {tab === "analysis" && (
            <AnalysisTab
              ticker={data.ticker}
              series={data.series}
              ratios={data.ratios}
              costWaterfall={data.costWaterfall}
              historicalMultiples={data.historicalMultiples}
              returnsAndLeverage={data.returnsAndLeverage}
            />
          )}
          {tab === "comps" && (
            <CompsTab
              key={data.ticker}
              targetTicker={data.ticker}
              targetIndustry={data.industry}
              targetSector={data.sector}
              targetMarketCap={
                data.currentPrice != null
                  ? data.currentPrice * (lastValue(data.series.dilutedShares) ?? 0) || null
                  : null
              }
            />
          )}
        </div>
      )}
    </div>
  );
}
