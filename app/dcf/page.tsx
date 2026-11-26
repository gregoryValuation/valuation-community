import Link from "next/link";
import { DcfExplorer } from "./dcf-builder";

export default function DcfPage() {
  return (
    <div className="mx-auto max-w-4xl px-6 py-16">
      <Link
        href="/"
        className="mb-6 inline-block text-sm font-semibold text-[var(--muted)] hover:text-[var(--accent)]"
      >
        ← Back
      </Link>

      <div className="mb-3 section-title-row">
        <div className="section-eyebrow">DCF</div>
        <span className="section-rule" />
      </div>

      <p className="mb-10 max-w-xl text-sm text-[var(--muted)]">
        Search a US-listed ticker to pull its real financial history from SEC EDGAR, build a
        discounted cash flow (FCFF or FCFE) with your own year-by-year growth assumptions, and get
        an implied share price. US tickers only — SEC EDGAR doesn&apos;t cover foreign filers.
      </p>

      <DcfExplorer />
    </div>
  );
}
