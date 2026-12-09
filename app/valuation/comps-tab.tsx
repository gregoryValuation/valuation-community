"use client";

import { useEffect, useRef, useState } from "react";
import type { CompSnapshot } from "./types";
import { SLATE } from "./slate-theme";
import { ImpliedPriceRangeChart } from "./implied-price-range-chart";

type MetricKey = "pe" | "evToEbitda" | "pFcf" | "evToEbit" | "evToSales" | "pb" | "ps";

const METRICS: { key: MetricKey; label: string; driver: keyof CompSnapshot; bridged: boolean }[] = [
  { key: "pe", label: "P/E", driver: "eps", bridged: false },
  { key: "evToEbitda", label: "EV/EBITDA", driver: "ebitdaPerShare", bridged: true },
  { key: "pFcf", label: "P/FCF", driver: "fcfPerShare", bridged: false },
  { key: "evToEbit", label: "EV/EBIT", driver: "ebitPerShare", bridged: true },
  { key: "evToSales", label: "EV/Sales", driver: "salesPerShare", bridged: true },
  { key: "pb", label: "P/B", driver: "bvps", bridged: false },
  { key: "ps", label: "P/S", driver: "salesPerShare", bridged: false },
];
const DEFAULT_METRICS: MetricKey[] = ["pe", "evToEbitda", "pFcf"];

type Suggestion = { ticker: string; name: string };
type SmartSuggestion = { ticker: string; companyName: string; marketCap: number | null };

type StatKey = "min" | "p25" | "median" | "mean" | "p75" | "max";
const STAT_OPTIONS: { key: StatKey; label: string }[] = [
  { key: "min", label: "Min" },
  { key: "p25", label: "25th Pctl" },
  { key: "median", label: "Median" },
  { key: "mean", label: "Mean" },
  { key: "p75", label: "75th Pctl" },
  { key: "max", label: "Max" },
];

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 1) return sorted[0];
  const idx = (p / 100) * (sorted.length - 1);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

type Stats = { min: number | null; p25: number | null; median: number | null; mean: number | null; p75: number | null; max: number | null };

function stats(values: (number | null)[]): Stats {
  const v = values.filter((x): x is number => x != null).sort((a, b) => a - b);
  if (v.length === 0) return { min: null, p25: null, median: null, mean: null, p75: null, max: null };
  const meanVal = v.reduce((s, x) => s + x, 0) / v.length;
  return { min: v[0], p25: percentile(v, 25), median: percentile(v, 50), mean: meanVal, p75: percentile(v, 75), max: v[v.length - 1] };
}

function fmtMultiple(v: number | null): string {
  return v == null ? "—" : `${v.toFixed(1)}x`;
}
function fmtMarketCap(v: number | null): string {
  if (v == null) return "market cap n/a";
  if (v >= 1e12) return `$${(v / 1e12).toFixed(2)}T`;
  if (v >= 1e9) return `$${(v / 1e9).toFixed(1)}B`;
  if (v >= 1e6) return `$${(v / 1e6).toFixed(1)}M`;
  return `$${v.toFixed(0)}`;
}

const TABULAR = { fontVariantNumeric: "tabular-nums" as const };

export function CompsTab({
  targetTicker,
  targetIndustry,
  targetSector,
  targetMarketCap,
}: {
  targetTicker: string;
  targetIndustry: string | null;
  targetSector: string | null;
  targetMarketCap: number | null;
}) {
  const [compTickers, setCompTickers] = useState<string[]>([]);
  const [selectedMetrics, setSelectedMetrics] = useState<Set<MetricKey>>(new Set(DEFAULT_METRICS));
  // Shared across both tables below: which peer stat is "the" reference
  // (Comps table's summary row) and feeds "Your Multiple"'s default value
  // in the Implied Valuation panel, when the user hasn't typed one in.
  const [statMode, setStatMode] = useState<StatKey>("median");
  const [yourMultiples, setYourMultiples] = useState<Partial<Record<MetricKey, number | null>>>({});
  const [target, setTarget] = useState<CompSnapshot | null>(null);
  const [comps, setComps] = useState<CompSnapshot[]>([]);
  const [failedComps, setFailedComps] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [smartSuggestions, setSmartSuggestions] = useState<SmartSuggestion[] | null>(null);

  const [searchInput, setSearchInput] = useState("");
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const debounceRef = useRef<number | null>(null);
  const searchBoxRef = useRef<HTMLDivElement>(null);

  // Smarter peer suggestions (market-cap + NASDAQ-industry filtered),
  // fetched once per target company. No separate "suggested peers" shelf
  // — these become the selected peer set directly, the moment the tab
  // opens, so there's always something in both the card grid and the
  // table with no manual step.
  useEffect(() => {
    let cancelled = false;
    const id = window.setTimeout(() => {
      const params = new URLSearchParams({ ticker: targetTicker });
      if (targetIndustry) params.set("industry", targetIndustry);
      if (targetSector) params.set("sector", targetSector);
      if (targetMarketCap != null) params.set("marketCap", String(targetMarketCap));
      fetch(`/api/comps/suggestions?${params.toString()}`)
        .then((res) => (res.ok ? res.json() : { suggestions: [] }))
        .then((json) => {
          if (cancelled) return;
          const list: SmartSuggestion[] = json.suggestions ?? [];
          setSmartSuggestions(list);
          setCompTickers((cur) => (cur.length === 0 ? list.slice(0, 4).map((s) => s.ticker) : cur));
        })
        .catch(() => {
          if (!cancelled) setSmartSuggestions([]);
        });
    }, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetTicker]);

  // Reactive instead of a "Run Comps" button — recomputes whenever the
  // peer list changes, debounced so adding several peers quickly doesn't
  // fire a request per keystroke. The Peer Group cards above are the only
  // place that mutates compTickers; everything below just renders it.
  useEffect(() => {
    const id = window.setTimeout(
      async () => {
        if (compTickers.length === 0) {
          setTarget(null);
          setComps([]);
          setFailedComps([]);
          return;
        }
        setLoading(true);
        setError(null);
        try {
          const res = await fetch("/api/comps", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ targetTicker, compTickers }),
          });
          const data = await res.json();
          if (!res.ok) {
            setError(data.error ?? "Something went wrong.");
            return;
          }
          setTarget(data.target);
          setComps(data.comps);
          setFailedComps(data.failedComps ?? []);
        } catch {
          setError("Network error — please try again.");
        } finally {
          setLoading(false);
        }
      },
      compTickers.length === 0 ? 0 : 300
    );
    return () => window.clearTimeout(id);
  }, [targetTicker, compTickers]);

  // Ticker/company-name autocomplete for adding a peer — same debounced
  // search + click-outside-close pattern as the main Valuation search box.
  useEffect(() => {
    if (debounceRef.current) window.clearTimeout(debounceRef.current);
    debounceRef.current = window.setTimeout(async () => {
      if (!searchInput.trim()) {
        setSuggestions([]);
        return;
      }
      try {
        const res = await fetch(`/api/ticker-search?q=${encodeURIComponent(searchInput)}`);
        const json = await res.json();
        setSuggestions(json.results ?? []);
      } catch {
        setSuggestions([]);
      }
    }, 250);
    return () => {
      if (debounceRef.current) window.clearTimeout(debounceRef.current);
    };
  }, [searchInput]);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setSuggestions([]);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  function addComp(ticker: string) {
    const t = ticker.trim().toUpperCase();
    if (!t || t === targetTicker.toUpperCase() || compTickers.includes(t)) return;
    setCompTickers([...compTickers, t]);
    setSearchInput("");
    setSuggestions([]);
  }
  function removeComp(t: string) {
    setCompTickers(compTickers.filter((c) => c !== t));
  }
  function toggleMetric(key: MetricKey) {
    const next = new Set(selectedMetrics);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    setSelectedMetrics(next);
  }

  const dropdownVisible = suggestions.length > 0;
  const compInfo = new Map(comps.map((c) => [c.ticker, c]));
  const suggestionInfo = new Map((smartSuggestions ?? []).map((s) => [s.ticker, s]));
  const activeMetrics = METRICS.filter((m) => selectedMetrics.has(m.key));

  const impliedRows = activeMetrics.map((m) => {
    const s = stats(comps.map((c) => c[m.key] as number | null));
    const recommended = s[statMode];
    const yourMultiple = yourMultiples[m.key] ?? recommended;
    const driverValue = target ? (target[m.driver] as number | null) : null;
    let impliedPrice: number | null = null;
    if (yourMultiple != null && driverValue != null) {
      impliedPrice = yourMultiple * driverValue;
      if (m.bridged && target?.bridgePerShare != null) impliedPrice -= target.bridgePerShare;
    }
    return { ...m, stats: s, yourMultiple, impliedPrice };
  });

  const sortedImplied = impliedRows
    .map((r) => r.impliedPrice)
    .filter((p): p is number => p != null)
    .sort((a, b) => a - b);
  const impliedLow = sortedImplied.length > 0 ? sortedImplied[0] : null;
  const impliedHigh = sortedImplied.length > 0 ? sortedImplied[sortedImplied.length - 1] : null;
  const impliedMedian = sortedImplied.length > 0 ? percentile(sortedImplied, 50) : null;
  const rangeBasisLabel = `${activeMetrics.length} metric${activeMetrics.length === 1 ? "" : "s"} · ${
    STAT_OPTIONS.find((o) => o.key === statMode)?.label
  }`;

  return (
    <div>
      <p className="mb-5 text-sm text-[var(--muted)]">
        All multiples are LTM (trailing twelve months, from each company&apos;s latest 10-K).
      </p>

      {/* Peer Group — the only place that adds/removes companies */}
      <div
        className="mb-5 overflow-hidden rounded-md bg-white"
        style={{ border: `1px solid ${SLATE.cardBorder}` }}
      >
        <div className="flex flex-wrap items-center gap-3 px-4 py-2.5" style={{ borderBottom: `1px solid ${SLATE.headerDivider}` }}>
          <div className="flex items-center gap-2">
            <span style={{ color: SLATE.titleText, fontSize: 13, fontWeight: 600 }}>Peer Group</span>
            <span
              className="rounded-full px-2 py-0.5 text-[10px] font-semibold"
              style={{ background: SLATE.unitBadgeBg, color: SLATE.unitBadgeText }}
            >
              {compTickers.length} SELECTED
            </span>
          </div>

          <div ref={searchBoxRef} className="relative min-w-[220px] flex-1">
            <input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && suggestions[0] && addComp(suggestions[0].ticker)}
              placeholder="Search ticker or company (e.g. MSFT)..."
              className="w-full rounded-md border px-3 py-1.5 text-sm text-[var(--ink)] placeholder:text-[var(--muted)]"
              style={{ borderColor: SLATE.cardBorder }}
            />
            {dropdownVisible && (
              <div
                className="absolute left-0 right-0 top-full z-10 mt-1 overflow-hidden rounded-md bg-white text-left shadow-[0_10px_25px_rgba(15,23,42,0.1)]"
                style={{ border: `1px solid ${SLATE.cardBorder}` }}
              >
                {suggestions.map((s) => (
                  <button
                    key={s.ticker}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      addComp(s.ticker);
                    }}
                    className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-[#f8fafc]"
                  >
                    <span className="mono rounded bg-[#f1f5f9] px-1.5 py-0.5 text-xs font-semibold" style={{ color: SLATE.titleText }}>
                      {s.ticker}
                    </span>
                    <span className="truncate text-sm" style={{ color: SLATE.bodyText }}>
                      {s.name}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setCompTickers((smartSuggestions ?? []).slice(0, 4).map((s) => s.ticker))}
              className="text-xs font-semibold text-[var(--muted)] hover:text-[var(--accent)]"
            >
              Reset
            </button>
            <button
              type="button"
              onClick={() => setCompTickers([])}
              className="text-xs font-semibold text-[var(--muted)] hover:text-[var(--down)]"
            >
              Clear all
            </button>
          </div>
        </div>

        {compTickers.length > 0 && (
          <div className="grid grid-cols-2 gap-2 p-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {compTickers.map((t) => {
              const live = compInfo.get(t);
              const suggested = suggestionInfo.get(t);
              const name = live?.companyName ?? suggested?.companyName ?? t;
              const cap = live?.marketCap ?? suggested?.marketCap ?? null;
              return (
                <div
                  key={t}
                  className="flex flex-col justify-center rounded-md px-2.5 py-1.5"
                  style={{ border: `1px solid ${SLATE.cardBorder}`, height: 56 }}
                >
                  <div className="flex items-center justify-between">
                    <span className="mono text-sm font-bold" style={{ color: SLATE.titleText }}>
                      {t}
                    </span>
                    <button
                      type="button"
                      onClick={() => removeComp(t)}
                      className="leading-none text-[var(--muted)] hover:text-[var(--down)]"
                      aria-label={`Remove ${t}`}
                    >
                      ×
                    </button>
                  </div>
                  <p className="truncate text-[11px]" style={{ color: SLATE.headerDate }}>
                    {name} · {fmtMarketCap(cap)}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {error && <p className="mb-5 text-sm text-[var(--down)]">{error}</p>}
      {failedComps.length > 0 && (
        <p className="mb-5 text-sm text-[var(--down)]">Couldn&apos;t resolve: {failedComps.join(", ")}</p>
      )}

      {/* Table parameter bar */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {METRICS.map((m) => {
            const active = selectedMetrics.has(m.key);
            return (
              <button
                key={m.key}
                type="button"
                onClick={() => toggleMetric(m.key)}
                className="rounded-full px-3 py-1 text-xs font-semibold"
                style={{
                  background: active ? "var(--accent)" : "#ffffff",
                  color: active ? "#ffffff" : SLATE.bodyText,
                  border: `1px solid ${active ? "var(--accent)" : SLATE.cardBorder}`,
                }}
              >
                {m.label}
              </button>
            );
          })}
        </div>
        <div className="flex overflow-hidden rounded-full" style={{ border: `1px solid ${SLATE.cardBorder}` }}>
          {STAT_OPTIONS.map((opt) => (
            <button
              key={opt.key}
              type="button"
              onClick={() => setStatMode(opt.key)}
              className="whitespace-nowrap px-3 py-1 text-xs font-semibold"
              style={{
                background: statMode === opt.key ? "var(--accent)" : "#ffffff",
                color: statMode === opt.key ? "#ffffff" : SLATE.bodyText,
              }}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Comps table — purely a passive view of the Peer Group above */}
      <div className="overflow-hidden rounded-md bg-white" style={{ border: `1px solid ${SLATE.cardBorder}` }}>
        {compTickers.length === 0 && smartSuggestions === null ? (
          <div className="flex flex-col gap-2 p-4">
            {[0, 1, 2].map((i) => (
              <div key={i} className="skeleton h-6 w-full" />
            ))}
          </div>
        ) : compTickers.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm" style={{ color: SLATE.headerDate }}>
            No peers selected. Search above or click Reset to load default peers.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse text-sm" style={{ color: SLATE.bodyText }}>
              <thead>
                <tr>
                  <th className="px-4 py-2 text-left text-[11px] font-semibold" style={{ color: SLATE.headerDate, borderBottom: `1px solid ${SLATE.headerDivider}` }}>
                    Company
                  </th>
                  <th className="whitespace-nowrap px-3 py-2 text-right text-[11px] font-semibold" style={{ color: SLATE.headerDate, borderBottom: `1px solid ${SLATE.headerDivider}`, ...TABULAR }}>
                    Market Cap
                  </th>
                  {activeMetrics.map((m) => (
                    <th
                      key={m.key}
                      className="whitespace-nowrap px-3 py-2 text-right text-[11px] font-semibold"
                      style={{ color: SLATE.headerDate, borderBottom: `1px solid ${SLATE.headerDivider}`, ...TABULAR }}
                    >
                      {m.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {loading && !target && (
                  <tr>
                    <td colSpan={2 + activeMetrics.length} className="px-4 py-3">
                      <div className="skeleton h-5 w-full" />
                    </td>
                  </tr>
                )}
                {target && (
                  <tr style={{ background: SLATE.openBg }}>
                    <td className="px-4 py-2 font-semibold" style={{ color: SLATE.titleText, borderBottom: `1px solid ${SLATE.rowDivider}` }}>
                      <span className="mono">{target.ticker}</span> {target.companyName}
                    </td>
                    <td className="px-3 py-2 text-right font-semibold" style={{ color: SLATE.titleText, borderBottom: `1px solid ${SLATE.rowDivider}`, ...TABULAR }}>
                      {fmtMarketCap(target.marketCap)}
                    </td>
                    {activeMetrics.map((m) => (
                      <td key={m.key} className="px-3 py-2 text-right font-semibold" style={{ color: SLATE.titleText, borderBottom: `1px solid ${SLATE.rowDivider}`, ...TABULAR }}>
                        {fmtMultiple(target[m.key] as number | null)}
                      </td>
                    ))}
                  </tr>
                )}
                {comps.map((c) => (
                  <tr key={c.ticker} className="hover:bg-[#f8fafc]">
                    <td className="px-4 py-2" style={{ borderBottom: `1px solid ${SLATE.rowDivider}` }}>
                      <span className="mono font-semibold" style={{ color: SLATE.titleText }}>
                        {c.ticker}
                      </span>{" "}
                      {c.companyName}
                    </td>
                    <td className="px-3 py-2 text-right" style={{ borderBottom: `1px solid ${SLATE.rowDivider}`, ...TABULAR }}>
                      {fmtMarketCap(c.marketCap)}
                    </td>
                    {activeMetrics.map((m) => (
                      <td key={m.key} className="px-3 py-2 text-right" style={{ borderBottom: `1px solid ${SLATE.rowDivider}`, ...TABULAR }}>
                        {fmtMultiple(c[m.key] as number | null)}
                      </td>
                    ))}
                  </tr>
                ))}
                {comps.length > 0 && (
                  <tr style={{ background: SLATE.summaryBg }}>
                    <td
                      className="px-4 py-2 font-semibold"
                      style={{ color: SLATE.titleText, borderTop: `1px solid ${SLATE.summaryBorderTop}` }}
                    >
                      Peer {STAT_OPTIONS.find((o) => o.key === statMode)?.label}
                    </td>
                    <td style={{ borderTop: `1px solid ${SLATE.summaryBorderTop}` }} />
                    {activeMetrics.map((m) => (
                      <td
                        key={m.key}
                        className="px-3 py-2 text-right font-semibold"
                        style={{ color: SLATE.titleText, borderTop: `1px solid ${SLATE.summaryBorderTop}`, ...TABULAR }}
                      >
                        {fmtMultiple(stats(comps.map((c) => c[m.key] as number | null))[statMode])}
                      </td>
                    ))}
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Implied Valuation — per-metric peer spread (Min/25th/Median/Mean/
          75th/Max) feeding an editable "Your Multiple" and the resulting
          implied share price for the target company. */}
      {target && comps.length > 0 && (
        <div className="mt-6">
          <div className="mb-3">
            <span style={{ color: SLATE.titleText, fontSize: 13, fontWeight: 600 }}>Implied Valuation</span>
          </div>

          <div className="overflow-hidden rounded-md bg-white" style={{ border: `1px solid ${SLATE.cardBorder}` }}>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] border-collapse text-sm" style={{ color: SLATE.bodyText }}>
                <thead>
                  <tr>
                    <th className="px-4 py-2 text-left text-[11px] font-semibold" style={{ color: SLATE.headerDate, borderBottom: `1px solid ${SLATE.headerDivider}` }}>
                      Metric (LTM)
                    </th>
                    {STAT_OPTIONS.map((opt) => (
                      <th
                        key={opt.key}
                        className="whitespace-nowrap px-3 py-2 text-right text-[11px] font-semibold"
                        style={{
                          color: opt.key === statMode ? SLATE.titleText : SLATE.headerDate,
                          borderBottom: `1px solid ${SLATE.headerDivider}`,
                          ...TABULAR,
                        }}
                      >
                        {opt.label}
                      </th>
                    ))}
                    <th className="whitespace-nowrap px-3 py-2 text-right text-[11px] font-semibold" style={{ color: SLATE.headerDate, borderBottom: `1px solid ${SLATE.headerDivider}` }}>
                      Your Multiple
                    </th>
                    <th className="whitespace-nowrap px-3 py-2 text-right text-[11px] font-semibold" style={{ color: SLATE.headerDate, borderBottom: `1px solid ${SLATE.headerDivider}` }}>
                      Implied Price
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {impliedRows.map((r) => (
                    <tr key={r.key} className="hover:bg-[#f8fafc]">
                      <td className="px-4 py-2 font-semibold" style={{ color: SLATE.titleText, borderBottom: `1px solid ${SLATE.rowDivider}` }}>
                        {r.label}
                      </td>
                      {STAT_OPTIONS.map((opt) => (
                        <td
                          key={opt.key}
                          className="px-3 py-2 text-right"
                          style={{
                            borderBottom: `1px solid ${SLATE.rowDivider}`,
                            fontWeight: statMode === opt.key ? 600 : 400,
                            color: statMode === opt.key ? SLATE.titleText : SLATE.bodyText,
                            ...TABULAR,
                          }}
                        >
                          {fmtMultiple(r.stats[opt.key])}
                        </td>
                      ))}
                      <td className="px-3 py-2 text-right" style={{ borderBottom: `1px solid ${SLATE.rowDivider}` }}>
                        <input
                          type="number"
                          step="0.1"
                          value={r.yourMultiple ?? ""}
                          onChange={(e) =>
                            setYourMultiples({
                              ...yourMultiples,
                              [r.key]: e.target.value === "" ? null : Number(e.target.value),
                            })
                          }
                          placeholder="—"
                          className="w-20 rounded border px-2 py-1 text-right"
                          style={{ borderColor: SLATE.cardBorder, color: SLATE.titleText, ...TABULAR }}
                        />
                      </td>
                      <td
                        className="px-3 py-2 text-right font-semibold"
                        style={{ color: SLATE.titleText, borderBottom: `1px solid ${SLATE.rowDivider}`, ...TABULAR }}
                      >
                        {r.impliedPrice == null ? "—" : `$${r.impliedPrice.toFixed(2)}`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <ImpliedPriceRangeChart
            currentPrice={target.price}
            low={impliedLow}
            median={impliedMedian}
            high={impliedHigh}
            basisLabel={rangeBasisLabel}
          />
        </div>
      )}
    </div>
  );
}
