import Link from "next/link";
import { ValuationExplorer } from "./valuation-explorer";

export default function ValuationPage() {
  return (
    <div className="mx-auto max-w-4xl px-6 py-16">
      <Link
        href="/"
        className="mb-6 inline-block text-sm font-semibold text-[var(--muted)] hover:text-[var(--accent)]"
      >
        ← Back
      </Link>

      <div className="mb-3 section-title-row">
        <div className="section-eyebrow">Valuation</div>
        <span className="section-rule" />
      </div>

      <p className="mb-10 max-w-xl text-sm text-[var(--muted)]">
        Search a US-listed ticker to see its real financial statements from SEC filings, the
        trends and ratios behind them, and a comps-based implied price. US tickers only — SEC
        EDGAR doesn&apos;t cover foreign filers.
      </p>

      <ValuationExplorer />
    </div>
  );
}
