"use client";

import { useState } from "react";
import type { FiscalSeries } from "./types";
import { downloadCsv, downloadXlsx, type ExportSheet } from "./export-table";

type StatementKey = "income" | "balance" | "cashflow";

function fmtMoney(v: number | null): string {
  if (v == null) return "—";
  const abs = Math.abs(v);
  const sign = v < 0 ? "-" : "";
  if (abs >= 1e9) return `${sign}$${(abs / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${sign}$${(abs / 1e6).toFixed(1)}M`;
  return `${sign}$${abs.toFixed(0)}`;
}

type Row = { label: string; values: (number | null)[] };
type Section = { title?: string; rows: Row[] };

function Statement({ years, rows }: { years: string[]; rows: Row[] }) {
  return (
    <div className="overflow-x-auto border border-[var(--border)]">
      <table className="w-full min-w-[640px] text-sm">
        <thead>
          <tr className="bg-[var(--panel-hover)]">
            <th className="px-4 py-2 text-left font-semibold text-[var(--muted)]">Fiscal Year</th>
            {years.map((y) => (
              <th key={y} className="mono px-4 py-2 text-right font-semibold text-[var(--muted)]">
                {y.slice(0, 4)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.label} className="border-t border-[var(--border)]">
              <td className="px-4 py-2 text-[var(--ink)]">{r.label}</td>
              {r.values.map((v, i) => (
                <td key={i} className="mono px-4 py-2 text-right text-[var(--ink)]">
                  {fmtMoney(v)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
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

export function FinancialsTab({ ticker, series }: { ticker: string; series: FiscalSeries }) {
  const [statement, setStatement] = useState<StatementKey>("income");
  const years = series.fiscalYears;

  const incomeSections: Section[] = [
    {
      rows: [
        { label: "Revenue", values: series.revenue },
        { label: "Cost of Goods Sold", values: series.cogs },
        { label: "Gross Profit", values: series.grossProfit },
        { label: "Research & Development", values: series.researchDevelopment },
        { label: "SG&A", values: series.sga },
        { label: "Operating Income (EBIT)", values: series.ebit },
        { label: "Interest Expense", values: series.interestExpense },
        { label: "Pretax Income", values: series.pretaxIncome },
        { label: "Income Tax Expense", values: series.taxExpense },
        { label: "Net Income", values: series.netIncome },
      ],
    },
  ];

  const balanceSections: Section[] = [
    {
      rows: [
        { label: "Total Assets", values: series.totalAssets },
        { label: "Current Assets", values: series.currentAssets },
        { label: "Inventory", values: series.inventory },
        { label: "Accounts Receivable", values: series.accountsReceivable },
        { label: "Cash & ST Investments", values: series.cash },
        { label: "Total Liabilities", values: series.totalLiabilities },
        { label: "Current Liabilities", values: series.currentLiabilities },
        { label: "Accounts Payable", values: series.accountsPayable },
        { label: "Long-Term Debt", values: series.ltDebt },
        { label: "Short-Term Debt", values: series.stDebt },
        { label: "Total Stockholders' Equity", values: series.totalEquity },
        { label: "Minority Interest", values: series.minorityInterest },
        { label: "Preferred Stock", values: series.preferredStock },
        { label: "Diluted Shares Outstanding", values: series.dilutedShares },
      ],
    },
  ];

  const cashflowSections: Section[] = [
    {
      title: "Operating Activities",
      rows: [
        { label: "Net Income", values: series.netIncome },
        { label: "Depreciation & Amortization", values: series.da },
        { label: "Stock-Based Compensation", values: series.shareBasedCompensation },
        { label: "Operating Cash Flow", values: series.operatingCashFlow },
      ],
    },
    {
      title: "Investing Activities",
      rows: [
        { label: "Capital Expenditures", values: series.capex },
        { label: "Investing Cash Flow", values: series.investingCashFlow },
      ],
    },
    {
      title: "Financing Activities",
      rows: [
        { label: "Dividends Paid", values: series.dividendsPaid },
        { label: "Share Repurchases", values: series.shareRepurchases },
        { label: "Financing Cash Flow", values: series.financingCashFlow },
      ],
    },
    { rows: [{ label: "Net Change in Cash", values: series.netChangeInCash }] },
  ];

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

  function exportSheet(): ExportSheet {
    return sectionsToSheet(STATEMENT_LABEL[statement], years, STATEMENT_SECTIONS[statement]);
  }

  const exportBaseName = `${ticker}-${statement}-statement`;

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-[var(--muted)]">
          As reported to the SEC (XBRL, 10-K filings) — raw figures, no adjustments.
        </p>
        <div className="flex gap-2">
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

      {statement === "income" && <Statement years={years} rows={incomeSections[0].rows} />}

      {statement === "balance" && <Statement years={years} rows={balanceSections[0].rows} />}

      {statement === "cashflow" && (
        <div className="flex flex-col gap-5">
          {cashflowSections.map((section, i) => (
            <div key={i}>
              {section.title && (
                <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
                  {section.title}
                </p>
              )}
              <Statement years={years} rows={section.rows} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
