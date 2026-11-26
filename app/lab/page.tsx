import Link from "next/link";
import { PortfolioLab } from "./lab-builder";

export default function LabPage() {
  return (
    <div className="mx-auto max-w-3xl px-6 py-16">
      <Link
        href="/"
        className="mb-6 inline-block text-sm font-semibold text-[var(--muted)] hover:text-[var(--accent)]"
      >
        ← Back
      </Link>

      <div className="mb-3 section-title-row">
        <div className="section-eyebrow">Portfolio Lab</div>
        <span className="section-rule" />
      </div>

      <p className="mb-10 max-w-xl text-sm text-[var(--muted)]">
        Build a portfolio and hit play — watch it move through real
        historical prices day by day, US and Australian markets. Pause
        whenever you want to change your mind, adjust your holdings, and
        keep going from that exact point. Nothing to sign up for, nothing
        saved.
      </p>

      <PortfolioLab />
    </div>
  );
}
