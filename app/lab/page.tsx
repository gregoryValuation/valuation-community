import { PortfolioLab } from "./lab-builder";

export default function LabPage() {
  return (
    <div className="mx-auto max-w-[1280px] px-14 py-10">
      <div className="mb-3 section-title-row">
        <div className="section-eyebrow">Portfolio Lab</div>
        <span className="section-rule" />
      </div>

      <p className="mb-10 max-w-xl text-sm text-[var(--muted)]">
        Step into the seat of a portfolio manager. Construct a custom
        multi-asset allocation across US and Australian equities, replay
        daily historical market performance, pause at any inflection point
        to rebalance your holdings, and evaluate your strategy&apos;s
        cumulative return.
      </p>

      <PortfolioLab />
    </div>
  );
}
