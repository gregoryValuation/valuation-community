"use client";

import { useMemo, useState } from "react";
import type { FiscalSeries, FullStatementRow } from "./types";
import { downloadCsv, downloadXlsx, type ExportSheet } from "./export-table";
import { SLATE } from "./slate-theme";

type StatementKey = "income" | "balance" | "cashflow";

function fmtMoney(v: number | null): string {
  if (v == null) return "—";
  const abs = Math.abs(v);
  const sign = v < 0 ? "-" : "";
  if (abs >= 1e9) return `${sign}$${(abs / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${sign}$${(abs / 1e6).toFixed(1)}M`;
  return `${sign}$${abs.toFixed(0)}`;
}

function last<T>(arr: T[], n: number): T[] {
  return arr.slice(Math.max(0, arr.length - n));
}

type Row = { label: string; values: (number | null)[]; summary?: boolean };
type Section = { title?: string; rows: Row[] };

const TABULAR = { fontVariantNumeric: "tabular-nums" as const };

/** Same card chrome as the Tear Sheet (slate-theme.ts) — white card,
 * hairline row dividers instead of zebra striping, a hover highlight,
 * and bolded/shaded subtotal rows — so the Financials tab reads as part
 * of the same system instead of its own plainer table style. */
function Statement({ title, years, rows }: { title?: string; years: string[]; rows: Row[] }) {
  return (
    <div
      className="overflow-hidden rounded-xl bg-white"
      style={{ border: `1px solid ${SLATE.cardBorder}`, boxShadow: SLATE.cardShadow }}
    >
      {title && (
        <div className="px-4 py-3" style={{ borderBottom: `1px solid ${SLATE.headerDivider}` }}>
          <span style={{ color: SLATE.titleText, fontSize: 14, fontWeight: 600 }}>{title}</span>
        </div>
      )}
      <div className="overflow-x-auto">
        <table
          className="w-full border-collapse"
          style={{ fontSize: "11px", lineHeight: 1.5, color: SLATE.bodyText, tableLayout: "fixed" }}
        >
          <colgroup>
            <col style={{ width: "26%" }} />
            {years.map((_, i) => (
              <col key={i} style={{ width: `${74 / years.length}%` }} />
            ))}
          </colgroup>
          <thead>
            <tr>
              <th className="px-3 py-2 pr-2 text-left font-normal" />
              {years.map((y) => (
                <th
                  key={y}
                  className="px-1 py-2 text-right text-[10.5px] font-medium"
                  style={{ color: SLATE.headerDate, borderBottom: `1px solid ${SLATE.headerDivider}`, ...TABULAR }}
                >
                  {y.slice(0, 4)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.label} className="hover:bg-[#f8fafc]" style={{ background: r.summary ? SLATE.summaryBg : undefined }}>
                <td
                  className="px-3 py-1.5 pr-2 text-left align-top"
                  style={{
                    borderBottom: `1px solid ${SLATE.rowDivider}`,
                    fontWeight: r.summary ? 600 : 400,
                    color: r.summary ? SLATE.titleText : SLATE.bodyText,
                  }}
                >
                  {r.label}
                </td>
                {r.values.map((v, i) => (
                  <td
                    key={i}
                    className="px-1 py-1.5 text-right align-top"
                    style={{
                      borderBottom: `1px solid ${SLATE.rowDivider}`,
                      fontWeight: r.summary ? 600 : 400,
                      color: r.summary ? SLATE.titleText : SLATE.bodyText,
                      ...TABULAR,
                    }}
                  >
                    {fmtMoney(v)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function sectionsToSheet(name: string, years: string[], sections: Section[]): ExportSheet {
  const header = ["Fiscal Year", ...years.map((y) => y.slice(0, 4))];
  const rows: (string | number | null)[][] = [];
  sections.forEach((section, i) => {
    if (i > 0) rows.push([]);
    if (section.title) rows.push([section.title]);
    rows.push(header);
    for (const r of section.rows) rows.push([r.label, ...r.values.map(fmtMoney)]);
  });
  return { name, rows };
}

const RANGE_OPTIONS: { label: string; years: number | "all" }[] = [
  { label: "1Y", years: 1 },
  { label: "3Y", years: 3 },
  { label: "5Y", years: 5 },
  { label: "All", years: "all" },
];

export function FinancialsTab({
  ticker,
  series,
  allFacts,
}: {
  ticker: string;
  series: FiscalSeries;
  allFacts: FullStatementRow[];
}) {
  const [statement, setStatement] = useState<StatementKey>("income");
  const [range, setRange] = useState<number | "all">(5);

  const years = useMemo(
    () => (range === "all" ? series.fiscalYears : last(series.fiscalYears, range)),
    [series.fiscalYears, range]
  );
  const windowed = (values: (number | null)[]) =>
    range === "all" ? values : last(values, Math.min(range, series.fiscalYears.length));

  // Every other us-gaap tag this filer has reported with annual data,
  // beyond the ~30 standardized lines above — the literal, unedited SEC
  // XBRL facts, not just a curated subset. SEC's companyfacts API has no
  // presentation/statement grouping, so which bucket a tag lands in is a
  // naming heuristic (see bucketFor in lib/sec-edgar.ts); the number
  // itself is always exactly as filed regardless of which bucket it's in.
  const extraRows = (bucket: "income" | "balance" | "cashflow"): Row[] =>
    allFacts.filter((f) => f.bucket === bucket).map((f) => ({ label: f.label, values: windowed(f.values) }));

  const incomeSections: Section[] = [
    {
      title: "Standardized Summary",
      rows: [
        { label: "Revenue", values: windowed(series.revenue) },
        { label: "Cost of Goods Sold", values: windowed(series.cogs) },
        { label: "Gross Profit", values: windowed(series.grossProfit), summary: true },
        { label: "Research & Development", values: windowed(series.researchDevelopment) },
        { label: "SG&A", values: windowed(series.sga) },
        { label: "Operating Income (EBIT)", values: windowed(series.ebit), summary: true },
        { label: "Interest Expense", values: windowed(series.interestExpense) },
        { label: "Pretax Income", values: windowed(series.pretaxIncome), summary: true },
        { label: "Income Tax Expense", values: windowed(series.taxExpense) },
        { label: "Net Income", values: windowed(series.netIncome), summary: true },
      ],
    },
  ];

  const balanceSections: Section[] = [
    {
      title: "Standardized Summary",
      rows: [
        { label: "Total Assets", values: windowed(series.totalAssets), summary: true },
        { label: "Current Assets", values: windowed(series.currentAssets) },
        { label: "Inventory", values: windowed(series.inventory) },
        { label: "Accounts Receivable", values: windowed(series.accountsReceivable) },
        { label: "Cash & ST Investments", values: windowed(series.cash) },
        { label: "Total Liabilities", values: windowed(series.totalLiabilities), summary: true },
        { label: "Current Liabilities", values: windowed(series.currentLiabilities) },
        { label: "Accounts Payable", values: windowed(series.accountsPayable) },
        { label: "Long-Term Debt", values: windowed(series.ltDebt) },
        { label: "Short-Term Debt", values: windowed(series.stDebt) },
        { label: "Total Stockholders' Equity", values: windowed(series.totalEquity), summary: true },
        { label: "Minority Interest", values: windowed(series.minorityInterest) },
        { label: "Preferred Stock", values: windowed(series.preferredStock) },
        { label: "Diluted Shares Outstanding", values: windowed(series.dilutedShares) },
      ],
    },
  ];

  const cashflowSections: Section[] = [
    {
      title: "Operating Activities",
      rows: [
        { label: "Net Income", values: windowed(series.netIncome) },
        { label: "Depreciation & Amortization", values: windowed(series.da) },
        { label: "Stock-Based Compensation", values: windowed(series.shareBasedCompensation) },
        { label: "Operating Cash Flow", values: windowed(series.operatingCashFlow), summary: true },
      ],
    },
    {
      title: "Investing Activities",
      rows: [
        { label: "Capital Expenditures", values: windowed(series.capex) },
        { label: "Investing Cash Flow", values: windowed(series.investingCashFlow), summary: true },
      ],
    },
    {
      title: "Financing Activities",
      rows: [
        { label: "Dividends Paid", values: windowed(series.dividendsPaid) },
        { label: "Share Repurchases", values: windowed(series.shareRepurchases) },
        { label: "Financing Cash Flow", values: windowed(series.financingCashFlow), summary: true },
      ],
    },
    { rows: [{ label: "Net Change in Cash", values: windowed(series.netChangeInCash), summary: true }] },
  ];

  const extraIncome = extraRows("income");
  const extraBalance = extraRows("balance");
  const extraCashflow = extraRows("cashflow");
  if (extraIncome.length > 0) incomeSections.push({ title: "Additional Reported Line Items (XBRL, as filed)", rows: extraIncome });
  if (extraBalance.length > 0) balanceSections.push({ title: "Additional Reported Line Items (XBRL, as filed)", rows: extraBalance });
  if (extraCashflow.length > 0) cashflowSections.push({ title: "Additional Reported Line Items (XBRL, as filed)", rows: extraCashflow });

  const STATEMENT_LABEL: Record<StatementKey, string> = {
    income: "Income Statement",
    balance: "Balance Sheet",
    cashflow: "Cash Flow Statement",
  };
  const STATEMENT_SECTIONS: Record<StatementKey, Section[]> = {
    income: incomeSections,
    balance: balanceSections,
    cashflow: cashflowSections,
  };

  const exportBaseName = `${ticker}-${statement}-statement`;
  function exportSheet(): ExportSheet {
    return sectionsToSheet(STATEMENT_LABEL[statement], years, STATEMENT_SECTIONS[statement]);
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-[var(--muted)]">
          As reported to the SEC (XBRL, 10-K filings) — raw figures, no adjustments.
        </p>
        <div className="flex flex-wrap gap-2">
          <div className="flex overflow-hidden rounded-full" style={{ border: `1px solid ${SLATE.cardBorder}` }}>
            {RANGE_OPTIONS.map((opt) => (
              <button
                key={opt.label}
                type="button"
                onClick={() => setRange(opt.years)}
                className="px-3 py-1 text-xs font-semibold"
                style={{
                  background: range === opt.years ? "var(--accent)" : "#ffffff",
                  color: range === opt.years ? "#ffffff" : SLATE.bodyText,
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => downloadCsv(`${exportBaseName}.csv`, [exportSheet()])}
            className="rounded-full border border-[var(--border-strong)] bg-[var(--panel)] px-3 py-1 text-xs font-semibold text-[var(--ink)] hover:bg-[var(--accent)] hover:text-white"
          >
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => downloadXlsx(`${exportBaseName}.xlsx`, [exportSheet()])}
            className="rounded-full border border-[var(--border-strong)] bg-[var(--panel)] px-3 py-1 text-xs font-semibold text-[var(--ink)] hover:bg-[var(--accent)] hover:text-white"
          >
            Export XLSX
          </button>
        </div>
      </div>
      <div className="mb-4 flex gap-2">
        {([
          ["income", "Income Statement"],
          ["balance", "Balance Sheet"],
          ["cashflow", "Cash Flow Statement"],
        ] as [StatementKey, string][]).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setStatement(key)}
            className="rounded px-4 py-2 text-sm font-semibold"
            style={{
              background: statement === key ? "var(--accent)" : "var(--panel)",
              color: statement === key ? "#ffffff" : "var(--muted)",
              border: statement === key ? "none" : "1px solid var(--border-strong)",
            }}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="flex flex-col gap-5">
        {STATEMENT_SECTIONS[statement].map((section, i) => (
          <Statement key={i} title={section.title} years={years} rows={section.rows} />
        ))}
      </div>
    </div>
  );
}
