"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import { SLATE } from "./slate-theme";

type SectorCompany = {
  ticker: string;
  companyName: string;
  price: number | null;
  marketCap: number | null;
  pe: number | null;
  ps: number | null;
  pb: number | null;
  evToEbitda: number | null;
  evToSales: number | null;
};

type SectorRow = {
  bucket: string;
  label: string;
  sampleSize: number;
  pe: number | null;
  evToEbitda: number | null;
  evToSales: number | null;
  companies: SectorCompany[];
};

function fmtMultiple(v: number | null): string {
  return v == null ? "—" : `${v.toFixed(1)}x`;
}
function fmtPrice(v: number | null): string {
  return v == null ? "—" : `$${v.toFixed(2)}`;
}
function fmtMarketCap(v: number | null): string {
  if (v == null) return "—";
  if (v >= 1e12) return `$${(v / 1e12).toFixed(2)}T`;
  if (v >= 1e9) return `$${(v / 1e9).toFixed(1)}B`;
  return `$${(v / 1e6).toFixed(0)}M`;
}

const TABULAR = { fontVariantNumeric: "tabular-nums" as const };

type SortKey = "ticker" | "price" | "marketCap" | "pe" | "ps" | "pb" | "evToEbitda" | "evToSales";
const COMPANY_COLS: { key: SortKey; label: string }[] = [
  { key: "price", label: "Price" },
  { key: "marketCap", label: "Market Cap" },
  { key: "pe", label: "P/E" },
  { key: "ps", label: "P/S" },
  { key: "pb", label: "P/B" },
  { key: "evToEbitda", label: "EV/EBITDA" },
  { key: "evToSales", label: "EV/Sales" },
];

function SortArrow({ active, direction }: { active: boolean; direction: "asc" | "desc" }) {
  return (
    <span aria-hidden className="inline-block text-[9px]" style={{ color: active ? SLATE.titleText : SLATE.cardBorder }}>
      {direction === "asc" ? "▲" : "▼"}
    </span>
  );
}

function CompanyTable({ companies, onSelect }: { companies: SectorCompany[]; onSelect: (ticker: string) => void }) {
  const [sortKey, setSortKey] = useState<SortKey>("marketCap");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");

  function toggleSort(key: SortKey) {
    if (key === sortKey) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir("desc");
    }
  }

  const sorted = useMemo(() => {
    const withIndex = companies.map((c, i) => ({ c, i }));
    withIndex.sort((a, b) => {
      let cmp: number;
      if (sortKey === "ticker") {
        cmp = a.c.ticker.localeCompare(b.c.ticker);
      } else {
        const av = a.c[sortKey];
        const bv = b.c[sortKey];
        // Nulls always sort last regardless of direction, so switching
        // sort order doesn't bury real values under "—" rows.
        if (av == null && bv == null) cmp = a.i - b.i;
        else if (av == null) return 1;
        else if (bv == null) return -1;
        else cmp = av - bv;
      }
      return sortDir === "asc" ? cmp : -cmp;
    });
    return withIndex.map((x) => x.c);
  }, [companies, sortKey, sortDir]);

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] border-collapse text-sm" style={{ color: SLATE.bodyText }}>
        <thead>
          <tr>
            <th
              className="cursor-pointer select-none px-4 py-2 text-left text-[11px] font-semibold"
              style={{ color: SLATE.headerDate, borderBottom: `1px solid ${SLATE.headerDivider}` }}
              onClick={() => toggleSort("ticker")}
            >
              <span className="inline-flex items-center gap-1">
                Ticker &amp; Company <SortArrow active={sortKey === "ticker"} direction={sortKey === "ticker" ? sortDir : "desc"} />
              </span>
            </th>
            {COMPANY_COLS.map((col) => (
              <th
                key={col.key}
                className="cursor-pointer select-none whitespace-nowrap px-3 py-2 text-right text-[11px] font-semibold"
                style={{ color: SLATE.headerDate, borderBottom: `1px solid ${SLATE.headerDivider}`, ...TABULAR }}
                onClick={() => toggleSort(col.key)}
              >
                <span className="inline-flex items-center gap-1">
                  {col.label} <SortArrow active={sortKey === col.key} direction={sortKey === col.key ? sortDir : "desc"} />
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.map((c) => (
            <tr key={c.ticker} onClick={() => onSelect(c.ticker)} className="cursor-pointer hover:bg-[#f8fafc]">
              <td className="px-4 py-2" style={{ borderBottom: `1px solid ${SLATE.rowDivider}` }}>
                <span className="mono font-semibold" style={{ color: SLATE.titleText }}>
                  {c.ticker}
                </span>{" "}
                <span style={{ color: SLATE.bodyText }}>{c.companyName}</span>
              </td>
              <td className="px-3 py-2 text-right" style={{ borderBottom: `1px solid ${SLATE.rowDivider}`, ...TABULAR }}>
                {fmtPrice(c.price)}
              </td>
              <td className="px-3 py-2 text-right" style={{ borderBottom: `1px solid ${SLATE.rowDivider}`, ...TABULAR }}>
                {fmtMarketCap(c.marketCap)}
              </td>
              <td className="px-3 py-2 text-right" style={{ borderBottom: `1px solid ${SLATE.rowDivider}`, ...TABULAR }}>
                {fmtMultiple(c.pe)}
              </td>
              <td className="px-3 py-2 text-right" style={{ borderBottom: `1px solid ${SLATE.rowDivider}`, ...TABULAR }}>
                {fmtMultiple(c.ps)}
              </td>
              <td className="px-3 py-2 text-right" style={{ borderBottom: `1px solid ${SLATE.rowDivider}`, ...TABULAR }}>
                {fmtMultiple(c.pb)}
              </td>
              <td className="px-3 py-2 text-right" style={{ borderBottom: `1px solid ${SLATE.rowDivider}`, ...TABULAR }}>
                {fmtMultiple(c.evToEbitda)}
              </td>
              <td className="px-3 py-2 text-right" style={{ borderBottom: `1px solid ${SLATE.rowDivider}`, ...TABULAR }}>
                {fmtMultiple(c.evToSales)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Median valuation multiples computed from every real company in this
 * site's hand-picked large-cap sector buckets (see /api/valuation/
 * sector-multiples) — not a 5-name sample. Click a sector to expand the
 * full, sortable company list behind that median; click a company to open
 * its full model. Sector groupings are this site's own coarse buckets,
 * not a claim of strict GICS-11 compliance. */
export function SectorMultiplesTable({
  onSelect,
  expandBucket,
  expandSignal,
}: {
  onSelect: (ticker: string) => void;
  /** Externally-driven expand — e.g. a "jump to sector" chip elsewhere on
   * the page. `expandSignal` is a nonce the caller bumps on every click
   * so re-selecting the same bucket after collapsing it still re-expands
   * (a plain value-equality dependency wouldn't re-fire for a repeat). */
  expandBucket?: string | null;
  expandSignal?: number;
}) {
  const [rows, setRows] = useState<SectorRow[] | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);

  useEffect(() => {
    if (!expandBucket) return;
    const id = window.setTimeout(() => setExpanded(expandBucket), 0);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expandSignal]);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/valuation/sector-multiples")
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
        <table className="w-full min-w-[480px] border-collapse text-sm" style={{ color: SLATE.bodyText }}>
          <thead>
            <tr>
              <th className="px-4 py-2 text-left text-[11px] font-semibold" style={{ color: SLATE.headerDate, borderBottom: `1px solid ${SLATE.headerDivider}` }}>
                Sector
              </th>
              {["Median P/E", "Median EV/EBITDA", "Median EV/Sales"].map((c) => (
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
              [0, 1, 2, 3].map((i) => (
                <tr key={i}>
                  <td colSpan={4} className="px-4 py-2">
                    <div className="skeleton h-5 w-full" />
                  </td>
                </tr>
              ))}
            {rows?.map((r) => {
              const isOpen = expanded === r.bucket;
              return (
                <Fragment key={r.bucket}>
                  <tr
                    onClick={() => setExpanded(isOpen ? null : r.bucket)}
                    className="cursor-pointer hover:bg-[#f8fafc]"
                    style={{ background: isOpen ? SLATE.openBg : undefined }}
                  >
                    <td className="px-4 py-2 font-semibold" style={{ color: SLATE.titleText, borderBottom: `1px solid ${SLATE.rowDivider}` }}>
                      <span className="inline-flex items-center gap-1.5">
                        <span
                          aria-hidden
                          className="inline-block text-[10px] transition-transform"
                          style={{ color: SLATE.headerDate, transform: isOpen ? "rotate(90deg)" : "rotate(0deg)" }}
                        >
                          ▸
                        </span>
                        {r.label}
                        <span className="text-[11px] font-normal" style={{ color: SLATE.headerDate }}>
                          ({r.sampleSize})
                        </span>
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right" style={{ borderBottom: `1px solid ${SLATE.rowDivider}`, ...TABULAR }}>
                      {fmtMultiple(r.pe)}
                    </td>
                    <td className="px-3 py-2 text-right" style={{ borderBottom: `1px solid ${SLATE.rowDivider}`, ...TABULAR }}>
                      {fmtMultiple(r.evToEbitda)}
                    </td>
                    <td className="px-3 py-2 text-right" style={{ borderBottom: `1px solid ${SLATE.rowDivider}`, ...TABULAR }}>
                      {fmtMultiple(r.evToSales)}
                    </td>
                  </tr>
                  {isOpen && (
                    <tr>
                      <td colSpan={4} style={{ padding: 0, background: "#fff", borderBottom: `1px solid ${SLATE.rowDivider}` }}>
                        <CompanyTable companies={r.companies} onSelect={onSelect} />
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="px-4 py-2 text-[11px]" style={{ color: SLATE.headerDate, borderTop: `1px solid ${SLATE.headerDivider}` }}>
        Median across every company in this site&apos;s large-cap sector bucket (sample size shown per
        row) — click a sector to see the full company list.
      </p>
    </div>
  );
}
