import Link from "next/link";
import { ValuationExplorer } from "./valuation-explorer";

export default function ValuationPage() {
  return (
    <div className="mx-auto max-w-6xl px-6 py-12">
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

      <p className="mb-8 max-w-xl text-sm text-[var(--muted)]">
        Enter a US stock ticker — financials come straight from SEC filings. US-listed companies
        only, for now.
      </p>

      <ValuationExplorer />
    </div>
  );
}
