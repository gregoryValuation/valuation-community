"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  createChart,
  LineSeries,
  ColorType,
  type IChartApi,
  type ISeriesApi,
} from "lightweight-charts";
import { computeStats } from "@/lib/backtest";

type HoldingRow = { symbol: string; weightPct: number | null };
type LegRow = { startDate: string; holdings: HoldingRow[] };

type LabResult = {
  dates: string[];
  portfolioIndex: number[];
  benchmarkIndex: number[] | null;
};

type BenchmarkChoice = "" | "SPY" | "ASX200";
type PlayState = "idle" | "playing" | "paused" | "done";

// Validated against the site's light surface (#f5f6f8) via the dataviz
// skill's palette checker — distinct hue + lightness band for CVD safety,
// separate from --accent (which is for UI chrome, not chart series).
const PORTFOLIO_COLOR = "#0d9488";
const BENCHMARK_COLOR = "#d97706";

const TICK_MS = 40;
const MIN_SPEED = 1;
const MAX_SPEED = 365;
const DEFAULT_SPEED = 20;

const PRESETS: { label: string; holdings: HoldingRow[] }[] = [
  {
    label: "US Tech Duo",
    holdings: [
      { symbol: "AAPL", weightPct: 50 },
      { symbol: "MSFT", weightPct: 50 },
    ],
  },
  {
    label: "ASX Blue Chips",
    holdings: [
      { symbol: "CBA.AX", weightPct: 50 },
      { symbol: "BHP.AX", weightPct: 50 },
    ],
  },
  {
    label: "Classic 60/40",
    holdings: [
      { symbol: "SPY", weightPct: 60 },
      { symbol: "IEF", weightPct: 40 },
    ],
  },
];

function isoDate(d: Date) {
  return d.toISOString().slice(0, 10);
}
function yesterday() {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return isoDate(d);
}
function defaultStart() {
  const d = new Date();
  d.setFullYear(d.getFullYear() - 5);
  return isoDate(d);
}
function emptyHoldingRow(): HoldingRow {
  return { symbol: "", weightPct: null };
}
function weightSum(holdings: HoldingRow[]) {
  return holdings.reduce((s, h) => s + (h.weightPct ?? 0), 0);
}
function cloneHoldings(holdings: HoldingRow[]): HoldingRow[] {
  return holdings.map((h) => ({ ...h }));
}
function formatHoldings(holdings: HoldingRow[]) {
  const total = weightSum(holdings) || 100;
  return holdings
    .map((h) => `${h.symbol} ${Math.round(((h.weightPct ?? 0) / total) * 100)}%`)
    .join(" / ");
}

async function fetchLab(legs: LegRow[], benchmark: BenchmarkChoice) {
  // Blank weight inputs are null client-side (so the box starts empty
  // instead of an annoying "0") — sanitize to 0 only at the API boundary.
  const sanitizedLegs = legs.map((leg) => ({
    ...leg,
    holdings: leg.holdings.map((h) => ({ ...h, weightPct: h.weightPct ?? 0 })),
  }));
  const res = await fetch("/api/lab", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ legs: sanitizedLegs, benchmark: benchmark || null }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? "Something went wrong running that.");
  return data as LabResult;
}

type ListingIssue = { message: string; latestDate: string };

/**
 * Checks each holding's actual listing date against `asOfDate` — the
 * backtest engine silently clips its start to "whenever the last ticker
 * IPO'd" otherwise, with no indication anything moved. Surfacing this
 * upfront (before running) instead means the user adjusts on purpose.
 */
async function checkListingDates(
  symbols: string[],
  asOfDate: string
): Promise<ListingIssue | null> {
  try {
    const res = await fetch("/api/lab/listing", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ symbols }),
    });
    const data = await res.json();
    const results = data.results as
      | { raw: string; symbol: string | null; firstTradeDate: string | null }[]
      | undefined;
    if (!results) return null;
    const violators = results.filter((r) => r.firstTradeDate && r.firstTradeDate > asOfDate);
    if (violators.length === 0) return null;
    const worst = violators.reduce((a, b) => (b.firstTradeDate! > a.firstTradeDate! ? b : a));
    return {
      message: `${worst.symbol ?? worst.raw} wasn't listed until ${worst.firstTradeDate} — the portfolio can only start on or after that date.`,
      latestDate: worst.firstTradeDate!,
    };
  } catch {
    return null; // don't block the user on a network hiccup for this check
  }
}

export function PortfolioLab() {
  const [legs, setLegs] = useState<LegRow[]>([
    { startDate: defaultStart(), holdings: [emptyHoldingRow()] },
  ]);
  const [benchmark, setBenchmark] = useState<BenchmarkChoice>("SPY");
  const [result, setResult] = useState<LabResult | null>(null);
  const [playState, setPlayState] = useState<PlayState>("idle");
  const [displayedIndex, setDisplayedIndex] = useState(0);
  const [speed, setSpeed] = useState(DEFAULT_SPEED);
  const [draftHoldings, setDraftHoldings] = useState<HoldingRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [listingIssue, setListingIssue] = useState<ListingIssue | null>(null);
  const [pauseListingIssue, setPauseListingIssue] = useState<string | null>(null);

  const chartContainerRef = useRef<HTMLDivElement>(null);
  const chartApiRef = useRef<IChartApi | null>(null);
  const portfolioSeriesRef = useRef<ISeriesApi<"Line"> | null>(null);
  const benchmarkSeriesRef = useRef<ISeriesApi<"Line"> | null>(null);

  function applyPreset(preset: (typeof PRESETS)[number]) {
    setLegs([{ startDate: defaultStart(), holdings: cloneHoldings(preset.holdings) }]);
    setResult(null);
    setPlayState("idle");
    setDisplayedIndex(0);
    setError(null);
    setListingIssue(null);
  }

  function startOver() {
    setLegs([{ startDate: defaultStart(), holdings: [emptyHoldingRow()] }]);
    setResult(null);
    setPlayState("idle");
    setDisplayedIndex(0);
    setError(null);
    setListingIssue(null);
    setPauseListingIssue(null);
  }

  async function play() {
    if (playState === "idle") {
      setLoading(true);
      setError(null);
      setListingIssue(null);
      try {
        const issue = await checkListingDates(
          legs[0].holdings.map((h) => h.symbol),
          legs[0].startDate
        );
        if (issue) {
          setListingIssue(issue);
          return;
        }
        const res = await fetchLab(legs, benchmark);
        setResult(res);
        setDisplayedIndex(0);
        setPlayState("playing");
      } catch (e) {
        setError(e instanceof Error ? e.message : "Something went wrong.");
      } finally {
        setLoading(false);
      }
      return;
    }
    setPlayState("playing");
  }

  function useFixDate() {
    if (!listingIssue) return;
    setLegs([{ ...legs[0], startDate: listingIssue.latestDate }]);
    setListingIssue(null);
  }

  function pause() {
    setPlayState("paused");
    setPauseListingIssue(null);
    setDraftHoldings(cloneHoldings(legs[legs.length - 1].holdings));
  }

  async function continueFromPause() {
    if (!result) return;
    const pausedDate = result.dates[displayedIndex];
    setLoading(true);
    setError(null);
    setPauseListingIssue(null);
    try {
      const issue = await checkListingDates(draftHoldings.map((h) => h.symbol), pausedDate);
      if (issue) {
        setPauseListingIssue(
          `${issue.message} You paused at ${pausedDate} — remove or replace that ticker, or resume and pause again later.`
        );
        return;
      }
      const newLegs = [...legs, { startDate: pausedDate, holdings: draftHoldings }];
      const res = await fetchLab(newLegs, benchmark);
      setLegs(newLegs);
      setResult(res);
      const idx = res.dates.indexOf(pausedDate);
      setDisplayedIndex(idx >= 0 ? idx : displayedIndex);
      setPlayState("playing");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setLoading(false);
    }
  }

  function playAgain() {
    setDisplayedIndex(0);
    setPlayState("playing");
  }

  // Advances displayedIndex on a fixed-rate timer while playing. `speed`
  // is user-chosen trading days per second of real time.
  useEffect(() => {
    if (playState !== "playing" || !result) return;
    const step = Math.max(1, Math.round((speed * TICK_MS) / 1000));
    const id = window.setInterval(() => {
      setDisplayedIndex((prev) => {
        const next = prev + step;
        if (next >= result.dates.length - 1) {
          setPlayState("done");
          return result.dates.length - 1;
        }
        return next;
      });
    }, TICK_MS);
    return () => window.clearInterval(id);
  }, [playState, result, speed]);

  // (Re)builds the chart whenever a new result comes in (initial run or a
  // rebalance applied from a pause).
  useEffect(() => {
    if (!result || !chartContainerRef.current) return;

    const chart = createChart(chartContainerRef.current, {
      height: 360,
      autoSize: false,
      layout: {
        background: { type: ColorType.Solid, color: "#ffffff" },
        textColor: "#5b6472",
        attributionLogo: false,
      },
      localization: { locale: "en-US" },
      grid: {
        vertLines: { color: "#eef1f5" },
        horzLines: { color: "#eef1f5" },
      },
      rightPriceScale: { borderColor: "#dee3e9" },
      timeScale: { borderColor: "#dee3e9" },
    });
    chartApiRef.current = chart;

    portfolioSeriesRef.current = chart.addSeries(LineSeries, {
      color: PORTFOLIO_COLOR,
      lineWidth: 2,
      title: "Portfolio",
    });
    benchmarkSeriesRef.current = result.benchmarkIndex
      ? chart.addSeries(LineSeries, {
          color: BENCHMARK_COLOR,
          lineWidth: 2,
          title: benchmark === "SPY" ? "S&P 500" : "ASX 200",
        })
      : null;

    const handleResize = () => {
      if (chartContainerRef.current) {
        chart.applyOptions({ width: chartContainerRef.current.clientWidth });
      }
    };
    handleResize();
    window.addEventListener("resize", handleResize);
    return () => {
      window.removeEventListener("resize", handleResize);
      chart.remove();
      chartApiRef.current = null;
      portfolioSeriesRef.current = null;
      benchmarkSeriesRef.current = null;
    };
  }, [result, benchmark]);

  // Pushes the "revealed so far" slice into the chart every tick.
  useEffect(() => {
    if (!result || !portfolioSeriesRef.current) return;
    const slice = result.dates.slice(0, displayedIndex + 1);
    portfolioSeriesRef.current.setData(
      slice.map((d, i) => ({ time: d, value: result.portfolioIndex[i] }))
    );
    if (benchmarkSeriesRef.current && result.benchmarkIndex) {
      benchmarkSeriesRef.current.setData(
        slice.map((d, i) => ({ time: d, value: result.benchmarkIndex![i] }))
      );
    }
    chartApiRef.current?.timeScale().fitContent();
  }, [displayedIndex, result]);

  const canPlay = legs[0].holdings.every((h) => h.symbol.trim());
  const liveDate = result ? result.dates[displayedIndex] : null;
  const progressPct = result ? (displayedIndex / (result.dates.length - 1)) * 100 : 0;

  // Live stats as of the current scrub position — same math as the final
  // result, just run on the prefix revealed so far.
  const liveStats = useMemo(() => {
    if (!result) return null;
    return computeStats(
      result.dates.slice(0, displayedIndex + 1),
      result.portfolioIndex.slice(0, displayedIndex + 1)
    );
  }, [result, displayedIndex]);

  // The composition that's "live" at the currently displayed date — the
  // last leg whose start date is on or before it.
  const activeLeg = useMemo(() => {
    if (!liveDate) return legs[0];
    return [...legs].reverse().find((l) => l.startDate <= liveDate) ?? legs[0];
  }, [legs, liveDate]);

  return (
    <div>
      {playState === "idle" && (
        <div className="mb-6 flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
            Quick start
          </span>
          {PRESETS.map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => applyPreset(p)}
              className="mono rounded-full border border-[var(--border-strong)] bg-[var(--panel)] px-3 py-1 text-xs text-[var(--ink)] hover:bg-[var(--accent)] hover:text-white"
            >
              {p.label}
            </button>
          ))}
        </div>
      )}

      {/* Holdings panel — always above the chart: editable while building
          or paused, read-only while playing/done. */}
      <div className="mb-6 border border-[var(--border)] bg-[var(--panel)] p-5">
        <div className="mb-4 flex items-center justify-between">
          <div className="text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
            {playState === "idle"
              ? "Starting portfolio"
              : playState === "paused"
                ? `Paused at ${liveDate} — adjust holdings`
                : "Current portfolio"}
          </div>
          {playState === "idle" && (
            <label className="mono flex items-center gap-2 text-xs text-[var(--muted)]">
              from
              <input
                type="date"
                value={legs[0].startDate}
                max={yesterday()}
                onChange={(e) => setLegs([{ ...legs[0], startDate: e.target.value }])}
                className="rounded border border-[var(--border)] bg-[var(--panel-hover)] px-2 py-1 text-[var(--ink)]"
              />
            </label>
          )}
        </div>

        {(playState === "idle" || playState === "paused") && (
          <p className="mb-3 text-xs text-[var(--muted)]">
            Tickers must match Yahoo Finance format — US: <span className="mono">AAPL</span>;
            Australia: add <span className="mono">.AX</span>, e.g. <span className="mono">QAN.AX</span>.
          </p>
        )}

        {playState === "idle" && (
          <>
            <HoldingsEditor
              holdings={legs[0].holdings}
              onChange={(holdings) => setLegs([{ ...legs[0], holdings }])}
            />
            {listingIssue && (
              <div className="mt-3 flex flex-wrap items-center gap-3 text-sm text-[var(--down)]">
                <span>{listingIssue.message}</span>
                <button
                  type="button"
                  onClick={useFixDate}
                  className="rounded border border-[var(--down)] px-2 py-1 text-xs font-semibold text-[var(--down)] hover:bg-[var(--panel-hover)]"
                >
                  Use {listingIssue.latestDate}
                </button>
              </div>
            )}
          </>
        )}

        {playState === "paused" && (
          <>
            <HoldingsEditor holdings={draftHoldings} onChange={setDraftHoldings} />
            {pauseListingIssue && (
              <p className="mt-3 text-sm text-[var(--down)]">{pauseListingIssue}</p>
            )}
            <button
              type="button"
              disabled={loading || !draftHoldings.every((h) => h.symbol.trim())}
              onClick={continueFromPause}
              className="mt-4 rounded-[10px] bg-[var(--accent)] px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:opacity-90 disabled:opacity-50"
            >
              {loading ? "Applying…" : "Continue ▶"}
            </button>
          </>
        )}

        {(playState === "playing" || playState === "done") && (
          <p className="mono text-sm text-[var(--ink)]">{formatHoldings(activeLeg.holdings)}</p>
        )}
      </div>

      {playState === "idle" && (
        <div className="mb-10 flex flex-wrap items-center justify-between gap-4">
          <label className="flex items-center gap-2 text-sm text-[var(--muted)]">
            Benchmark
            <select
              value={benchmark}
              onChange={(e) => setBenchmark(e.target.value as BenchmarkChoice)}
              className="rounded border border-[var(--border)] bg-[var(--panel)] px-3 py-2 text-sm text-[var(--ink)]"
            >
              <option value="">None</option>
              <option value="SPY">S&amp;P 500 (US)</option>
              <option value="ASX200">ASX 200 (AU)</option>
            </select>
          </label>

          <button
            type="button"
            disabled={!canPlay || loading}
            onClick={play}
            className="rounded-[10px] bg-[var(--accent)] px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:opacity-90 disabled:opacity-50"
          >
            {loading ? "Loading…" : "▶ Play"}
          </button>
        </div>
      )}

      {error && <p className="mb-8 text-sm text-[var(--down)]">{error}</p>}

      {result && (
        <div className="fade-in-up">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-6 text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
              <span className="flex items-center gap-2">
                <span
                  aria-hidden
                  className="inline-block h-[2px] w-4"
                  style={{ background: PORTFOLIO_COLOR }}
                />
                Portfolio
              </span>
              {result.benchmarkIndex && (
                <span className="flex items-center gap-2">
                  <span
                    aria-hidden
                    className="inline-block h-[2px] w-4"
                    style={{ background: BENCHMARK_COLOR }}
                  />
                  {benchmark === "SPY" ? "S&P 500" : "ASX 200"}
                </span>
              )}
            </div>
            {liveDate && <div className="mono text-xs text-[var(--muted)]">as of {liveDate}</div>}
          </div>

          <div ref={chartContainerRef} className="mb-3 w-full border border-[var(--border)]" />

          <div className="mb-6 h-1 w-full overflow-hidden rounded-full bg-[var(--panel-hover)]">
            <div
              className="h-full rounded-full bg-[var(--accent)] transition-all"
              style={{ width: `${progressPct}%` }}
            />
          </div>

          <div className="mb-8 flex flex-wrap items-center gap-4">
            {playState === "playing" && (
              <button
                type="button"
                onClick={pause}
                className="rounded border border-[var(--border-strong)] px-4 py-2 text-sm font-semibold text-[var(--ink)] hover:bg-[var(--panel-hover)]"
              >
                ❙❙ Pause
              </button>
            )}
            {playState === "paused" && (
              <span className="text-sm text-[var(--muted)]">Paused — adjust holdings above</span>
            )}

            {playState === "done" && (
              <button
                type="button"
                onClick={playAgain}
                className="rounded border border-[var(--border-strong)] px-4 py-2 text-sm font-semibold text-[var(--ink)] hover:bg-[var(--panel-hover)]"
              >
                ↻ Play again
              </button>
            )}

            <label className="mono flex items-center gap-2 text-xs text-[var(--muted)]">
              Speed
              <input
                type="number"
                min={MIN_SPEED}
                max={MAX_SPEED}
                value={speed}
                onChange={(e) =>
                  setSpeed(Math.min(MAX_SPEED, Math.max(MIN_SPEED, Number(e.target.value) || MIN_SPEED)))
                }
                className="w-16 rounded border border-[var(--border)] bg-[var(--panel)] px-2 py-1 text-right text-[var(--ink)]"
              />
              trading days / sec
            </label>

            <button
              type="button"
              onClick={startOver}
              className="text-sm text-[var(--muted)] hover:text-[var(--down)]"
            >
              Start over
            </button>
          </div>

          {liveStats && (
            <div className="grid grid-cols-2 gap-1 border border-[var(--border)] bg-[var(--border)] sm:grid-cols-4">
              <Stat label="Total Return" value={liveStats.totalReturnPct} suffix="%" signed />
              <Stat label="CAGR" value={liveStats.cagrPct} suffix="%" signed />
              <Stat label="Max Drawdown" value={liveStats.maxDrawdownPct} suffix="%" signed />
              <Stat label="Volatility (ann.)" value={liveStats.volatilityPct} suffix="%" />
            </div>
          )}

          {playState === "done" && (
            <div className="mt-8 border border-[var(--border)] bg-[var(--panel)] p-5">
              <div className="mb-3 text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
                Log
              </div>
              <ul className="flex flex-col gap-2">
                {legs.map((leg, i) => (
                  <li key={i} className="mono flex gap-3 text-sm">
                    <span className="shrink-0 text-[var(--muted)]">{leg.startDate}</span>
                    <span className="text-[var(--ink)]">
                      {i === 0 ? "Started with " : "Rebalanced to "}
                      {formatHoldings(leg.holdings)}
                    </span>
                  </li>
                ))}
                <li className="mono flex gap-3 text-sm">
                  <span className="shrink-0 text-[var(--muted)]">{result.dates[result.dates.length - 1]}</span>
                  <span className="text-[var(--ink)]">Finished</span>
                </li>
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function HoldingsEditor({
  holdings,
  onChange,
}: {
  holdings: HoldingRow[];
  onChange: (holdings: HoldingRow[]) => void;
}) {
  const sum = weightSum(holdings);
  const barWidth = Math.min(sum, 100);
  const barColor = sum === 100 ? "var(--up)" : sum > 100 ? "var(--down)" : "var(--accent)";

  return (
    <div>
      <div className="flex flex-col gap-2">
        {holdings.map((h, i) => (
          <div key={i} className="flex items-center gap-2">
            <input
              value={h.symbol}
              onChange={(e) =>
                onChange(
                  holdings.map((row, idx) =>
                    idx === i ? { ...row, symbol: e.target.value.toUpperCase() } : row
                  )
                )
              }
              placeholder="e.g. AAPL or BHP.AX"
              className="mono flex-1 rounded border border-[var(--border)] bg-[var(--panel-hover)] px-3 py-2 text-sm uppercase text-[var(--ink)] placeholder:normal-case placeholder:text-[var(--muted)]"
            />
            <input
              type="number"
              min={0}
              max={100}
              step={1}
              value={h.weightPct ?? ""}
              placeholder="0"
              onChange={(e) =>
                onChange(
                  holdings.map((row, idx) =>
                    idx === i
                      ? { ...row, weightPct: e.target.value === "" ? null : Number(e.target.value) }
                      : row
                  )
                )
              }
              className="mono w-20 rounded border border-[var(--border)] bg-[var(--panel-hover)] px-3 py-2 text-right text-sm text-[var(--ink)]"
            />
            <span className="mono text-sm text-[var(--muted)]">%</span>
            <button
              type="button"
              onClick={() => onChange(holdings.filter((_, idx) => idx !== i))}
              disabled={holdings.length === 1}
              className="px-2 text-[var(--muted)] hover:text-[var(--down)] disabled:opacity-30"
              aria-label="Remove holding"
            >
              ×
            </button>
          </div>
        ))}
      </div>

      <div className="mt-4">
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--panel-hover)]">
          <div
            className="h-full rounded-full transition-all"
            style={{ width: `${barWidth}%`, background: barColor }}
          />
        </div>
        <div className="mt-2 flex items-center justify-between">
          <button
            type="button"
            onClick={() => onChange([...holdings, emptyHoldingRow()])}
            className="text-sm font-semibold text-[var(--accent)] hover:opacity-80"
          >
            + Add ticker
          </button>
          <span className="mono text-xs text-[var(--muted)]">
            {sum === 100 ? "100% allocated" : `${sum}% — will be scaled to 100%`}
          </span>
        </div>
      </div>
    </div>
  );
}

function Stat({
  label,
  value,
  suffix,
  signed,
}: {
  label: string;
  value: number;
  suffix: string;
  signed?: boolean;
}) {
  const color = signed ? (value >= 0 ? "var(--up)" : "var(--down)") : "var(--ink)";
  return (
    <div className="bg-[var(--panel)] px-6 py-5">
      <div className="mono text-2xl font-bold" style={{ color }}>
        {signed && value >= 0 ? "+" : ""}
        {value.toFixed(1)}
        {suffix}
      </div>
      <div className="text-xs uppercase tracking-wider text-[var(--muted)]">{label}</div>
    </div>
  );
}
