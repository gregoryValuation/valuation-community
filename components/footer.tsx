export function Footer() {
  return (
    <footer className="border-t border-[var(--border)] py-6">
      <div className="mx-auto max-w-[1280px] px-14">
        <p className="text-xs leading-relaxed text-[var(--muted)]">
          Disclaimer: Content on this site, including financial data, charts, and valuation
          models, is provided for informational and educational purposes only and does not
          constitute investment, financial, legal, or tax advice, or a recommendation to buy,
          sell, or hold any security. Data is sourced from public filings and third-party
          providers and is provided &quot;as is,&quot; without warranty as to accuracy or
          completeness. Content submitted by community members reflects the views of its
          individual authors only and has not been reviewed, verified, or endorsed by Valuation
          Community. Use of this site is at your own risk.
          <br />
          <span className="serif font-semibold text-[var(--ink)]">Valuation Community</span>
          {" · © "}
          {new Date().getFullYear()}. All rights reserved. · Charts powered by{" "}
          <a
            href="https://www.tradingview.com/"
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-[var(--accent)]"
          >
            TradingView
          </a>
          &apos;s Lightweight Charts.
        </p>
      </div>
    </footer>
  );
}
