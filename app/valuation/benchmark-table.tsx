"use client";

import { useEffect, useState } from "react";
import { SLATE } from "./slate-theme";

type BenchmarkRow = {
  ticker: string;
  companyName: string;
  sector: string | null;
  price: number | null;
  marketCap: number | null;
  revenueGrowthYoy: number | null;
  opMargin: number | null;
  pe: number | null;
  evToEbitda: number | null;
  latestFiscalYear: string | null;
};

function fmtPrice(v: number | null): string {
  return v == null ? "—" : `$${v.toFixed(2)}`;
}
function fmtMarketCap(v: number | null): string {
  if (v == null) return "—";
  if (v >= 1e12) return `$${(v / 1e12).toFixed(2)}T`;
  if (v >= 1e9) return `$${(v / 1e9).toFixed(1)}B`;
  return `$${(v / 1e6).toFixed(0)}M`;
}
function fmtPct(v: number | null): string {
  return v == null ? "—" : `${(v * 100).toFixed(1)}%`;
}
function fmtMultiple(v: number | null): string {
  return v == null ? "—" : `${v.toFixed(1)}x`;
}

const TABULAR = { fontVariantNumeric: "tabular-nums" as const };
const COLS = ["Sector", "Price", "Market Cap", "Rev Growth (YoY)", "Op. Margin", "P/E (LTM)", "EV/EBITDA", "Latest 10-K"];

/** Real, live financial/valuation data for a fixed set of cross-sector
 * benchmark companies — replaces the old 3-card "sample reports" section,
 * which showed no actual numbers. Click a row to open that company's full
 * model, same as searching it directly. */
export function BenchmarkTable({ onSelect }: { onSelect: (ticker: string) => void }) {
  const [rows, setRows] = useState<BenchmarkRow[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/valuation/benchmark")
      .then((res) => (res.ok ? res.json() : { rows: [] }))
      .then((json) => {
        if (!cancelled) setRows(json.rows ?? []);
      })
      .catch(() => {
        if (!cancelled) setRows([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="overflow-hidden rounded-md bg-white" style={{ border: `1px solid ${SLATE.cardBorder}` }}>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] border-collapse text-sm" style={{ color: SLATE.bodyText }}>
          <thead>
            <tr>
              <th className="px-4 py-2 text-left text-[11px] font-semibold" style={{ color: SLATE.headerDate, borderBottom: `1px solid ${SLATE.headerDivider}` }}>
                Ticker &amp; Company
              </th>
              {COLS.map((c) => (
                <th
                  key={c}
                  className="whitespace-nowrap px-3 py-2 text-right text-[11px] font-semibold"
                  style={{ color: SLATE.headerDate, borderBottom: `1px solid ${SLATE.headerDivider}`, ...TABULAR }}
                >
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {!rows &&
              [0, 1, 2, 3, 4, 5].map((i) => (
                <tr key={i}>
                  <td colSpan={9} className="px-4 py-2">
                    <div className="skeleton h-5 w-full" />
                  </td>
                </tr>
              ))}
            {rows?.map((r) => (
              <tr
                key={r.ticker}
                onClick={() => onSelect(r.ticker)}
                className="cursor-pointer hover:bg-[#f8fafc]"
              >
                <td className="px-4 py-2" style={{ borderBottom: `1px solid ${SLATE.rowDivider}` }}>
                  <span className="mono font-semibold" style={{ color: SLATE.titleText }}>
                    {r.ticker}
                  </span>{" "}
                  <span style={{ color: SLATE.bodyText }}>{r.companyName}</span>
                </td>
                <td className="px-3 py-2 text-right" style={{ borderBottom: `1px solid ${SLATE.rowDivider}` }}>
                  {r.sector ?? "—"}
                </td>
                <td className="px-3 py-2 text-right" style={{ borderBottom: `1px solid ${SLATE.rowDivider}`, ...TABULAR }}>
                  {fmtPrice(r.price)}
                </td>
                <td className="px-3 py-2 text-right" style={{ borderBottom: `1px solid ${SLATE.rowDivider}`, ...TABULAR }}>
                  {fmtMarketCap(r.marketCap)}
                </td>
                <td className="px-3 py-2 text-right" style={{ borderBottom: `1px solid ${SLATE.rowDivider}`, ...TABULAR }}>
                  {fmtPct(r.revenueGrowthYoy)}
                </td>
                <td className="px-3 py-2 text-right" style={{ borderBottom: `1px solid ${SLATE.rowDivider}`, ...TABULAR }}>
                  {fmtPct(r.opMargin)}
                </td>
                <td className="px-3 py-2 text-right" style={{ borderBottom: `1px solid ${SLATE.rowDivider}`, ...TABULAR }}>
                  {fmtMultiple(r.pe)}
                </td>
                <td className="px-3 py-2 text-right" style={{ borderBottom: `1px solid ${SLATE.rowDivider}`, ...TABULAR }}>
                  {fmtMultiple(r.evToEbitda)}
                </td>
                <td className="px-3 py-2 text-right" style={{ borderBottom: `1px solid ${SLATE.rowDivider}`, ...TABULAR }}>
                  {r.latestFiscalYear ? r.latestFiscalYear.slice(0, 7) : "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
