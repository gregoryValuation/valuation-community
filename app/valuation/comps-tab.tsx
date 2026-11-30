"use client";

import { useState } from "react";
import type { CompSnapshot } from "./types";

type MetricKey = "pe" | "pb" | "ps" | "evToEbitda" | "evToSales";

const METRICS: { key: MetricKey; label: string; driver: keyof CompSnapshot; bridged: boolean }[] = [
  { key: "pe", label: "P/E", driver: "eps", bridged: false },
  { key: "pb", label: "P/B", driver: "bvps", bridged: false },
  { key: "ps", label: "P/S", driver: "salesPerShare", bridged: false },
  { key: "evToEbitda", label: "EV/EBITDA", driver: "ebitdaPerShare", bridged: true },
  { key: "evToSales", label: "EV/Sales", driver: "salesPerShare", bridged: true },
];

function stats(values: (number | null)[]): { min: number | null; max: number | null; avg: number | null; median: number | null } {
  const v = values.filter((x): x is number => x != null).sort((a, b) => a - b);
  if (v.length === 0) return { min: null, max: null, avg: null, median: null };
  const avg = v.reduce((s, x) => s + x, 0) / v.length;
  const mid = Math.floor(v.length / 2);
  const median = v.length % 2 === 0 ? (v[mid - 1] + v[mid]) / 2 : v[mid];
  return { min: v[0], max: v[v.length - 1], avg, median };
}

function fmtMultiple(v: number | null): string {
  return v == null ? "—" : `${v.toFixed(1)}x`;
}

export function CompsTab({
  targetTicker,
  suggestedTickers,
}: {
  targetTicker: string;
  suggestedTickers: string[];
}) {
  const [compInput, setCompInput] = useState("");
  const [compTickers, setCompTickers] = useState<string[]>([]);
  const [selectedMetrics, setSelectedMetrics] = useState<Set<MetricKey>>(
    new Set(["pe", "pb", "evToEbitda"])
  );
  const [target, setTarget] = useState<CompSnapshot | null>(null);
  const [comps, setComps] = useState<CompSnapshot[]>([]);
  const [failedComps, setFailedComps] = useState<string[]>([]);
  const [yourMultiples, setYourMultiples] = useState<Record<string, number | null>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function addComp(ticker?: string) {
    const t = (ticker ?? compInput).trim().toUpperCase();
    if (!t || t === targetTicker.toUpperCase() || compTickers.includes(t)) return;
    setCompTickers([...compTickers, t]);
    setCompInput("");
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

  async function run() {
    if (compTickers.length === 0) return;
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
      // Fill a sensible default (comp median) for any metric not yet
      // touched by the user — never overwrite one they already edited.
      const nextMultiples = { ...yourMultiples };
      for (const m of METRICS) {
        if (nextMultiples[m.key] == null) {
          const s = stats(data.comps.map((c: CompSnapshot) => c[m.key] as number | null));
          nextMultiples[m.key] = s.median;
        }
      }
      setYourMultiples(nextMultiples);
    } catch {
      setError("Network error — please try again.");
    } finally {
      setLoading(false);
    }
  }

  const rows = METRICS.filter((m) => selectedMetrics.has(m.key)).map((m) => {
    const compValues = comps.map((c) => c[m.key] as number | null);
    const s = stats(compValues);
    const yourMultiple = yourMultiples[m.key] ?? null;
    const driverValue = target ? (target[m.driver] as number | null) : null;
    let impliedPrice: number | null = null;
    if (yourMultiple != null && driverValue != null) {
      impliedPrice = yourMultiple * driverValue;
      if (m.bridged && target?.bridgePerShare != null) impliedPrice -= target.bridgePerShare;
    }
    return { ...m, stats: s, yourMultiple, impliedPrice };
  });

  return (
    <div>
      <p className="mb-6 text-sm text-[var(--muted)]">
        Build a peer group using US-listed comparable companies (SEC filers only), select
        valuation multiples, and customize target multiples (defaults to peer group median, fully
        editable) to calculate implied share price.
      </p>

      <div className="mb-6 border border-[var(--border)] bg-[var(--panel-hover)] p-5">
        <div className="mb-4 flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-sm text-[var(--muted)]">
            Add comparable
            <input
              value={compInput}
              onChange={(e) => setCompInput(e.target.value.toUpperCase())}
              onKeyDown={(e) => e.key === "Enter" && addComp()}
              placeholder="Enter US ticker, e.g. MSFT"
              className="mono w-44 rounded border border-[var(--border)] bg-[var(--panel)] px-3 py-2 text-sm uppercase text-[var(--ink)] placeholder:normal-case placeholder:text-[var(--muted)]"
            />
          </label>
          <button
            type="button"
            onClick={() => addComp()}
            className="rounded border border-[var(--border-strong)] bg-[var(--panel)] px-4 py-2 text-sm font-semibold text-[var(--ink)] hover:bg-[var(--panel-hover)]"
          >
            + Add Peer
          </button>
          <button
            type="button"
            disabled={compTickers.length === 0 || loading}
            onClick={run}
            className="rounded bg-[var(--accent)] px-5 py-2.5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
          >
            {loading ? "Running…" : "Run Comps"}
          </button>
        </div>

        {suggestedTickers.length > 0 && (
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
              Same Industry (US Peers)
            </span>
            {suggestedTickers
              .filter((t) => !compTickers.includes(t))
              .map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => addComp(t)}
                  className="mono rounded-full border border-[var(--border-strong)] bg-[var(--panel)] px-3 py-1 text-xs text-[var(--ink)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
                >
                  + {t}
                </button>
              ))}
          </div>
        )}

        {compTickers.length > 0 && (
          <div className="mb-4 flex flex-wrap gap-2">
            {compTickers.map((t) => (
              <span
                key={t}
                className="mono flex items-center gap-2 rounded-full border border-[var(--border-strong)] bg-[var(--panel)] px-3 py-1 text-xs text-[var(--ink)]"
              >
                {t}
                <button
                  type="button"
                  onClick={() => removeComp(t)}
                  className="text-[var(--muted)] hover:text-[var(--down)]"
                  aria-label={`Remove ${t}`}
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          {METRICS.map((m) => {
            const active = selectedMetrics.has(m.key);
            return (
              <button
                key={m.key}
                type="button"
                onClick={() => toggleMetric(m.key)}
                className="rounded-full px-3 py-1.5 text-sm font-semibold"
                style={{
                  background: active ? "var(--accent)" : "var(--panel)",
                  color: active ? "#ffffff" : "var(--muted)",
                  border: active ? "none" : "1px solid var(--border-strong)",
                }}
              >
                {m.label}
              </button>
            );
          })}
        </div>
      </div>

      {error && <p className="mb-6 text-sm text-[var(--down)]">{error}</p>}
      {failedComps.length > 0 && (
        <p className="mb-6 text-sm text-[var(--down)]">
          Couldn&apos;t resolve: {failedComps.join(", ")}
        </p>
      )}

      {target && comps.length > 0 && (
        <div className="overflow-x-auto border border-[var(--border)]">
          <table className="w-full min-w-[720px] text-sm">
            <thead>
              <tr className="bg-[var(--panel-hover)]">
                <th className="px-4 py-2 text-left font-semibold text-[var(--muted)]">Metric</th>
                <th className="mono px-3 py-2 text-right font-semibold text-[var(--muted)]">Low</th>
                <th className="mono px-3 py-2 text-right font-semibold text-[var(--muted)]">Median</th>
                <th className="mono px-3 py-2 text-right font-semibold text-[var(--muted)]">Average</th>
                <th className="mono px-3 py-2 text-right font-semibold text-[var(--muted)]">High</th>
                <th className="px-3 py-2 text-right font-semibold text-[var(--muted)]">Your Multiple</th>
                <th className="px-3 py-2 text-right font-semibold text-[var(--muted)]">Implied Price</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.key} className="border-t border-[var(--border)]">
                  <td className="px-4 py-2 font-semibold text-[var(--ink)]">{r.label}</td>
                  <td className="mono px-3 py-2 text-right text-[var(--ink)]">{fmtMultiple(r.stats.min)}</td>
                  <td className="mono px-3 py-2 text-right text-[var(--ink)]">{fmtMultiple(r.stats.median)}</td>
                  <td className="mono px-3 py-2 text-right text-[var(--ink)]">{fmtMultiple(r.stats.avg)}</td>
                  <td className="mono px-3 py-2 text-right text-[var(--ink)]">{fmtMultiple(r.stats.max)}</td>
                  <td className="px-3 py-2 text-right">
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
                      className="mono w-20 rounded border border-[var(--border)] bg-[var(--panel)] px-2 py-1 text-right text-[var(--ink)] placeholder:text-[var(--muted)]"
                    />
                  </td>
                  <td className="mono px-3 py-2 text-right font-semibold text-[var(--ink)]">
                    {r.impliedPrice == null ? "—" : `$${r.impliedPrice.toFixed(2)}`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {target && comps.length > 0 && target.price != null && (
        <p className="mt-4 text-sm text-[var(--muted)]">
          {targetTicker} current price:{" "}
          <span className="mono font-semibold text-[var(--ink)]">${target.price.toFixed(2)}</span>
        </p>
      )}
    </div>
  );
}
